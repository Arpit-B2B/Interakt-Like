const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 table for valid PNG chunk checksums
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // Filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function circleSdf(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function triangleSdf(px, py, ax, ay, bx, by, cx, cy) {
  const edges = [
    [ax, ay, bx, by],
    [bx, by, cx, cy],
    [cx, cy, ax, ay],
  ];
  let minDistSq = Infinity;
  let allInside = true;
  for (const [x1, y1, x2, y2] of edges) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const wx = px - x1;
    const wy = py - y1;
    const lenSq = vx * vx + vy * vy || 1;
    const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
    const dx = wx - vx * t;
    const dy = wy - vy * t;
    minDistSq = Math.min(minDistSq, dx * dx + dy * dy);
    if (vx * wy - vy * wx < 0) {
      allInside = false;
    }
  }
  const dist = Math.sqrt(minDistSq);
  return allInside ? -dist : dist;
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = clamp(alpha, 0, 1);
  if (a <= 0) return;
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = Math.round(255 - (255 - buf[idx + 3]) * inv);
}

/**
 * Generates crisp anti-aliased B Chat WhatsApp CRM icons cleanly using pure Node.js.
 */
function renderBChatIcon(size, { maskable = false, fullBleed = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.72 : fullBleed ? 0.86 : 0.92;
  const aa = 1.2 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coordinates [-1, 1]
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;
      const idx = (y * size + x) * 4;

      // Diagonal rich slate -> emerald background gradient (#0f172a -> #064e3b -> #059669)
      const gradT = clamp((nx + 1) * 0.25 + (1 - ny) * 0.25, 0, 1);
      const bgR = lerp(15, 5, gradT);
      const bgG = lerp(23, 150, gradT * 0.85);
      const bgB = lerp(42, 105, gradT * 0.8);

      let bgAlpha = 1;
      if (!maskable && !fullBleed) {
        const bgDist = roundedRectSdf(nx, ny, 0, 0, 0.94, 0.94, 0.36);
        bgAlpha = clamp(0.5 - bgDist / aa, 0, 1);
      }

      if (bgAlpha > 0) {
        rgba[idx] = Math.round(bgR);
        rgba[idx + 1] = Math.round(bgG);
        rgba[idx + 2] = Math.round(bgB);
        rgba[idx + 3] = Math.round(bgAlpha * 255);
      }

      // Inner emblem coordinates scaled cleanly inside safe zone
      const ex = nx / scale;
      const ey = ny / scale;

      // Subtle emerald glow circle behind badge
      const glowDist = circleSdf(ex, ey, 0, 0, 0.82);
      if (glowDist < 0.15) {
        const gA = clamp((0.15 - glowDist) * 0.35, 0, 0.22) * bgAlpha;
        blendPixel(rgba, idx, 52, 211, 153, gA);
      }

      // Outer white WhatsApp-style speech bubble ring + tail
      const bubbleCircle = circleSdf(ex, ey, 0, -0.02, 0.62);
      const tailTri = triangleSdf(ex, ey, -0.58, 0.58, -0.45, 0.12, -0.1, 0.48);
      const bubbleOuter = Math.min(bubbleCircle, tailTri);
      const bubbleAlpha = clamp(0.5 - bubbleOuter / (aa / scale), 0, 1) * bgAlpha;

      if (bubbleAlpha > 0) {
        // Luminous white-emerald gradient bubble
        const bT = clamp((ex + 0.6) / 1.2, 0, 1);
        blendPixel(rgba, idx, lerp(255, 236, bT), lerp(255, 253, bT), lerp(255, 245, bT), bubbleAlpha);
      }

      // Inner emerald badge fill (#10b981 -> #047857) inside bubble ring
      const innerCircle = circleSdf(ex, ey, 0, -0.02, 0.49);
      const innerTail = triangleSdf(ex, ey, -0.46, 0.46, -0.37, 0.16, -0.15, 0.41);
      const innerSdf = Math.min(innerCircle, innerTail);
      const innerAlpha = clamp(0.5 - innerSdf / (aa / scale), 0, 1) * bgAlpha;
      if (innerAlpha > 0) {
        const iT = clamp((1 - ey) * 0.5, 0, 1);
        blendPixel(rgba, idx, lerp(4, 16, iT), lerp(120, 185, iT), lerp(87, 129, iT), innerAlpha);
      }

      // Clean geometric bold "B" glyph inside center
      const bx = ex;
      const by = ey + 0.02;
      const stem = roundedRectSdf(bx, by, -0.13, 0, 0.075, 0.27, 0.02);
      const topBar = roundedRectSdf(bx, by, 0.01, -0.145, 0.19, 0.125, 0.12);
      const botBar = roundedRectSdf(bx, by, 0.03, 0.12, 0.21, 0.15, 0.14);
      const topHole = roundedRectSdf(bx, by, 0.01, -0.145, 0.085, 0.048, 0.04);
      const botHole = roundedRectSdf(bx, by, 0.03, 0.12, 0.105, 0.062, 0.055);
      const bBody = Math.min(stem, topBar, botBar);
      const bGlyph = Math.max(bBody, -Math.min(topHole, botHole));
      const glyphAlpha = clamp(0.5 - bGlyph / (aa / scale), 0, 1) * bgAlpha;
      if (glyphAlpha > 0) {
        blendPixel(rgba, idx, 255, 255, 255, glyphAlpha);
      }
    }
  }

  return encodePng(size, size, rgba);
}

/**
 * Package multiple PNG icon buffers into a valid multi-resolution .ico file.
 */
function encodeIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (ICO)
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, buffer } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += buffer.length;
  }

  return Buffer.concat([
    header,
    ...dirEntries,
    ...pngBuffersWithSizes.map((item) => item.buffer),
  ]);
}

function main() {
  const iconsDir = path.resolve(__dirname, '../public/icons');
  const publicFaviconPath = path.resolve(__dirname, '../public/favicon.ico');
  fs.mkdirSync(iconsDir, { recursive: true });

  const targets = [
    { file: 'icon-32x32.png', size: 32, opts: { maskable: false, fullBleed: false } },
    { file: 'icon-48x48.png', size: 48, opts: { maskable: false, fullBleed: false } },
    { file: 'icon-192x192.png', size: 192, opts: { maskable: false, fullBleed: false } },
    { file: 'icon-512x512.png', size: 512, opts: { maskable: false, fullBleed: false } },
    { file: 'icon-maskable-192x192.png', size: 192, opts: { maskable: true, fullBleed: true } },
    { file: 'icon-maskable-512x512.png', size: 512, opts: { maskable: true, fullBleed: true } },
    { file: 'apple-touch-icon.png', size: 180, opts: { maskable: false, fullBleed: true } },
  ];

  for (const t of targets) {
    const outPath = path.join(iconsDir, t.file);
    const png = renderBChatIcon(t.size, t.opts);
    fs.writeFileSync(outPath, png);
    console.log(`Generated ${t.file} (${png.length} bytes)`);
  }

  const icoSizes = [16, 32, 48].map((size) => ({
    size,
    buffer: renderBChatIcon(size, { maskable: false, fullBleed: false }),
  }));
  const icoBuffer = encodeIco(icoSizes);
  fs.writeFileSync(publicFaviconPath, icoBuffer);
  console.log(`Generated public/favicon.ico (${icoBuffer.length} bytes)`);
}

main();
