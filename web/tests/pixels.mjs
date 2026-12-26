// Saving shares a photo between workers in strips of rows: whatever the strips, the pixels have
// to be the same as doing the whole photo in one go.
//
//   node tests/pixels.mjs
import { adjustRows, enlargeRows, rowsFor } from '../src/lib/editor/px-core.js';

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const strips = (h, n) => Array.from({ length: Math.ceil(h / n) }, (_, i) => [i * n, Math.min(h, (i + 1) * n)]);

/** Noise over a gradient: every row differs from its neighbors. */
function picture(w, h, seed) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 48271) % 2147483647;
    d[i] = i % 4 === 3 ? 255 : (i / d.length) * 160 + (seed % 90);
  }
  return d;
}

const none = Object.fromEntries(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'saturation', 'vibrance', 'warmth', 'tint', 'fade', 'clarity', 'sharpness'].map((k) => [k, 0]));
const W = 61, H = 97, row = W * 4;
for (const [name, set] of [
  ['tone', { contrast: 18, saturation: 25, vibrance: 20 }],
  ['sharpness', { sharpness: 60 }],
  ['everything', { exposure: 12, shadows: 30, warmth: 20, clarity: 40, sharpness: 80, tone: { sh: '#0b7f8c', shK: 40, hi: '#ff9a3c', hiK: 32 } }],
]) {
  const a = { ...none, ...set };
  const d = picture(W, H, 7), blur = picture(W, H, 99);
  const whole = adjustRows({ d: d.slice(), w: W, a, blur });
  check(!same(whole, d), `${name} changes the picture`);
  for (const n of [1, 16, 40]) {
    const out = new Uint8ClampedArray(d.length);
    for (const [y0, y1] of strips(H, n)) {
      const above = y0 ? 1 : 0, below = y1 < H ? 1 : 0;
      const at = [(y0 - above) * row, (y1 + below) * row];
      out.set(adjustRows({ d: d.slice(...at), w: W, a, blur: blur.slice(...at), above, below }), y0 * row);
    }
    check(same(out, whole), `${name} in strips of ${n} rows is the same as in one go`);
  }
}

for (const [sw, sh, w, h] of [[40, 30, 160, 120], [33, 71, 71, 153], [5, 4, 20, 16]]) {
  const d = picture(sw, sh, 3);
  const whole = enlargeRows({ d, sw, sh, top: 0, w, h, y0: 0, y1: h });
  check(whole.length === w * h * 4, `${sw} × ${sh} enlarges to ${w} × ${h}`);
  for (const n of [1, 16, 50]) {
    const out = new Uint8ClampedArray(whole.length);
    for (const [y0, y1] of strips(h, n)) {
      const [top, end] = rowsFor(sh, h, y0, y1);
      out.set(enlargeRows({ d: d.slice(top * sw * 4, end * sw * 4), sw, sh, top, w, h, y0, y1 }), y0 * w * 4);
    }
    check(same(out, whole), `  and in strips of ${n} rows is the same as in one go`);
  }
}
process.exit(failed ? 1 : 0);
