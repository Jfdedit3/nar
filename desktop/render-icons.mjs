import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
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

// Android : icônes de lanceur, premier plan adaptatif et écrans de démarrage.
const res = join(upstream, 'android/app/src/main/res');
writeFileSync(join(res, 'values/z4_colors.xml'), '<resources><color name="z4_icon_background">#17151a</color></resources>\n');
const renderSvg = (source) => Buffer.from(new Resvg(source).render().asPng());
for (const api of ['v26', 'v33']) {
  for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const file = join(res, 'mipmap-anydpi-' + api, name);
    writeFileSync(file, readFileSync(file, 'utf8').replace('@android:color/transparent', '@color/z4_icon_background'));
  }
}
const nestedMark = svg.toString().replace('<svg ', '<svg x="0" y="0" width="256" height="256" ');
for (const [density, size] of Object.entries({mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192})) {
  const dir = join(res, 'mipmap-' + density);
  const icon = png(size);
  writeFileSync(join(dir, 'ic_launcher.png'), icon);
  writeFileSync(join(dir, 'ic_launcher_round.png'), icon);
  const fgSize = Math.round(size * 108 / 48);
  const fg = renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${fgSize}" height="${fgSize}" viewBox="-64 -64 384 384">${nestedMark}</svg>`);
  writeFileSync(join(dir, 'ic_launcher_foreground.png'), fg);
}
for (const dir of readdirSync(res).filter((name) => name.startsWith('drawable'))) {
  const file = join(res, dir, 'splash.png');
  try {
    const original = readFileSync(file);
    const width = original.readUInt32BE(16), height = original.readUInt32BE(20);
    const size = Math.round(Math.min(width, height) * 0.32);
    const x = Math.round((width - size) / 2), y = Math.round((height - size) / 2);
    const mark = nestedMark.replace('x="0" y="0" width="256" height="256"', `x="${x}" y="${y}" width="${size}" height="${size}"`);
    writeFileSync(file, renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#17151a"/>${mark}</svg>`));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
