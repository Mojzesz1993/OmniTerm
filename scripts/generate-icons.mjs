/**
 * Zero-dependency icon generator for OmniTerm.
 * Generates:
 *  - build/icon.png (512x512 RGBA for macOS/Linux/BrowserWindow)
 *  - build/icon.ico (Multi-resolution 16, 24, 32, 48, 64, 128, 256px Windows ICO)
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
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mix(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdfRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.2 / size; // Anti-aliasing feather in normalized [0..1] coords

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5) / size;

    for (let px = 0; px < size; px++) {
      const idx = (py * size + px) * 4;
      const nx = (px + 0.5) / size;

      // Rounded squircle bounds
      const outerSdf = sdfRoundedBox(nx, ny, 0.5, 0.5, 0.46, 0.46, 0.21);
      const outerAlpha = 1 - smoothstep(-aa, aa, outerSdf);
      if (outerAlpha <= 0.002) {
        continue;
      }

      const tDiag = clamp((nx + ny) * 0.5, 0, 1);

      // Background gradient (#1b2138 -> #0d101b)
      let r = mix(27, 13, tDiag);
      let g = mix(33, 16, tDiag);
      let b = mix(56, 27, tDiag);

      // Subtle terminal header band & divider (only cleanly visible at >= 24px)
      if (size >= 24) {
        const headerBand = 1 - smoothstep(0.285, 0.295, ny);
        if (headerBand > 0) {
          r = mix(r, 34, headerBand * 0.45);
          g = mix(g, 41, headerBand * 0.45);
          b = mix(b, 66, headerBand * 0.45);
        }

        const divDist = distToSegment(nx, ny, 0.14, 0.295, 0.86, 0.295);
        const divMask = 1 - smoothstep(0.006, 0.006 + aa, divDist);
        if (divMask > 0) {
          r = mix(r, 56, divMask * 0.75);
          g = mix(g, 68, divMask * 0.75);
          b = mix(b, 108, divMask * 0.75);
        }

        const dotR = 0.033;
        const dots = [
          { cx: 0.22, cy: 0.205, col: [247, 118, 142] },
          { cx: 0.32, cy: 0.205, col: [224, 175, 104] },
          { cx: 0.42, cy: 0.205, col: [158, 206, 106] },
        ];
        for (const d of dots) {
          const dd = Math.hypot(nx - d.cx, ny - d.cy) - dotR;
          const dm = 1 - smoothstep(-aa, aa, dd);
          if (dm > 0) {
            r = mix(r, d.col[0], dm);
            g = mix(g, d.col[1], dm);
            b = mix(b, d.col[2], dm);
          }
        }
      }

      // Bold prompt chevron ">"
      const strokeHalf = size <= 24 ? 0.052 : 0.042;
      const yTop = size <= 24 ? 0.30 : 0.44;
      const yMid = size <= 24 ? 0.52 : 0.58;
      const yBot = size <= 24 ? 0.74 : 0.72;
      const d1 = distToSegment(nx, ny, 0.24, yTop, 0.46, yMid);
      const d2 = distToSegment(nx, ny, 0.46, yMid, 0.24, yBot);
      const chevMask = 1 - smoothstep(strokeHalf - aa, strokeHalf + aa, Math.min(d1, d2));
      if (chevMask > 0) {
        r = mix(r, mix(122, 125, tDiag), chevMask);
        g = mix(g, mix(180, 224, tDiag), chevMask);
        b = mix(b, 255, chevMask);
      }

      // Bold neon emerald cursor bar "_"
      const barDist = distToSegment(nx, ny, 0.52, yBot, 0.76, yBot);
      const barMask = 1 - smoothstep(strokeHalf - aa, strokeHalf + aa, barDist);
      if (barMask > 0) {
        r = mix(r, 158, barMask);
        g = mix(g, 224, barMask);
        b = mix(b, 118, barMask);
      }

      // Luminous gradient border (#7aa2f7 -> #7dcfff -> #bb9af7)
      const rimThickness = size <= 24 ? 0.065 : 0.044;
      const innerSdf = sdfRoundedBox(
        nx,
        ny,
        0.5,
        0.5,
        0.46 - rimThickness,
        0.46 - rimThickness,
        Math.max(0.05, 0.21 - rimThickness)
      );
      const rimMask = smoothstep(-aa, aa, innerSdf);
      if (rimMask > 0) {
        const rr = mix(122, 187, tDiag);
        const rg = mix(178, 154, tDiag);
        const rb = 247;
        r = mix(r, rr, rimMask);
        g = mix(g, rg, rimMask);
        b = mix(b, rb, rimMask);
      }

      rgba[idx] = Math.round(clamp(r, 0, 255));
      rgba[idx + 1] = Math.round(clamp(g, 0, 255));
      rgba[idx + 2] = Math.round(clamp(b, 0, 255));
      rgba[idx + 3] = Math.round(clamp(outerAlpha * 255, 0, 255));
    }
  }
  return rgba;
}

function renderIconPng(size) {
  const rgba = renderIconRgba(size);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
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

/**
 * Encodes a standard Windows 32-bit BGRA DIB (BITMAPINFOHEADER + bottom-up XOR pixels + AND mask)
 * for full compatibility with NSIS makensis, Explorer, and Taskbar at sizes <= 128px.
 */
