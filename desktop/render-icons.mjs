import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const require = createRequire(new URL('./.brand-tools/package.json', import.meta.url));
const { Resvg } = require('@resvg/resvg-js');
const upstream = resolve(process.argv[2] || new URL('./upstream', import.meta.url).pathname);
const svg = readFileSync(join(upstream, 'public/z4-anime-mark.svg'));
const png = (width) => Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng());

const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map(png);
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const pos = 6 + i * 16;
  header[pos] = header[pos + 1] = size === 256 ? 0 : size;
  header.writeUInt16LE(1, pos + 4);
  header.writeUInt16LE(32, pos + 6);
  header.writeUInt32LE(images[i].length, pos + 8);
  header.writeUInt32LE(offset, pos + 12);
  offset += images[i].length;
});
const ico = Buffer.concat([header, ...images]);
const chunks = [['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024]].map(([type, size]) => {
  const image = png(size);
  const h = Buffer.alloc(8);
  h.write(type);
  h.writeUInt32BE(image.length + 8, 4);
  return Buffer.concat([h, image]);
});
const ih = Buffer.alloc(8);
ih.write('icns');
ih.writeUInt32BE(8 + chunks.reduce((n, c) => n + c.length, 0), 4);
const icns = Buffer.concat([ih, ...chunks]);
const large = png(1024);
for (const dir of ['public', 'src-tauri/icons']) {
  writeFileSync(join(upstream, dir, 'icon.png'), large);
  writeFileSync(join(upstream, dir, 'icon.ico'), ico);
  writeFileSync(join(upstream, dir, 'icon.icns'), icns);
}
console.log('Icônes z4 Anime générées.');
