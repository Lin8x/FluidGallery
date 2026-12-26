// The heavy per-pixel work of saving, as plain functions on arrays: used on the page for
// previews and in pixels.worker.js for full-size files. Each one can run on a strip of rows, so
// several workers can share a picture and the result is the same as in one go.

function clamp(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Tone curve for one channel value 0..1 after exposure. */
function toneLUT(a) {
  const lut = new Uint8ClampedArray(256);
  const ex = Math.pow(2, a.exposure / 100);
  const ct = 1 + a.contrast / 100;
  for (let i = 0; i < 256; i++) {
    // exposure: brighten along a curve so highlights don't clip hard
    let v = ex >= 1 ? 1 - Math.pow(1 - i / 255, ex) : (i / 255) * ex;
    // highlights and shadows: lift or lower each end, leaving the middle alone
    const hl = a.highlights / 100, sh = a.shadows / 100;
    v += hl * 0.35 * Math.max(0, v - 0.5) * 2 * v;
    v += sh * 0.35 * Math.max(0, 0.5 - v) * 2 * (1 - v);
    // whites and blacks move the end points
    const wt = 1 + a.whites / 250, bk = -a.blacks / 400;
    v = bk + v * (wt - bk);
    // contrast around the middle
    v = (v - 0.5) * ct + 0.5;
    // fade lifts the blacks
    v = a.fade / 100 * 0.18 + v * (1 - (a.fade / 100) * 0.18);
    lut[i] = clamp(Math.round(v * 255));
  }
  return lut;
}

/** How far a color is from gray of the same brightness, for split toning. */
function toneOffset(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [0, 0, 0];
  const v = parseInt(m[1], 16);
  const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((x) => (x - l) * 0.9);
}

const TONE_KEYS = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'saturation', 'vibrance', 'warmth', 'tint', 'fade'];
/** Whether `tonePixels` would change anything. */
export const hasTone = (a) => !!a.tone || TONE_KEYS.some((k) => a[k]);

/** Tone and color, in place. */
export function tonePixels(d, a) {
  const tone = a.tone ? [toneOffset(a.tone.sh), (a.tone.shK || 0) / 100, toneOffset(a.tone.hi), (a.tone.hiK || 0) / 100] : null;
  const lut = toneLUT(a);
  const sat = 1 + a.saturation / 100;
  const vib = a.vibrance / 100;
  const wr = a.warmth * 0.18, tg = a.tint * 0.15;
  for (let i = 0; i < d.length; i += 4) {
    let r = lut[d[i]], g = lut[d[i + 1]], b = lut[d[i + 2]];
    r += wr;
    b -= wr;
    g -= tg;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let s = sat;
    if (vib) {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const cur = mx ? (mx - mn) / mx : 0;
      s *= 1 + vib * (1 - cur);
    }
    r = l + (r - l) * s;
    g = l + (g - l) * s;
    b = l + (b - l) * s;
    if (tone) {
      // Color the shadows and the highlights, keeping the brightness.
      const v = l / 255, ws = (1 - v) * (1 - v) * tone[1], wh = v * v * tone[3];
      r += tone[0][0] * ws + tone[2][0] * wh;
      g += tone[0][1] * ws + tone[2][1] * wh;
      b += tone[0][2] * ws + tone[2][2] * wh;
    }
    d[i] = clamp(r);
    d[i + 1] = clamp(g);
    d[i + 2] = clamp(b);
  }
}

/** Local contrast, in place; `bl` is the same picture blurred wide. */
export function clarityPixels(d, bl, k) {
  const amt = k * 0.9;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const lb = 0.2126 * bl[i] + 0.7152 * bl[i + 1] + 0.0722 * bl[i + 2];
    // Strongest in the midtones, so skies and blacks don't clip.
    const mid = 1 - Math.abs(l / 127.5 - 1);
    const dl = (l - lb) * amt * (0.4 + 0.6 * mid);
    d[i] = clamp(d[i] + dl);
    d[i + 1] = clamp(d[i + 1] + dl);
    d[i + 2] = clamp(d[i + 2] + dl);
  }
}

/** Sharpens `s` (w × h) into a new array. The outermost pixels are copied as they are. */
export function sharpenPixels(s, w, h, k) {
  const o = new Uint8ClampedArray(s);
  const amt = k * 1.2, row = w * 4;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * row + x * 4;
      for (let p = i; p < i + 3; p++) {
        const blur = (s[p - 4] + s[p + 4] + s[p - row] + s[p + row]) / 4;
        o[p] = s[p] + (s[p] - blur) * amt;
      }
    }
  }
  return o;
}

