/**
 * Zero-dependency icon generator for OmniTerm.
 * Generates build/icon.png (256x256 RGBA) and build/icon.ico (Windows PNG-in-ICO)
 * using Node's built-in zlib so electron-builder works cleanly on every OS.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, '..', 'build');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function renderIconPng(size = 256) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pad = size * 0.06;
  const radius = size * 0.21;
  const strokeW = size * 0.036;

  const insideRoundedRect = (x, y, inset) => {
    const left = inset;
    const right = size - inset;
    const top = inset;
    const bottom = size - inset;
    const r = Math.max(0, radius - inset * 0.5);
    if (x < left || x > right || y < top || y > bottom) return false;
    const cx = x < left + r ? left + r : x > right - r ? right - r : x;
    const cy = y < top + r ? top + r : y > bottom - r ? bottom - r : y;
    return Math.hypot(x - cx, y - cy) <= r;
  };

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // PNG filter type 0

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const inOuter = insideRoundedRect(x, y, pad);
      if (!inOuter) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const tDiag = (x + y) / (2 * size);
      const inInner = insideRoundedRect(x, y, pad + strokeW);

      let r, g, b;
      if (!inInner) {
        // Accent border gradient (#7aa2f7 -> #bb9af7)
        r = Math.round(122 + (187 - 122) * tDiag);
        g = Math.round(162 + (154 - 162) * tDiag);
        b = Math.round(247 + (247 - 247) * tDiag);
      } else {
        // Dark background gradient (#1a1d2b -> #0f111a)
        r = Math.round(26 + (15 - 26) * tDiag);
        g = Math.round(29 + (17 - 29) * tDiag);
        b = Math.round(43 + (26 - 43) * tDiag);

        // Prompt glyph ">"
        const d1 = distToSegment(x, y, size * 0.27, size * 0.36, size * 0.47, size * 0.5);
        const d2 = distToSegment(x, y, size * 0.47, size * 0.5, size * 0.27, size * 0.64);
        const dPrompt = Math.min(d1, d2);
        const glyphHalf = size * 0.036;

        // Cursor bar "_"
        const dBar = distToSegment(x, y, size * 0.52, size * 0.64, size * 0.74, size * 0.64);

        if (dPrompt <= glyphHalf) {
          r = Math.round(122 + (187 - 122) * tDiag);
          g = Math.round(162 + (154 - 162) * tDiag);
          b = 247;
        } else if (dBar <= glyphHalf) {
          r = 158;
          g = 206;
          b = 106;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngAsIco(pngBuf) {
  // ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes) + PNG payload
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(1, 4); // count: 1 image
  header[6] = 0; // width 256 -> encoded as 0
  header[7] = 0; // height 256 -> encoded as 0
  header[8] = 0; // color palette
  header[9] = 0; // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBuf.length, 14); // image size
  header.writeUInt32LE(22, 18); // offset to image data
  return Buffer.concat([header, pngBuf]);
}

export function ensureIcons() {
  fs.mkdirSync(buildDir, { recursive: true });
  const pngPath = path.join(buildDir, 'icon.png');
  const icoPath = path.join(buildDir, 'icon.ico');

  const png512 = renderIconPng(512);
  const png256 = renderIconPng(256);
  fs.writeFileSync(pngPath, png512);
  fs.writeFileSync(icoPath, wrapPngAsIco(png256));
  return { pngPath, icoPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { pngPath, icoPath } = ensureIcons();
  console.log(`Generated icons:\n  - ${pngPath}\n  - ${icoPath}`);
}
