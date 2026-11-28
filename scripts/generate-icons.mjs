import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '..', 'assets');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function renderOrbIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const maxR = size * 0.45;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const normDist = dist / maxR;

      const idx = (y * size + x) * 4;

      if (normDist > 1.06) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      // Soft anti-aliased edge
      const edgeAlpha = clamp(1 - (normDist - 0.94) / 0.12, 0, 1);

      // Diagonal angle factor for violet (#8B5CF6) -> electric blue (#38BDF8)
      const gradT = clamp(((dx + dy) / (2 * maxR) + 1) * 0.5, 0, 1);

      // Outer luminous ring around normDist ~0.78 - 0.95
      const ringDist = Math.abs(normDist - 0.82);
      const ringIntensity = clamp(1 - ringDist / 0.18, 0, 1);

      // Base dark charcoal core (#0F1219)
      let r = 15;
      let g = 18;
      let b = 26;

      // Subtle inner radial sheen
      const coreGlow = clamp(1 - normDist / 0.72, 0, 1);
      const innerSpot = clamp(1 - Math.hypot(dx + maxR * 0.18, dy + maxR * 0.18) / (maxR * 0.65), 0, 1);

      const accentR = lerp(139, 56, gradT);
      const accentG = lerp(92, 189, gradT);
      const accentB = lerp(246, 248, gradT);

      // Mix dark base with inner glow & ring
      r = lerp(r, accentR, ringIntensity * 0.85 + coreGlow * 0.18 + innerSpot * 0.35);
      g = lerp(g, accentG, ringIntensity * 0.85 + coreGlow * 0.18 + innerSpot * 0.35);
      b = lerp(b, accentB, ringIntensity * 0.85 + coreGlow * 0.18 + innerSpot * 0.35);

      // Crisp bright center spark
      const spark = clamp(1 - normDist / 0.28, 0, 1);
      r = lerp(r, 235, spark * 0.65);
      g = lerp(g, 244, spark * 0.65);
      b = lerp(b, 255, spark * 0.75);

      rgba[idx] = Math.round(clamp(r, 0, 255));
      rgba[idx + 1] = Math.round(clamp(g, 0, 255));
      rgba[idx + 2] = Math.round(clamp(b, 0, 255));
      rgba[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(path.join(assetsDir, 'tray-icon.png'), renderOrbIcon(32));
fs.writeFileSync(path.join(assetsDir, 'app-icon.png'), renderOrbIcon(256));
console.log('Generated assets/tray-icon.png and assets/app-icon.png');
