/**
 * MongoDB query duration metrics (Phase 4 - P4.5 / P4.3).
 *
 * A global Mongoose plugin that times queries, saves and aggregations per model and operation
 * (metric "db <Model>.<op>") and logs queries slower than SLOW_QUERY_MS (default 500 ms) without their filters
 * (filters can contain e-mail addresses). Must be registered before models are compiled: app.js requires this module
 * first.
 */

const mongoose = require("mongoose");
const metrics = require("./metrics.util");
const logger = require("./logger.util");

const SLOW_QUERY_MS = Number(process.env.SLOW_QUERY_MS) || 500;
const QUERY_OPS = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndDelete",
  "updateOne",
  "updateMany",
  "deleteOne",
  "deleteMany",
  "countDocuments",
  "estimatedDocumentCount",
  "distinct",
];
const START = Symbol("vytalisQueryStart");

const record = (modelName, op, start) => {
  if (!start) return;
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  metrics.observe(`db ${modelName}.${op}`, ms);
  metrics.observe("db.all", ms);
  if (ms > SLOW_QUERY_MS) {
    logger.event("warn", "slow database operation", { model: modelName, op, durationMs: Math.round(ms) });
  }
};

const queryMetricsPlugin = (schema) => {
  for (const op of QUERY_OPS) {
    schema.pre(op, function () {
      this[START] = process.hrtime.bigint();
    });
    schema.post(op, function () {
      record(this.model ? this.model.modelName : "unknown", op, this[START]);
    });
  }
  schema.pre("aggregate", function () {
    this[START] = process.hrtime.bigint();
  });
  schema.post("aggregate", function () {
    record(this._model ? this._model.modelName : "unknown", "aggregate", this[START]);
  });
  schema.pre("save", function () {
    this[START] = process.hrtime.bigint();
  });
  schema.post("save", function () {
    record(this.constructor && this.constructor.modelName ? this.constructor.modelName : "unknown", "save", this[START]);
  });
};

let registered = false;
const registerMongooseMetrics = () => {
  if (registered) return;
  registered = true;
  mongoose.plugin(queryMetricsPlugin);
};

registerMongooseMetrics();

module.exports = { registerMongooseMetrics, queryMetricsPlugin };
