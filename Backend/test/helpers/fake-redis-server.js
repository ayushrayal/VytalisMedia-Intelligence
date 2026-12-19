/**
 * Minimal in-process Redis protocol (RESP2) test server.
 *
 * Purpose: exercise the real node-redis client used by cache.util.js through genuine TCP
 * disconnects and reconnects in tests, without a Redis binary or any shared/production Redis.
 *
 * It implements only the commands the application issues: HELLO, PING, CLIENT, SELECT, GET, SET (EX/NX),
 * DEL, GETDEL, INCR, EXPIRE, TTL, MGET, KEYS, EVAL (the two lock/get-del scripts), MULTI/EXEC, QUIT,
 * and SUBSCRIBE / UNSUBSCRIBE / PUBLISH (Phase 4: cross-instance cache invalidation), in RESP2 or RESP3.
 * It is NOT a Redis replacement and must never be used outside tests.
 */

const net = require("node:net");

class FakeRedisServer {
  constructor() {
    this.store = new Map(); // key -> { value: string, expiresAt: number|null }
    this.sockets = new Set();
    this.server = null;
    this.port = null;
    this.commandLog = [];
    this.subscriptions = new Map(); // socket -> { proto, channels: Set }
  }

  /** Starts listening. Reuses the previous port when restarting so clients can reconnect. */
  async start(port = this.port || 0) {
    this.server = net.createServer((socket) => this.#onConnection(socket));
    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(port, "127.0.0.1", resolve);
    });
    this.port = this.server.address().port;
    return this.port;
  }

  /** Simulates an outage: closes the listener and destroys every open client socket. */
  async stop() {
    for (const s of this.sockets) s.destroy();
    this.sockets.clear();
    if (this.server) {
      await new Promise((resolve) => this.server.close(() => resolve()));
      this.server = null;
    }
  }

  get url() {
    return `redis://127.0.0.1:${this.port}`;
  }

  #alive(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  #onConnection(socket) {
    this.sockets.add(socket);
    const state = { proto: 2, channels: new Set() };
    this.subscriptions.set(socket, state);
    socket.on("close", () => {
      this.sockets.delete(socket);
      this.subscriptions.delete(socket);
    });
    socket.on("error", () => {});
    let buffer = Buffer.alloc(0);
    let inMulti = false;
    let queued = [];

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const parsed = parseCommand(buffer);
        if (!parsed) break;
        buffer = buffer.subarray(parsed.consumed);
        const args = parsed.args;
        const name = String(args[0] || "").toUpperCase();
        this.commandLog.push(name);

        if (name === "MULTI") {
          inMulti = true;
          queued = [];
          socket.write("+OK\r\n");
          continue;
        }
        if (name === "EXEC") {
          inMulti = false;
          const replies = queued.map((a) => this.#execute(a));
          socket.write(`*${replies.length}\r\n${replies.join("")}`);
          queued = [];
          continue;
        }
        if (inMulti) {
          queued.push(args);
          socket.write("+QUEUED\r\n");
          continue;
        }
        if (name === "QUIT") {
          socket.end("+OK\r\n");
          continue;
        }
        if (name === "HELLO") state.proto = Number(args[1] || 2) === 3 ? 3 : 2;
        if (name === "SUBSCRIBE" || name === "UNSUBSCRIBE") {
          const kind = name.toLowerCase();
          for (const ch of args.slice(1)) {
            if (name === "SUBSCRIBE") state.channels.add(String(ch));
            else state.channels.delete(String(ch));
            socket.write(`${state.proto === 3 ? ">" : "*"}3\r\n${bulk(kind)}${bulk(ch)}:${state.channels.size}\r\n`);
          }
          continue;
        }
        if (name === "PUBLISH") {
          const [channel, message] = [String(args[1]), String(args[2])];
          let receivers = 0;
          for (const [sock, st] of this.subscriptions.entries()) {
            if (st.channels.has(channel)) {
              receivers++;
              sock.write(`${st.proto === 3 ? ">" : "*"}3\r\n${bulk("message")}${bulk(channel)}${bulk(message)}`);
            }
          }
          socket.write(`:${receivers}\r\n`);
          continue;
        }
        socket.write(this.#execute(args));
      }
    });
  }

  #execute(args) {
    const name = String(args[0] || "").toUpperCase();
    const a = args.slice(1);
    switch (name) {
      case "PING":
        return "+PONG\r\n";
      case "HELLO": {
        // node-redis 6 negotiates RESP3 on connect; reply with the standard HELLO map.
        const fields = [["server", "fake-redis"], ["version", "7.2.0"], ["proto", String(a[0] || "2")], ["mode", "standalone"], ["role", "master"]];
        return `%${fields.length + 1}\r\n${fields.map(([k, v]) => bulk(k) + (k === "proto" ? `:${v}\r\n` : bulk(v))).join("")}${bulk("modules")}*0\r\n`;
      }
      case "CLIENT":
      case "SELECT":
        return "+OK\r\n";
      case "GET": {
        const e = this.#alive(a[0]);
        return bulk(e ? e.value : null);
      }
      case "GETDEL": {
        const e = this.#alive(a[0]);
        this.store.delete(a[0]);
        return bulk(e ? e.value : null);
      }
      case "SET": {
        const [key, value, ...opts] = a;
        let ex = null;
        let nx = false;
        for (let i = 0; i < opts.length; i++) {
          const o = String(opts[i]).toUpperCase();
          if (o === "EX") ex = Number(opts[++i]);
          else if (o === "NX") nx = true;
        }
        if (nx && this.#alive(key)) return bulk(null);
        this.store.set(key, { value: String(value), expiresAt: ex ? Date.now() + ex * 1000 : null });
        return "+OK\r\n";
      }
      case "DEL": {
        let n = 0;
        for (const k of a) if (this.store.delete(k)) n++;
        return `:${n}\r\n`;
      }
      case "INCR": {
        const e = this.#alive(a[0]);
        const next = (e ? Number(e.value) : 0) + 1;
        this.store.set(a[0], { value: String(next), expiresAt: e ? e.expiresAt : null });
        return `:${next}\r\n`;
      }
      case "EXPIRE": {
        const e = this.#alive(a[0]);
        if (!e) return ":0\r\n";
        e.expiresAt = Date.now() + Number(a[1]) * 1000;
        return ":1\r\n";
      }
      case "TTL": {
        const e = this.#alive(a[0]);
        if (!e) return ":-2\r\n";
        if (e.expiresAt === null) return ":-1\r\n";
        return `:${Math.max(0, Math.ceil((e.expiresAt - Date.now()) / 1000))}\r\n`;
      }
      case "MGET":
        return `*${a.length}\r\n${a.map((k) => bulk(this.#alive(k)?.value ?? null)).join("")}`;
      case "KEYS": {
        const re = new RegExp(`^${String(a[0]).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
        const keys = [...this.store.keys()].filter((k) => this.#alive(k) && re.test(k));
        return `*${keys.length}\r\n${keys.map((k) => bulk(k)).join("")}`;
      }
      case "EVAL": {
        // Supports the two scripts used by cache.util.js: compare-and-delete lock release, and get-and-delete.
        const script = String(a[0]);
        const numKeys = Number(a[1]);
        const keys = a.slice(2, 2 + numKeys);
        const argv = a.slice(2 + numKeys);
        const e = this.#alive(keys[0]);
        if (script.includes("ARGV[1]")) {
          if (e && e.value === argv[0]) {
            this.store.delete(keys[0]);
            return ":1\r\n";
          }
          return ":0\r\n";
        }
        this.store.delete(keys[0]);
        return bulk(e ? e.value : null);
      }
      default:
        return `-ERR unknown command '${name}'\r\n`;
    }
  }
}

function bulk(value) {
  if (value === null || value === undefined) return "$-1\r\n";
  const buf = Buffer.from(String(value));
  return `$${buf.length}\r\n${buf.toString()}\r\n`;
}

/** Parses one RESP array of bulk strings (or an inline command). Returns null if incomplete. */
function parseCommand(buf) {
  if (buf.length === 0) return null;
  if (buf[0] !== 42 /* '*' */) {
    const end = buf.indexOf("\r\n");
    if (end === -1) return null;
    return { args: buf.subarray(0, end).toString().trim().split(/\s+/), consumed: end + 2 };
  }
  let pos = buf.indexOf("\r\n");
  if (pos === -1) return null;
  const count = parseInt(buf.subarray(1, pos).toString(), 10);
  pos += 2;
  const args = [];
  for (let i = 0; i < count; i++) {
    const lineEnd = buf.indexOf("\r\n", pos);
    if (lineEnd === -1) return null;
    const len = parseInt(buf.subarray(pos + 1, lineEnd).toString(), 10);
    const start = lineEnd + 2;
    if (buf.length < start + len + 2) return null;
    args.push(buf.subarray(start, start + len).toString());
    pos = start + len + 2;
  }
  return { args, consumed: pos };
}

module.exports = { FakeRedisServer };
