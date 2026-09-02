// Pure-Node PNG icon generator for the NEON HORIZON teleprompter PWA.
// Draws: rounded dark square + neon-cyan ring + neon-pink play triangle.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// --- PNG plumbing -------------------------------------------------------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(w, h, pixel) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (stride + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- artwork ------------------------------------------------------------
function inTriangle(x, y, ax, ay, bx, by, cx, cy) {
  const s1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const s2 = (cx - bx) * (y - by) - (cy - by) * (x - bx);
  const s3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}
function makePixel(s, rounded) {
  const cx = s / 2, cy = s / 2;
  const ringR = 0.34 * s, ringW = 0.05 * s;
  const rad = 0.22 * s;
  return (x, y) => {
    if (rounded) {
      const rx = Math.min(x, s - 1 - x), ry = Math.min(y, s - 1 - y);
      if (rx < rad && ry < rad) {
        const dx = rad - rx, dy = rad - ry;
        if (dx * dx + dy * dy > rad * rad) return [0, 0, 0, 0];
      }
    }
    const dx = x - cx, dy = y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    const tx = 0.41 * s, ty1 = 0.34 * s, ty2 = 0.66 * s, tipx = 0.71 * s;
    if (inTriangle(x, y, tx, ty1, tx, ty2, tipx, cy)) return [255, 0, 110, 255];
    if (Math.abs(d - ringR) < ringW / 2) return [0, 240, 255, 255];
    return [10, 10, 10, 255];
  };
}

const dir = process.argv[2];
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'icon-192.png'), encodePng(192, 192, makePixel(192, true)));
fs.writeFileSync(path.join(dir, 'icon-512.png'), encodePng(512, 512, makePixel(512, true)));
fs.writeFileSync(path.join(dir, 'icon-maskable-512.png'), encodePng(512, 512, makePixel(512, false)));
fs.writeFileSync(path.join(dir, 'apple-touch-icon.png'), encodePng(180, 180, makePixel(180, false)));
console.log('ICONS OK -> ' + dir);
