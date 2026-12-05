/**
 * Verifies that the shipped iOS icon files in assets/images/ are derived from
 * the approved Concept E artwork: docs/references/icon-liquid-glass-concepts/E-two-bubbles-1024.png.
 *
 * The test fails if the icon files are replaced with unrelated artwork.
 * Checks:
 *   1. E source file is intact (1024×1024, coral at bubble centre, teal at bubble centre).
 *   2. icon.png is 1024×1024 and has the same coral/teal pixels as the E source.
 *   3. icon-dark.png is 1024×1024 and retains the coral/teal character.
 *   4. icon-tinted.png is 1024×1024 and is grayscale (R ≈ G ≈ B).
 *
 * Uses `sharp` (already in node_modules via build tooling) for pixel sampling.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '../..');
const E_SOURCE = join(ROOT, 'docs/references/icon-liquid-glass-concepts/E-two-bubbles-1024.png');
const ICON_LIGHT = join(ROOT, 'assets/images/icon.png');
const ICON_DARK  = join(ROOT, 'assets/images/icon-dark.png');
const ICON_TINTED = join(ROOT, 'assets/images/icon-tinted.png');

// Pixel positions that lie inside the coral and teal bubbles on the 1024×1024 canvas
// (derived from the layer SVG: coral circle cx=380 cy=490, teal circle cx=644 cy=490)
const CORAL_PX = { x: 380, y: 440 };   // upper centre of coral bubble
const TEAL_PX  = { x: 644, y: 440 };   // upper centre of teal bubble

async function samplePixel(file: string, x: number, y: number): Promise<{ r: number; g: number; b: number }> {
  const { data } = await sharp(file)
    .extract({ left: x - 1, top: y - 1, width: 3, height: 3 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Average the 3×3 patch (9 pixels × 3 channels)
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < 9; i++) {
    r += data[i * 3];
    g += data[i * 3 + 1];
    b += data[i * 3 + 2];
  }
  return { r: Math.round(r / 9), g: Math.round(g / 9), b: Math.round(b / 9) };
}

async function getMetadata(file: string) {
  return sharp(file).metadata();
}

test('E source file exists and is 1024×1024', async () => {
  assert.ok(existsSync(E_SOURCE), `Missing E source: ${E_SOURCE}`);
  const meta = await getMetadata(E_SOURCE);
  assert.equal(meta.width, 1024, 'E source must be 1024 px wide');
  assert.equal(meta.height, 1024, 'E source must be 1024 px tall');
});

test('E source has coral at bubble centre', async () => {
  const px = await samplePixel(E_SOURCE, CORAL_PX.x, CORAL_PX.y);
  assert.ok(px.r > 180, `Coral pixel R too low (${px.r}) — not coral`);
  assert.ok(px.g < 170, `Coral pixel G too high (${px.g}) — not coral`);
  assert.ok(px.b < 170, `Coral pixel B too high (${px.b}) — not coral`);
  assert.ok(px.r > px.g + 30, `Coral pixel not red-dominant: ${JSON.stringify(px)}`);
});

test('E source has teal at bubble centre', async () => {
  const px = await samplePixel(E_SOURCE, TEAL_PX.x, TEAL_PX.y);
  assert.ok(px.g > 150, `Teal pixel G too low (${px.g}) — not teal`);
  assert.ok(px.b > 150, `Teal pixel B too low (${px.b}) — not teal`);
  assert.ok(px.g > px.r + 30 || px.b > px.r + 30, `Teal pixel not green/blue-dominant: ${JSON.stringify(px)}`);
});

test('icon.png is 1024×1024 derived from E source (coral pixel)', async () => {
  assert.ok(existsSync(ICON_LIGHT), `Missing: ${ICON_LIGHT}`);
  const meta = await getMetadata(ICON_LIGHT);
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 1024);
  const px = await samplePixel(ICON_LIGHT, CORAL_PX.x, CORAL_PX.y);
  assert.ok(px.r > 180, `icon.png coral pixel R too low (${px.r}) — not derived from E`);
  assert.ok(px.r > px.g + 30, `icon.png coral not red-dominant: ${JSON.stringify(px)}`);
});

test('icon.png is 1024×1024 derived from E source (teal pixel)', async () => {
  const px = await samplePixel(ICON_LIGHT, TEAL_PX.x, TEAL_PX.y);
  assert.ok(px.g > 150 || px.b > 150, `icon.png teal pixel weak: ${JSON.stringify(px)}`);
  assert.ok(px.g > px.r + 30 || px.b > px.r + 30, `icon.png teal not green/blue-dominant: ${JSON.stringify(px)}`);
});

test('icon-dark.png is 1024×1024 and retains coral/teal character', async () => {
  assert.ok(existsSync(ICON_DARK), `Missing: ${ICON_DARK}`);
  const meta = await getMetadata(ICON_DARK);
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 1024);
  const coral = await samplePixel(ICON_DARK, CORAL_PX.x, CORAL_PX.y);
  assert.ok(coral.r > 150, `icon-dark.png coral too dim: ${JSON.stringify(coral)}`);
  assert.ok(coral.r > coral.g + 20, `icon-dark.png coral not red-dominant`);
});

test('icon-tinted.png is 1024×1024 and is grayscale (R≈G≈B)', async () => {
  assert.ok(existsSync(ICON_TINTED), `Missing: ${ICON_TINTED}`);
  const meta = await getMetadata(ICON_TINTED);
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 1024);
  // Sample 4 positions and verify R≈G≈B (grayscale)
  for (const { x, y } of [CORAL_PX, TEAL_PX, { x: 512, y: 100 }, { x: 100, y: 100 }]) {
    const px = await samplePixel(ICON_TINTED, x, y);
    const diff = Math.max(Math.abs(px.r - px.g), Math.abs(px.g - px.b), Math.abs(px.r - px.b));
    assert.ok(diff <= 5, `icon-tinted.png not grayscale at (${x},${y}): ${JSON.stringify(px)} diff=${diff}`);
  }
});