/** Lanczos weights for making `src` samples into `dst` (larger) ones, 6 for each. */
export function weights(src, dst) {
  const at = new Int32Array(dst * 6), w = new Float32Array(dst * 6);
  const f = (x) => {
    if (x === 0) return 1;
    if (Math.abs(x) >= 3) return 0;
    const p = Math.PI * x;
    return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
  };
  for (let i = 0; i < dst; i++) {
    const c = ((i + 0.5) * src) / dst - 0.5;
    const first = Math.floor(c) - 2;
    let sum = 0;
    for (let j = 0; j < 6; j++) {
      at[i * 6 + j] = Math.min(src - 1, Math.max(0, first + j));
      sum += w[i * 6 + j] = f(c - first - j);
    }
    for (let j = 0; j < 6; j++) w[i * 6 + j] /= sum;
  }
  return { at, w };
}

/** The rows of a `sh`-row picture needed for rows y0 to y1 of it enlarged to `h` rows. */
export function rowsFor(sh, h, y0, y1) {
  const { at } = weights(sh, h);
  // One more on each side for sharpening.
  return [Math.max(0, at[y0 * 6] - 1), Math.min(sh, at[y1 * 6 - 1] + 2)];
}

/**
 * Rows y0 to y1 of an opaque sw × sh picture enlarged to w × h. `d` has the picture's rows from
 * `top` on (see rowsFor). Evens out the softness enlarging adds: each pixel first moves a little
 * away from its neighbors.
 */
export function enlargeRows({ d, sw, sh, top, w, h, y0, y1 }, amount = 0.35) {
  const n = d.length / 4 / sw;
  const X = weights(sw, w), Y = weights(sh, h);
  // Only the rows that are used: the first and last may just be there for their neighbors.
  const from = Y.at[y0 * 6] - top, to = Y.at[y1 * 6 - 1] - top + 1;
  const src = new Float32Array(sw * 3);
  const wide = new Float32Array(w * (to - from) * 3);
  for (let y = from; y < to; y++) {
    const up = (y ? y - 1 : 0) * sw, row = y * sw, down = (y < n - 1 ? y + 1 : y) * sw;
    for (let x = 0; x < sw; x++) {
      const l = x ? x - 1 : 0, r = x < sw - 1 ? x + 1 : x;
      for (let c = 0; c < 3; c++) {
        const v = d[(row + x) * 4 + c];
        const near = (d[(up + x) * 4 + c] + d[(down + x) * 4 + c] + d[(row + l) * 4 + c] + d[(row + r) * 4 + c]) / 4;
        src[x * 3 + c] = v + (v - near) * amount;
      }
    }
    for (let x = 0, o = (y - from) * w * 3; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = x * 6, e = j + 6; j < e; j++) {
        const k = X.w[j], s = X.at[j] * 3;
        r += k * src[s];
        g += k * src[s + 1];
        b += k * src[s + 2];
      }
      wide[o++] = r;
      wide[o++] = g;
      wide[o++] = b;
    }
  }
  const out = new Uint8ClampedArray(w * (y1 - y0) * 4); // clamps to 0…255 and rounds
  const line = new Float32Array(w * 3);
  for (let y = y0; y < y1; y++) {
    line.fill(0);
    for (let j = y * 6, e = j + 6; j < e; j++) {
      const k = Y.w[j];
      for (let i = 0, s = (Y.at[j] - top - from) * w * 3; i < line.length; i++, s++) line[i] += k * wide[s];
    }
    for (let i = 0, s = 0, o = (y - y0) * w * 4; i < w; i++, o += 4) {
      out[o] = line[s++];
      out[o + 1] = line[s++];
      out[o + 2] = line[s++];
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Clarity, tone and color, and sharpness on a strip of rows, in that order, as `adjust` in
 * render.js does them. `above` and `below` say how many extra rows the strip has on each side
 * for its neighbors; they're left out of the answer.
 */
export function adjustRows({ d, w, a, blur, above = 0, below = 0 }) {
  if (a.clarity) clarityPixels(d, blur, a.clarity / 100);
  if (hasTone(a)) tonePixels(d, a);
  if (a.sharpness) d = sharpenPixels(d, w, d.length / 4 / w, a.sharpness / 100);
  return above || below ? d.slice(above * w * 4, d.length - below * w * 4) : d;
}
