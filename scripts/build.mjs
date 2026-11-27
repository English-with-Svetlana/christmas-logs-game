import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const artScale = .8;
const artWidth = width * artScale;
const artHeight = height * artScale;
const artRightX = rightX * artScale;
const artLeftWidth = Math.round(leftWidth * artScale);
// The blanket has a transparent header and outer margins. Keep the origin
// and an aligned crop so canvas placement and the preview use the same grid.
const blanketCrop = { y: 144, width: 784, height: 448 };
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

function webp(png, options) {
  return execFileSync('cwebp', ['-quiet', ...options, '-metadata', 'icc', '-o', '-', '--', '-'], {
    input: png, maxBuffer: 8 * 1024 * 1024,
  });
}

function qualityWebP(png, quality, ...options) {
  return webp(png, ['-q', String(quality), '-m', '6', '-sharp_yuv', '-alpha_q', '100', ...options]);
}

function encodeHalf(pixels, w, h, label) {
  const png = execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`,
    '-i', '-', '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-',
  ], { input: pixels, maxBuffer: 8 * 1024 * 1024 });
  const encoded = qualityWebP(png, 88);
  const decoded = decode(encoded, 'webp_pipe');
  if (decoded.length !== pixels.length || !decoded.every((byte, index) => index % 4 !== 3 || byte === pixels[index])) {
    throw new Error(`Alpha verification failed for ${label}`);
  }
  return encoded;
}

function cropBlanket(pixels, width) {
  const crop = Buffer.alloc(blanketCrop.width * blanketCrop.height * 4);
  for (let y = 0; y < artHeight; y++) {
    const row = y * width * 4;
    const inside = y >= blanketCrop.y && y < blanketCrop.y + blanketCrop.height;
    if (inside) {
      pixels.copy(crop, (y - blanketCrop.y) * blanketCrop.width * 4,
        row, row + blanketCrop.width * 4);
    }
    for (let x = inside ? blanketCrop.width : 0; x < width; x++) {
      if (pixels[row + x * 4 + 3] > 1) {
        throw new Error('The blanket crop would remove visible artwork.');
      }
    }
  }
  return crop;
}

const pairs = [];
for (let id = 1; id <= 8; id++) {
  const path = `images/${id}.png`;
  const png = readFileSync(path);
  if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
    throw new Error(`${path} dimensions changed. Review the split coordinates.`);
  }
  // Resize the whole log first so both halves share a pixel grid and alpha edge.
  const resized = webp(png, ['-z', '0', '-resize', String(artWidth), String(artHeight)]);
  const original = decode(resized, 'webp_pipe');
  const left = Buffer.alloc(artLeftWidth * artHeight * 4);
  const rightWidth = artWidth - artRightX;
  const right = Buffer.alloc(rightWidth * artHeight * 4);
  let segment = 0;
  for (let y = 0; y < artHeight; y++) {
    const sourceY = y / artScale;
    while (sourceY > edge[segment + 1][0] && segment < edge.length - 2) segment++;
    const [top, start] = edge[segment];
    const [bottom, end] = edge[segment + 1];
    const seam = Math.round(artScale * (start + (end - start) * (sourceY - top) / (bottom - top)));
    const row = y * artWidth * 4;
    const cut = row + seam * 4;
    original.copy(left, y * artLeftWidth * 4, row, cut);
    original.copy(right, (y * rightWidth + seam - artRightX) * 4, cut, row + artWidth * 4);
  }
  const halves = [
    ['left', left, artLeftWidth, artHeight],
    ['right', cropBlanket(right, rightWidth), blanketCrop.width, blanketCrop.height],
  ];
  const pair = {};
  for (const [side, pixels, w, h] of halves) {
    const label = `${id}-${side}`;
    pair[side] = publish(`${label}.webp`, encodeHalf(pixels, w, h, label));
  }
  pairs.push(pair);
}

const images = {};
for (const [name, quality, resize] of [
  ['background', 87], ['close', 91, 320], ['tick', 91, 320], ['pablo', 91],
]) {
  const png = readFileSync(`images/${name}.png`);
  const dimensions = resize ? ['-resize', String(resize), '0'] : [];
  if (name === 'background') {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const scale = Math.floor(Math.min(width / 16, height / 9));
    const cropWidth = scale * 16;
    const cropHeight = scale * 9;
    if (width !== cropWidth || height !== cropHeight) {
      // Trim only the edge pixels needed for an exact 16:9 WebP.
      dimensions.push('-crop', String(Math.floor((width - cropWidth) / 2)),
        String(Math.floor((height - cropHeight) / 2)), String(cropWidth), String(cropHeight));
    }
  }
  images[name] = publish(`${name}.webp`, qualityWebP(png, quality, ...dimensions));
}
const geometry = { width, height, rightX, artWidth, artHeight, artRightX, blanketCrop };
const config = JSON.stringify({ images, pairs, geometry });
const js = publish('game.js', `const assets = ${config};\n${readFileSync('src/game.js', 'utf8')}`);
const css = publish('game.css', readFileSync('src/game.css', 'utf8'));
const html = readFileSync('src/index.html', 'utf8');
const entry = html.replaceAll(/@@(js|css|background|firstLog|fifthLog)@@/g,
  (_, key) => ({ js, css, background: images.background, firstLog: pairs[0].left, fifthLog: pairs[4].left })[key]);
const revision = createHash('sha256').update(entry).digest('hex').slice(0, 12);
writeFileSync('docs/index.html', entry.replace('@@revision@@', revision));
writeFileSync('docs/version.txt', `${revision}\n`);
writeFileSync('docs/.nojekyll', '');
console.log(`Built docs/index.html and ${output.size} fingerprinted resources.`);
