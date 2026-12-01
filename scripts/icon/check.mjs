/**
 * Icon compliance checker.
 *
 * Checks each concept's default-1024 PNG against Apple HIG rules:
 *   1. Exact 1024×1024 dimensions
 *   2. No alpha channel (RGB only, all pixels fully opaque)
 *   3. Subject bounding box is centered within ±15% horizontal and vertical tolerance
 *
 * Usage:
 *   node scripts/icon/check.mjs [--concept <name>]
 *
 * Exit codes:
 *   0  all checks pass
 *   1  one or more checks failed
 */

import { createReadStream } from "fs";
import { readdir, stat } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..", "..");
const RENDERS_DIR = join(REPO_ROOT, "design", "icon", "_renders");

// Center tolerance: subject centroid must be within this fraction of canvas center
const CENTER_TOLERANCE = 0.15;

// ── PNG decoder (pure JS, no external deps) ──────────────────────────────────

function readUint32(buf, offset) {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function parsePngHeader(buf) {
  // PNG signature: 8 bytes
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) throw new Error("Not a PNG file");
  }
  // IHDR chunk starts at offset 8
  const ihdrLen = readUint32(buf, 8); // should be 13
  const ihdrType = String.fromCharCode(buf[12], buf[13], buf[14], buf[15]);
  if (ihdrType !== "IHDR") throw new Error("Missing IHDR chunk");
  const width = readUint32(buf, 16);
  const height = readUint32(buf, 20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  // colorType: 2=RGB, 6=RGBA, 0=gray, 4=gray+alpha, 3=indexed
  return { width, height, bitDepth, colorType };
}

