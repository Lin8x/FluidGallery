// Checks removing a watermark from a photo: finding it, telling it from the photo and filling it.
//
//   node tests/heal.mjs
import { findMarks, heal, strokesIn } from '../src/lib/editor/heal.js';

const W = 900, H = 600;
let failed = 0;
const check = (name, ok, got = '') => {
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : got);
  if (!ok) failed++;
};

/** A soft picture with some texture, always the same. */
function photo() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, n = ((x * 7919 + y * 104729) % 13) - 6;
    data[i] = 70 + x / 12 + 8 * Math.sin(x / 9 + y / 23) + n;
    data[i + 1] = 90 + y / 10 + 8 * Math.sin(x / 9 + y / 23) + n;
    data[i + 2] = 120 + n;
    data[i + 3] = 255;
  }
  return { data, width: W, height: H };
}
// Letters as 5×7 dots.
const LETTERS = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
};
function write(img, text, x0, y0, dot, alpha) {
  const ink = new Uint8Array(W * H);
  [...text].forEach((ch, n) => LETTERS[ch].forEach((row, r) => [...row].forEach((v, c) => {
    if (v === '1') for (let y = 0; y < dot; y++) for (let x = 0; x < dot; x++) ink[(y0 + r * dot + y) * W + x0 + (n * 6 + c) * dot + x] = 1;
  })));
  ink.forEach((v, i) => {
    if (v) for (let c = 0; c < 3; c++) img.data[i * 4 + c] += (255 - img.data[i * 4 + c]) * alpha;
  });
  return ink;
}
const off = (a, b, where) => {
  let s = 0, n = 0, most = 0;
  where.forEach((v, i) => {
    if (!v) return;
    const d = Math.abs(a.data[i * 4 + 1] - b.data[i * 4 + 1]);
    s += d;
    n++;
    most = Math.max(most, d);
  });
  return { mean: s / n, most };
};

const clean = photo();
check('nothing found in a photo without a mark', findMarks(clean).length === 0);

for (const alpha of [0.5, 0.95]) {
  const img = photo();
  const ink = write(img, 'SAMPLE', 720, 550, 4, alpha);
  const found = findMarks(img);
  const b = found[0] || { x: 0, y: 0, w: 0, h: 0 };
  check(`found at ${alpha}`, found.length === 1 && b.x * W <= 720 && (b.x + b.w) * W >= 859 && b.y * H <= 550 && (b.y + b.h) * H >= 577 && b.w < 0.25 && b.h < 0.15, JSON.stringify(found));

  const area = new Uint8Array(W * H);
  for (let y = 540; y < 590; y++) area.fill(1, y * W + 705, y * W + 875);
  const strokes = strokesIn(img, area);
  const n = strokes ? strokes.reduce((a, v) => a + v, 0) : 0;
  check(`lettering told apart at ${alpha}`, strokes && ink.every((v, i) => !v || strokes[i]) && n < 170 * 50 * 0.85, n);

  for (const [name, mask] of [['lettering', strokes], ['whole box', area]]) {
    const out = { ...img, data: new Uint8ClampedArray(img.data) };
    heal(out, mask);
    const d = off(out, clean, ink);
    check(`${name} filled at ${alpha}`, d.mean < 9 && d.most < 45, JSON.stringify(d));
    check('the rest of the photo is untouched', out.data.every((v, i) => mask[i >> 2] || v === img.data[i]));
    const again = { ...img, data: new Uint8ClampedArray(img.data) };
    heal(again, mask);
    check('the same every time', again.data.every((v, i) => v === out.data[i]));
  }
}

// Marks that touch the corner, or leave almost nothing to copy from, still get filled.
const tiny = { data: new Uint8ClampedArray(24 * 24 * 4).fill(100), width: 24, height: 24 };
const m = new Uint8Array(24 * 24);
for (let y = 0; y < 14; y++) m.fill(1, y * 24, y * 24 + 14);
for (let i = 0; i < m.length; i++) if (m[i]) tiny.data[i * 4] = 255;
heal(tiny, m);
check('a corner of a tiny picture', tiny.data.every((v) => Math.abs(v - 100) < 3));

process.exit(failed ? 1 : 0);
