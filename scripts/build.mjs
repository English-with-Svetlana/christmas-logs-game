import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
mkdirSync('docs/assets', { recursive: true });

// Shared illustrated blanket edge, sampled from the original 1800 × 750 artwork.
// Each entry is [row, first blanket pixel]. Trace around the back leg at the bottom.
const edge = [
  [0, 800], [255, 800], [263, 865], [270, 943], [279, 963],
  [289, 979], [307, 990], [329, 996], [357, 999], [391, 1000],
  [429, 998], [479, 992], [534, 983], [583, 976], [620, 973],
  [651, 972], [676, 978], [710, 989], [727, 993], [737, 990],
  [746, 970], [749, 961],
];
const width = 1800;
const height = 750;
const leftWidth = 1001;
const rightX = 800;
const output = new Set();

function publish(name, bytes) {
  const dot = name.lastIndexOf('.');
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const filename = `${name.slice(0, dot)}.${hash}${name.slice(dot)}`;
  output.add(filename);
  writeFileSync(`docs/assets/${filename}`, bytes);
  return `./assets/${filename}`;
}

function decode(input, format) {
  return execFileSync('ffmpeg', [
    '-v', 'error', '-f', format, '-i', '-', '-frames:v', '1',
    '-pix_fmt', 'rgba', '-f', 'rawvideo', '-',
  ], { input, maxBuffer: 8 * 1024 * 1024 });
}

function losslessWebP(png, pixels, label) {
  const encoded = execFileSync('cwebp', [
    '-quiet', '-z', '9', '-exact', '-metadata', 'icc', '-o', '-', '--', '-',
  ], { input: png, maxBuffer: 8 * 1024 * 1024 });
  if (!decode(encoded, 'webp_pipe').equals(pixels)) {
    throw new Error(`Lossless verification failed for ${label}`);
  }
  return encoded;
}

function encodeHalf(pixels, w, h, label) {
  const png = execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`,
    '-i', '-', '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-',
  ], { input: pixels, maxBuffer: 8 * 1024 * 1024 });
  return losslessWebP(png, pixels, label);
}

const pairs = [];
for (let id = 1; id <= 8; id++) {
  const path = `images/${id}.png`;
  const png = readFileSync(path);
  if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
    throw new Error(`${path} dimensions changed. Review the split coordinates.`);
  }
  const original = decode(png, 'png_pipe');
  const left = Buffer.alloc(leftWidth * height * 4);
  const rightWidth = width - rightX;
  const right = Buffer.alloc(rightWidth * height * 4);
  let segment = 0;
  for (let y = 0; y < height; y++) {
    while (y > edge[segment + 1][0]) segment++;
    const [top, start] = edge[segment];
    const [bottom, end] = edge[segment + 1];
    const seam = Math.round(start + (end - start) * (y - top) / (bottom - top));
    const row = y * width * 4;
    original.copy(left, y * leftWidth * 4, row, row + seam * 4);
    right.set(original.subarray(row + seam * 4, row + width * 4),
      (y * rightWidth + seam - rightX) * 4);
    const leftRow = left.subarray(y * leftWidth * 4, (y * leftWidth + seam) * 4);
    const rightOffset = (y * rightWidth + seam - rightX) * 4;
    const rightRow = right.subarray(rightOffset, (y + 1) * rightWidth * 4);
    if (!leftRow.equals(original.subarray(row, row + seam * 4))
        || !rightRow.equals(original.subarray(row + seam * 4, row + width * 4))) {
      throw new Error(`Reassembly differs from the original on log ${id}, row ${y}`);
    }
  }
  const halves = [
    ['left', left, leftWidth, height],
    ['right', right, rightWidth, height],
  ];
  const pair = {};
  for (const [side, pixels, w, h] of halves) {
    const label = `${id}-${side}`;
    pair[side] = publish(`${label}.webp`, encodeHalf(pixels, w, h, label));
  }
  pairs.push(pair);
}

const images = {};
for (const name of ['background', 'close', 'tick', 'pablo']) {
  const png = readFileSync(`images/${name}.png`);
  const webp = losslessWebP(png, decode(png, 'png_pipe'), name);
  images[name] = webp.length < png.length
    ? publish(`${name}.webp`, webp)
    : publish(`${name}.png`, png);
}
const geometry = { width, height, rightX };
const config = JSON.stringify({ images, pairs, geometry });
const js = publish('game.js', `const assets = ${config};\n${readFileSync('src/game.js', 'utf8')}`);
const css = publish('game.css', readFileSync('src/game.css', 'utf8'));
const html = readFileSync('src/index.html', 'utf8');
writeFileSync('docs/index.html', html.replaceAll(/@@(js|css|background)@@/g,
  (_, key) => ({ js, css, background: images.background })[key]));
writeFileSync('docs/.nojekyll', '');
for (const filename of readdirSync('docs/assets')) {
  if (/\.[a-f0-9]{12}\.(js|css|png|webp)$/.test(filename) && !output.has(filename)) {
    unlinkSync(`docs/assets/${filename}`);
  }
}
console.log(`Built docs/index.html and ${output.size} fingerprinted resources.`);
