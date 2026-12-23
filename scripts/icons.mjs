// Exports one app icon for every platform. Run it through scripts/icons.sh.
//
// The source is a 1024x1024 SVG with two groups, <g id="background"> and <g id="object">.
// Two optional files beside it are used when they exist:
//   <name>.small.svg   the same two groups without fine detail, for 32 px and smaller
//   <name>.glyph.svg   one flat shape, for themed (Android), tinted (iOS) and symbolic (Linux) icons
// The shape every icon is cut to is design/icons/shape.svg.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(join(root, 'web/'))('playwright-core');
const [, , src, out] = process.argv;
const SHAPE = readFileSync(join(root, 'design/icons/shape.svg'), 'utf8').match(/\bd="([^"]+)"/)[1];

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const page = await browser.newPage();

/** The layers of a source file, as SVG text. */
async function layersOf(kind, need) {
  const f = src.replace(/\.svg$/, `${kind}.svg`);
  if (!existsSync(f)) return null;
  const got = await page.evaluate((text) => {
    const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    const part = (sel) => [...svg.querySelectorAll(sel)].map((e) => e.outerHTML).join('');
    return { defs: part(':scope > defs'), background: part(':scope > #background'), object: part(':scope > #object'), box: svg.getAttribute('viewBox') };
  }, readFileSync(f, 'utf8'));
  if (got.box !== '0 0 1024 1024') throw new Error(`${f}: the viewBox must be 0 0 1024 1024`);
  for (const k of need) if (!got[k]) throw new Error(`${f}: no <g id="${k}">`);
  return got;
}
const full = await layersOf('', ['background', 'object']);
const small = await layersOf('.small', ['background', 'object']);
const glyph = await layersOf('.glyph', ['object']);

const art = (size) => (size <= 32 && small ? small : full);
const svg = (w, h, body, view = '0 0 1024 1024') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${view}">${body}</svg>`;
const all = (a) => a.defs + a.background + a.object;
const cut = (body) => `<clipPath id="cut"><path d="${SHAPE}"/></clipPath><g clip-path="url(#cut)">${body}</g>`;
const scaled = (k, body) => `<g transform="translate(512 512) scale(${k}) translate(-512 -512)">${body}</g>`;

// The icon in the shape each place wants.
const icon = (s) => svg(s, s, cut(all(art(s)))); // cut to the shape, edge to edge
const square = (s) => svg(s, s, all(art(s))); // not cut: the system does it
const maskable = (s) => svg(s, s, art(s).defs + art(s).background + scaled(0.86, art(s).object)); // clear of the edge of a circle
const round = (s) => svg(s, s, `<clipPath id="cut"><circle cx="512" cy="512" r="512"/></clipPath><g clip-path="url(#cut)">${maskable(1024)}</g>`);
// Apple's macOS grid: an 824 px shape on a 1024 px canvas, with a soft shadow under it.
const mac = (s) =>
  svg(s, s, `<filter id="under" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".3"/></filter><g filter="url(#under)"><g transform="translate(100 100) scale(.8046875)">${cut(all(art(s)))}</g></g>`);
// Android's layers are 108 dp and show the middle 72 dp, so the source's 1024 px are those 72.
const LAYER = '-256 -256 1536 1536';
const androidBack = (s) => svg(s, s, full.defs + full.background);
const androidFront = (s) => svg(s, s, full.defs + full.object, LAYER);
const flat = (s, color, view) => svg(s, s, `<g color="${color}" fill="${color}">${glyph.defs}${glyph.object}</g>`, view);
// Wide art: the background fills it and the object sits in the middle.
const wide = (w, h, k = 1) =>
  svg(w, h, `${full.defs}<svg width="${w}" height="${h}" viewBox="0 0 1024 1024" preserveAspectRatio="none">${full.background}</svg><svg x="${(w - h * k) / 2}" y="${(h - h * k) / 2}" width="${h * k}" height="${h * k}" viewBox="0 0 1024 1024" overflow="visible">${full.object}</svg>`, `0 0 ${w} ${h}`);