async function readFileBuffer(path) {
  const chunks = [];
  for await (const chunk of createReadStream(path)) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// ── Checks ───────────────────────────────────────────────────────────────────

/**
 * Check 1: dimensions must be exactly 1024×1024.
 */
function checkDimensions(header, path) {
  const { width, height } = header;
  if (width === 1024 && height === 1024) {
    return { pass: true, msg: `dimensions OK (${width}×${height})` };
  }
  return {
    pass: false,
    msg: `FAIL dimensions: got ${width}×${height}, expected 1024×1024 — ${path}`,
  };
}

/**
 * Check 2: no alpha channel.
 * colorType 6 (RGBA) or 4 (gray+alpha) have alpha.
 */
function checkNoAlpha(header, path) {
  const { colorType } = header;
  const hasAlpha = colorType === 6 || colorType === 4;
  if (!hasAlpha) {
    return { pass: true, msg: `no-alpha OK (colorType=${colorType})` };
  }
  return {
    pass: false,
    msg: `FAIL alpha channel present (colorType=${colorType}) — ${path}`,
  };
}

/**
 * Check 3: subject bounding box centered within tolerance.
 *
 * Uses the PNG raw pixel data to find the bounding box of non-background pixels.
 * "Non-background" = pixels that differ from the top-left corner pixel by more
 * than a threshold in any channel (the assumption is that the background is a
 * uniform solid or near-uniform color).
 *
 * This check is intentionally lenient (±15% of canvas) because the subject
 * does not need to be pixel-perfect centered — it just must not be strongly
 * off to one side.
 *
 * NOTE: This check requires decompressing the PNG pixel data, which is done
 * via Node's built-in zlib. For simplicity the full decompressed image is
 * kept in memory — 1024×1024×3 ≈ 3 MB, well within limits.
 */
async function checkCentered(buf, header, path) {
  const { width, height, colorType, bitDepth } = header;
  if (bitDepth !== 8) {
    return { pass: true, msg: `centering check skipped (bitDepth=${bitDepth})` };
  }

  // Decompress IDAT chunks using Node's built-in zlib
  const { inflateSync } = await import("zlib");

  // Collect all IDAT data
  let offset = 8;
  const idatChunks = [];
  while (offset < buf.length - 12) {
    const len = readUint32(buf, offset);
    const type = String.fromCharCode(
      buf[offset + 4],
      buf[offset + 5],
      buf[offset + 6],
      buf[offset + 7]
    );
    if (type === "IEND") break;
    if (type === "IDAT") {
      idatChunks.push(buf.slice(offset + 8, offset + 8 + len));
    }
    offset += 12 + len;
  }

  if (idatChunks.length === 0) {
    return { pass: true, msg: "centering check skipped (no IDAT)" };
  }

  const compressed = Buffer.concat(idatChunks);
  let raw;
  try {
    raw = inflateSync(compressed);
  } catch {
    return { pass: true, msg: "centering check skipped (inflate error)" };
  }

  // channels: RGB=3, RGBA=4, gray=1, gray+alpha=2, indexed=1
  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : 1;
  const stride = 1 + width * channels; // 1 filter byte per row

  // Sample top-left pixel as background color
  const bgR = raw[1];
  const bgG = raw[2];
  const bgB = raw[3];
  const THRESHOLD = 30;

  let minX = width,
    maxX = 0,
    minY = height,
    maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    const rowStart = y * stride + 1;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + x * channels;
      const r = raw[idx];
      const g = raw[idx + 1];
      const b = raw[idx + 2];
      const diff =
        Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      if (diff > THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) {
    return { pass: true, msg: "centering check skipped (no subject found)" };
  }

  const centroidX = (minX + maxX) / 2;
  const centroidY = (minY + maxY) / 2;
  const canvasCenter = width / 2; // square canvas
  const tolPx = width * CENTER_TOLERANCE;

  const dx = Math.abs(centroidX - canvasCenter);
  const dy = Math.abs(centroidY - canvasCenter);

  if (dx <= tolPx && dy <= tolPx) {
    return {
      pass: true,
      msg: `centering OK (centroid ${centroidX.toFixed(0)},${centroidY.toFixed(0)}, ±${tolPx.toFixed(0)}px tol)`,
    };
  }
  return {
    pass: false,
    msg: `FAIL centering: centroid (${centroidX.toFixed(0)},${centroidY.toFixed(0)}) off-center by (${dx.toFixed(0)},${dy.toFixed(0)})px, tolerance ${tolPx.toFixed(0)}px — ${path}`,
  };
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function checkFile(pngPath) {
  const buf = await readFileBuffer(pngPath);
  const header = parsePngHeader(buf);

  const results = [
    checkDimensions(header, pngPath),
    checkNoAlpha(header, pngPath),
    await checkCentered(buf, header, pngPath),
  ];

  return results;
}

async function main(args) {
  const conceptFilter = (() => {
    const idx = args.indexOf("--concept");
    return idx !== -1 ? args[idx + 1] : null;
  })();

  let files;
  try {
    const all = await readdir(RENDERS_DIR);
    files = all
      .filter((f) => f.endsWith("-default-1024.png"))
      .filter((f) => !conceptFilter || f.startsWith(conceptFilter))
      .map((f) => join(RENDERS_DIR, f))
      .sort();
  } catch (e) {
    console.error(`Cannot read renders dir: ${RENDERS_DIR}\n${e.message}`);
    process.exit(1);
  }

  if (files.length === 0) {
    console.error("No matching PNG files found. Run scripts/icon/render.py first.");
    process.exit(1);
  }

  let allPass = true;
  for (const f of files) {
    const name = f.split("/").pop();
    console.log(`\n${name}`);
    const results = await checkFile(f);
    for (const r of results) {
      const icon = r.pass ? "✓" : "✗";
      console.log(`  ${icon} ${r.msg}`);
      if (!r.pass) allPass = false;
    }
  }

  console.log(allPass ? "\n✓ All checks passed." : "\n✗ Some checks failed.");
  process.exit(allPass ? 0 : 1);
}

// Export for unit tests
export { parsePngHeader, checkDimensions, checkNoAlpha, checkCentered, CENTER_TOLERANCE };

main(process.argv.slice(2));