function renderIconDib(size) {
  const rgba = renderIconRgba(size);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); // biSize
  header.writeInt32LE(size, 4); // biWidth
  header.writeInt32LE(size * 2, 8); // biHeight (XOR + AND)
  header.writeUInt16LE(1, 12); // biPlanes
  header.writeUInt16LE(32, 14); // biBitCount (32-bit BGRA)
  header.writeUInt32LE(0, 16); // BI_RGB

  const xorBuf = Buffer.alloc(size * size * 4);
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andBuf = Buffer.alloc(andRowBytes * size);

  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y; // Bottom-up DIB
    for (let x = 0; x < size; x++) {
      const srcIdx = (srcY * size + x) * 4;
      const dstIdx = (y * size + x) * 4;
      xorBuf[dstIdx] = rgba[srcIdx + 2]; // B
      xorBuf[dstIdx + 1] = rgba[srcIdx + 1]; // G
      xorBuf[dstIdx + 2] = rgba[srcIdx]; // R
      xorBuf[dstIdx + 3] = rgba[srcIdx + 3]; // A
      if (rgba[srcIdx + 3] < 128) {
        andBuf[y * andRowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  header.writeUInt32LE(xorBuf.length + andBuf.length, 20);
  return Buffer.concat([header, xorBuf, andBuf]);
}

function buildMultiSizeIco(sizes) {
  const frames = sizes.map((size) => ({
    size,
    data: size >= 256 ? renderIconPng(size) : renderIconDib(size),
  }));

  const count = frames.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  let offset = 6 + count * 16;
  frames.forEach((f, i) => {
    const entryOffset = 6 + i * 16;
    header[entryOffset] = f.size >= 256 ? 0 : f.size;
    header[entryOffset + 1] = f.size >= 256 ? 0 : f.size;
    header[entryOffset + 2] = 0; // palette
    header[entryOffset + 3] = 0; // reserved
    header.writeUInt16LE(1, entryOffset + 4); // planes
    header.writeUInt16LE(32, entryOffset + 6); // bpp
    header.writeUInt32LE(f.data.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);
    offset += f.data.length;
  });

  return Buffer.concat([header, ...frames.map((f) => f.data)]);
}

export function ensureIcons() {
  fs.mkdirSync(buildDir, { recursive: true });
  const pngPath = path.join(buildDir, 'icon.png');
  const icoPath = path.join(buildDir, 'icon.ico');

  const png512 = renderIconPng(512);
  const icoBuf = buildMultiSizeIco([16, 24, 32, 48, 64, 256]);
  fs.writeFileSync(pngPath, png512);
  fs.writeFileSync(icoPath, icoBuf);
  return { pngPath, icoPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { pngPath, icoPath } = ensureIcons();
  console.log(`Generated multi-res icons:\n  - ${pngPath}\n  - ${icoPath}`);
}