let files = 0;
function write(name, data) {
  mkdirSync(dirname(join(out, name)), { recursive: true });
  writeFileSync(join(out, name), data);
  files++;
}
async function render(body, w, h = w, solid = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${body}`);
  return page.screenshot({ omitBackground: !solid });
}
const png = async (name, body, w, h, solid) => write(name, await render(body, w, h, solid));

/** Windows .ico: every size as a PNG inside. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(([size, data], i) => {
    const e = 6 + 16 * i;
    head[e] = head[e + 1] = size === 256 ? 0 : size;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...images.map(([, d]) => d)]);
}
/** macOS .icns: the PNG entries for 16 to 512 px, at 1x and 2x. */
function icns(bySize) {
  const TYPES = [['icp4', 16], ['icp5', 32], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512]];
  const part = (type, data) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, 'latin1');
    h.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([h, data]);
  };
  return part('icns', Buffer.concat(TYPES.map(([t, s]) => part(t, bySize[s]))));
}

// Android
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DENSITY)) {
  const dir = `android/res/mipmap-${d}`;
  await png(`${dir}/ic_launcher_background.png`, androidBack(108 * k), 108 * k, 108 * k, true);
  await png(`${dir}/ic_launcher_foreground.png`, androidFront(108 * k), 108 * k);
  if (glyph) await png(`${dir}/ic_launcher_monochrome.png`, flat(108 * k, '#fff', LAYER), 108 * k);
  await png(`${dir}/ic_launcher.png`, icon(48 * k), 48 * k);
  await png(`${dir}/ic_launcher_round.png`, round(48 * k), 48 * k);
}
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
${glyph ? '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />\n' : ''}</adaptive-icon>
`;
write('android/res/mipmap-anydpi-v26/ic_launcher.xml', adaptive);
write('android/res/mipmap-anydpi-v26/ic_launcher_round.xml', adaptive);
await png('android/res/drawable-xhdpi/banner.png', wide(320, 180), 320, 180, true);

// iOS and iPadOS: one 1024 px image for each appearance
const ios = 'ios/AppIcon.appiconset';
const look = (v) => (v ? { appearances: [{ appearance: 'luminosity', value: v }] } : {});
const images = [[null, 'light.png']];
await png(`${ios}/light.png`, square(1024), 1024, 1024, true);
await png(`${ios}/dark.png`, svg(1024, 1024, full.defs + full.object), 1024); // the system adds the dark background
images.push(['dark', 'dark.png']);
if (glyph) {
  await png(`${ios}/tinted.png`, `<div style="background:#000">${flat(1024, '#fff')}</div>`, 1024, 1024, true);
  images.push(['tinted', 'tinted.png']);
}
write(`${ios}/Contents.json`, JSON.stringify({ images: images.map(([v, filename]) => ({ filename, idiom: 'universal', platform: 'ios', size: '1024x1024', ...look(v) })), info: { author: 'xcode', version: 1 } }, null, 2) + '\n');

// macOS
const macs = {};
for (const s of [16, 32, 64, 128, 256, 512, 1024]) macs[s] = await render(mac(s), s);
for (const s of [16, 32, 128, 256, 512]) {
  write(`macos/icon.iconset/icon_${s}x${s}.png`, macs[s]);
  write(`macos/icon.iconset/icon_${s}x${s}@2x.png`, macs[s * 2]);
}
write('macos/icon.icns', icns(macs));

// Windows
const ICO = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const wins = {};
for (const s of ICO) wins[s] = await render(icon(s), s);
write('windows/icon.ico', ico(ICO.map((s) => [s, wins[s]])));
for (const s of [44, 71, 150, 310]) await png(`windows/Square${s}x${s}Logo.png`, icon(s), s);
await png('windows/Wide310x150Logo.png', wide(310, 150), 310, 150, true);
await png('windows/StoreLogo.png', icon(50), 50);

// Linux
const APP = 'io.github.lin8x.fluidgallery';
for (const s of [16, 22, 24, 32, 48, 64, 96, 128, 256, 512]) await png(`linux/hicolor/${s}x${s}/apps/${APP}.png`, icon(s), s);
write(`linux/hicolor/scalable/apps/${APP}.svg`, icon(1024) + '\n');
if (glyph) write(`linux/hicolor/symbolic/apps/${APP}-symbolic.svg`, flat(16, '#2e3436') + '\n');

// Web and PWA
write('web/icon.svg', icon(1024) + '\n');
write('web/favicon.ico', ico([16, 32, 48].map((s) => [s, wins[s]])));
for (const s of [192, 512]) {
  await png(`web/icon-${s}.png`, icon(s), s);
  await png(`web/maskable-${s}.png`, maskable(s), s, s, true);
}
if (glyph) await png('web/monochrome-512.png', flat(512, '#fff'), 512);
await png('web/apple-touch-icon.png', square(180), 180, 180, true);

// Stores and README
await png('store/play-icon-512.png', square(512), 512, 512, true);
await png('store/play-feature-1024x500.png', wide(1024, 500, 1.15), 1024, 500, true);
await png('store/social-preview-1280x640.png', wide(1280, 640, 1.1), 1280, 640, true);
await png('store/readme-logo.png', icon(256), 256);

await browser.close();
if (!small) console.log('icons: no .small.svg, so 32 px and smaller use the full drawing');
if (!glyph) console.log('icons: no .glyph.svg, so the themed, tinted and symbolic icons were left out');
console.log(`icons: ${files} files in ${out}`);
