import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

// Reproduce the tray glyph at native icon sizes. PNG-backed ICO and ICNS are lossless.
function chunk(kind, data) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(kind, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}
const marks = [
  [4.5, 16],
  [10, 16],
  [14, 7],
  [18, 25],
  [22, 16],
  [27.5, 16],
];
function stroke(x, y) {
  let closest = Infinity;
  for (let i = 1; i < marks.length; i++) {
    const [u, v] = marks[i - 1];
    const dx = marks[i][0] - u;
    const dy = marks[i][1] - v;
    const t = Math.min(1, Math.max(0, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy)));
    closest = Math.min(closest, Math.hypot(x - u - dx * t, y - v - dy * t));
  }
  return closest;
}
function png(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header.set([8, 6], 8);
  const pixels = Buffer.alloc((size * 4 + 1) * size);
  const edge = value => Math.max(0, Math.min(1, (value * size) / 32 + 0.5));
  let offset = 0;
  for (let j = 0; j < size; j++) {
    offset++;
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) * 32) / size;
      const y = ((j + 0.5) * 32) / size;
      const alpha = edge(
        7.65 - Math.hypot(Math.max(0, Math.abs(x - 16) - 8), Math.max(0, Math.abs(y - 16) - 8)),
      );
      const line = edge(1.54 - stroke(x, y));
      const t = (x + y) / 64;
      for (const color of [122 - 51 * t, 120 - 53 * t, 250 - 49 * t])
        pixels[offset++] = Math.round(color + (255 - color) * line);
      pixels[offset++] = Math.round(alpha * 255);
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ico() {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const frames = sizes.map((size, i) => {
    const image = png(size);
    const j = 6 + 16 * i;
    header.set([size % 256, size % 256, 0, 0, 1, 0, 32, 0], j);
    header.writeUInt32LE(image.length, j + 8);
    header.writeUInt32LE(offset, j + 12);
    offset += image.length;
    return image;
  });
  return Buffer.concat([header, ...frames]);
}
function icns() {
  const frames = ['icp4', 'icp5', 'icp6', 'ic07', 'ic08', 'ic09', 'ic10'].map((name, i) => {
    const image = png(16 * 2 ** i);
    const entry = Buffer.alloc(8);
    entry.write(name);
    entry.writeUInt32BE(image.length + 8, 4);
    return Buffer.concat([entry, image]);
  });
  const header = Buffer.alloc(8);
  header.write('icns');
  const file = Buffer.concat([header, ...frames]);
  file.writeUInt32BE(file.length, 4);
  return file;
}
export async function createIcon(dir, mac) {
  const icon = join(dir, mac ? 'pulse.icns' : 'pulse.ico');
  await writeFile(icon, mac ? icns() : ico());
  return icon;
}
