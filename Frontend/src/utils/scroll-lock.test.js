import { test } from "node:test";
import assert from "node:assert/strict";

// Minimal DOM stand-in: the lock only touches document.body.style.overflow.
globalThis.document = { body: { style: { overflow: "" } } };
const { lockPageScroll, __pageScrollLockState } = await import("./scroll-lock.js");
const body = globalThis.document.body;

test("one overlay: locks, then restores the original value", () => {
  body.style.overflow = "";
  const release = lockPageScroll();
  assert.equal(body.style.overflow, "hidden");
  release();
  assert.equal(body.style.overflow, "");
  assert.equal(__pageScrollLockState().lockCount, 0);
});

test("stacked overlays released first-in-first-out never leave the page locked", () => {
  body.style.overflow = "";
  const campaignDrawer = lockPageScroll();
  const creativeDrawer = lockPageScroll();
  campaignDrawer(); // outer closes first (e.g. Escape closing both in one render)
  assert.equal(body.style.overflow, "hidden", "still locked while the creative drawer is open");
  creativeDrawer();
  assert.equal(body.style.overflow, "", "unlocked once the last overlay closes");
});

test("stacked overlays released last-in-first-out", () => {
  body.style.overflow = "";
  const a = lockPageScroll();
  const b = lockPageScroll();
  b();
  assert.equal(body.style.overflow, "hidden");
  a();
  assert.equal(body.style.overflow, "");
});

test("releasing twice is harmless and does not unlock another overlay", () => {
  body.style.overflow = "";
  const a = lockPageScroll();
  const b = lockPageScroll();
  a();
  a();
  assert.equal(body.style.overflow, "hidden", "b still holds the lock");
  b();
  assert.equal(body.style.overflow, "");
});

test("a value set before the first lock is restored", () => {
  body.style.overflow = "auto";
  const release = lockPageScroll();
  release();
  assert.equal(body.style.overflow, "auto");
  body.style.overflow = "";
});
