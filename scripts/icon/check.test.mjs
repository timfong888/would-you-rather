/**
 * Unit tests for check.mjs
 *
 * Run with: node --test scripts/icon/check.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePngHeader, checkDimensions, checkNoAlpha, CENTER_TOLERANCE } from "./check.mjs";

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeIhdr({ width, height, bitDepth = 8, colorType = 2 }) {
  // Build a minimal 25-byte PNG header (signature + IHDR)
  const buf = Buffer.alloc(33);
  // PNG signature
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  sig.forEach((b, i) => { buf[i] = b; });
  // IHDR length (13)
  buf[8] = 0; buf[9] = 0; buf[10] = 0; buf[11] = 13;
  // IHDR type
  buf[12] = 73; buf[13] = 72; buf[14] = 68; buf[15] = 82; // "IHDR"
  // Width
  buf[16] = (width >> 24) & 0xff;
  buf[17] = (width >> 16) & 0xff;
  buf[18] = (width >> 8) & 0xff;
  buf[19] = width & 0xff;
  // Height
  buf[20] = (height >> 24) & 0xff;
  buf[21] = (height >> 16) & 0xff;
  buf[22] = (height >> 8) & 0xff;
  buf[23] = height & 0xff;
  // Bit depth
  buf[24] = bitDepth;
  // Color type
  buf[25] = colorType;
  // (CRC not checked in parsePngHeader)
  return buf;
}

// ── parsePngHeader ────────────────────────────────────────────────────────────

test("parsePngHeader: reads width, height, colorType correctly", () => {
  const buf = makeIhdr({ width: 1024, height: 1024, bitDepth: 8, colorType: 2 });
  const h = parsePngHeader(buf);
  assert.equal(h.width, 1024);
  assert.equal(h.height, 1024);
  assert.equal(h.bitDepth, 8);
  assert.equal(h.colorType, 2);
});

test("parsePngHeader: throws on invalid signature", () => {
  const buf = Buffer.alloc(33);
  assert.throws(() => parsePngHeader(buf), /Not a PNG file/);
});

// ── checkDimensions ───────────────────────────────────────────────────────────

test("checkDimensions: passes for 1024x1024", () => {
  const h = { width: 1024, height: 1024 };
  const r = checkDimensions(h, "test.png");
  assert.equal(r.pass, true);
});

test("checkDimensions: fails for 512x512", () => {
  const h = { width: 512, height: 512 };
  const r = checkDimensions(h, "test.png");
  assert.equal(r.pass, false);
  assert.match(r.msg, /FAIL dimensions/);
});

test("checkDimensions: fails for non-square 1024x768", () => {
  const h = { width: 1024, height: 768 };
  const r = checkDimensions(h, "test.png");
  assert.equal(r.pass, false);
});

// ── checkNoAlpha ──────────────────────────────────────────────────────────────

test("checkNoAlpha: passes for RGB (colorType=2)", () => {
  const h = { colorType: 2 };
  const r = checkNoAlpha(h, "test.png");
  assert.equal(r.pass, true);
});

test("checkNoAlpha: passes for grayscale (colorType=0)", () => {
  const h = { colorType: 0 };
  const r = checkNoAlpha(h, "test.png");
  assert.equal(r.pass, true);
});

test("checkNoAlpha: fails for RGBA (colorType=6)", () => {
  const h = { colorType: 6 };
  const r = checkNoAlpha(h, "test.png");
  assert.equal(r.pass, false);
  assert.match(r.msg, /FAIL alpha/);
});

test("checkNoAlpha: fails for gray+alpha (colorType=4)", () => {
  const h = { colorType: 4 };
  const r = checkNoAlpha(h, "test.png");
  assert.equal(r.pass, false);
});

// ── CENTER_TOLERANCE constant ──────────────────────────────────────────────────

test("CENTER_TOLERANCE is 0.15", () => {
  assert.equal(CENTER_TOLERANCE, 0.15);
});
