// Rebuilds what's behind a watermark, logo, date stamp or anything else you mark, from the
// rest of the photo. Plain pixel math with no page access, so it runs in a worker
// (heal.worker.js) and in the tests.
//
//   strokesIn()  inside a box, which pixels are the mark and which are the photo
//   heal()       fills the marked pixels with matching patches of the photo around them
//   findMarks()  looks for text and logos near the edges, for "Find it for me"
//
// Images are {data: RGBA bytes, width, height}. Masks are one byte a pixel, 1 = fill.

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const clampI = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The same numbers every time, so a saved edit reopens looking the same. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grows (or with `on` = 0, shrinks) a mask by r pixels, as a square. */
export function grow(m, W, H, r, on = 1) {
  if (r < 1) return m;
  const pass = (src, n, count, step, stride) => {
    const o = new Uint8Array(src);
    for (let j = 0; j < count; j++) {
      let last = -1e9;
      for (let i = 0; i < n; i++) {
        const p = j * stride + i * step;
        if (src[p] === on) last = i;
        if (i - last <= r) o[p] = on;
      }
      last = 1e9;
      for (let i = n - 1; i >= 0; i--) {
        const p = j * stride + i * step;
        if (src[p] === on) last = i;
        if (last - i <= r) o[p] = on;
      }
    }
    return o;
  };
  return pass(pass(m, W, H, 1, W), H, W, W, 1);
}

/** Smoothly fills masked pixels of a float image from their surroundings (3 channels). */
function smoothFill(px, m, W, H, rounds = 60) {
  // Coarse to fine: a quarter of the size first, so wide gaps fill quickly.
  if (Math.min(W, H) > 12) {
    const w = (W + 1) >> 1, h = (H + 1) >> 1;
    const p2 = new Float32Array(w * h * 3), m2 = new Uint8Array(w * h);
    let left = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let n = 0, r = 0, g = 0, b = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const X = x * 2 + dx, Y = y * 2 + dy;
            if (X >= W || Y >= H || m[Y * W + X]) continue;
            const i = (Y * W + X) * 3;
            r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
          }
        }
        const j = y * w + x;
        if (n) { p2[j * 3] = r / n; p2[j * 3 + 1] = g / n; p2[j * 3 + 2] = b / n; }
        else { m2[j] = 1; left = true; }
      }
    }
    if (left) smoothFill(p2, m2, w, h, rounds);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!m[i]) continue;
      const j = ((y >> 1) * w + (x >> 1)) * 3;
      px[i * 3] = p2[j]; px[i * 3 + 1] = p2[j + 1]; px[i * 3 + 2] = p2[j + 2];
    }
  }
  const at = [];
  for (let i = 0; i < W * H; i++) if (m[i]) at.push(i);
  for (let k = 0; k < Math.min(rounds, 20); k++) {
    for (const i of at) {
      const x = i % W, y = (i / W) | 0;
      for (let c = 0; c < 3; c++) {
        let s = 0, n = 0;
        if (x > 0) { s += px[(i - 1) * 3 + c]; n++; }
        if (x < W - 1) { s += px[(i + 1) * 3 + c]; n++; }
        if (y > 0) { s += px[(i - W) * 3 + c]; n++; }
        if (y < H - 1) { s += px[(i + W) * 3 + c]; n++; }
        px[i * 3 + c] = s / n;
      }
    }
  }
}

function region(img, x0, y0, w, h) {
  const px = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + y0) * img.width + x + x0) * 4, j = (y * w + x) * 3;
    px[j] = img.data[i]; px[j + 1] = img.data[i + 1]; px[j + 2] = img.data[i + 2];
  }
  return px;
}

/**
 * Tells the mark from the photo inside `area` (a mask of the marked box). Compares each pixel
 * with what the edge of the box suggests should be there. Answers a mask of just the mark, or
 * null when it doesn't stand out clearly and the whole box should be filled.
 */
export function strokesIn(img, area) {
  const W = img.width, H = img.height;
  const b = bounds(area, W, H);
  if (!b) return null;
  const pad = Math.max(8, Math.round(Math.min(b.w, b.h) * 0.5));
  const x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad);
  const w = Math.min(W, b.x + b.w + pad) - x0, h = Math.min(H, b.y + b.h + pad) - y0;
  // Work small: a mark's strokes are still several pixels wide at this size.
  const k = Math.max(1, Math.ceil(Math.max(w, h) / 700));
  const sw = Math.ceil(w / k), sh = Math.ceil(h / k);
  const px = new Float32Array(sw * sh * 3), m = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let r = 0, g = 0, bl = 0, n = 0, inside = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
      const X = x * k + dx, Y = y * k + dy;
      if (X >= w || Y >= h) continue;
      const p = (Y + y0) * W + X + x0;
      r += img.data[p * 4]; g += img.data[p * 4 + 1]; bl += img.data[p * 4 + 2]; n++;
      inside |= area[p];
    }
    const j = y * sw + x;
    px[j * 3] = r / n; px[j * 3 + 1] = g / n; px[j * 3 + 2] = bl / n; m[j] = inside;
  }
  const bg = new Float32Array(px);
  smoothFill(bg, m, sw, sh);
  // How much the photo itself varies around the box: the mark has to stand out more than that.
  const around = [];
  const ring = new Uint8Array(sw * sh);
  for (let i = 0; i < ring.length; i++) ring[i] = m[i] ? 0 : 1;
  const flat = new Float32Array(px);
  const holes = new Uint8Array(sw * sh);
  const cell = Math.max(6, Math.round(Math.min(sw, sh) * 0.12));
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    // Leave a grid of known lines, fill between them, and see how far off that is.
    if (ring[y * sw + x] && x % cell && y % cell) holes[y * sw + x] = 1;
  }
  smoothFill(flat, holes, sw, sh);
  const diff = (a, c, i) => Math.max(Math.abs(a[i * 3] - c[i * 3]), Math.abs(a[i * 3 + 1] - c[i * 3 + 1]), Math.abs(a[i * 3 + 2] - c[i * 3 + 2]));
  for (let i = 0; i < holes.length; i++) if (holes[i]) around.push(diff(px, flat, i));
  around.sort((p, q) => p - q);
  const noise = around.length ? around[Math.floor(around.length * 0.95)] : 0;
  let s = null;
  if (noise <= 45) {
    const hi = Math.max(14, noise * 1.6), lo = Math.max(7, noise * 0.9);
    s = connected(m, sw, sh, (i) => diff(px, bg, i), hi, lo);
  }
  const thin = !s;
  s = s || thinStrokes(px, m, sw, sh, Math.min(b.w, b.h) / k);
  if (!s) return null;
  const fat = grow(s, sw, sh, Math.max(1, Math.round(Math.max(3, Math.min(b.w, b.h) * (thin ? 0.075 : 0.045)) / k)));
  const out = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y + y0) * W + x + x0;
    if (area[p] && fat[((y / k) | 0) * sw + ((x / k) | 0)]) out[p] = 1;
  }
  return out;
}

/** Pixels in `m` over `hi`, and ones over `lo` that touch them. Null when that's hardly any or most. */
function connected(m, W, H, value, hi, lo, most = 0.5) {
  const s = new Uint8Array(W * H), stack = [];
  let total = 0, found = 0;
  for (let i = 0; i < s.length; i++) {
    if (!m[i]) continue;
    total++;
    if (value(i) > hi) { s[i] = 1; stack.push(i); }
  }
  while (stack.length) {
    const i = stack.pop(), x = i % W, y = (i / W) | 0;
    found++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const q = Y * W + X;
      if (m[q] && !s[q] && value(q) > lo) { s[q] = 1; stack.push(q); }
    }
  }
  return found < total * 0.01 || found > total * most ? null : s;
}

/** For lettering on a busy photo: strokes lighter (or darker) than what's right beside them. */
function thinStrokes(px, m, W, H, tall) {
  const L = new Float32Array(W * H);
  for (let i = 0; i < L.length; i++) L[i] = lum(px, i * 3);
  const r = Math.max(2, Math.round(tall * 0.12));
  let best = null, top = 0;
  for (const sign of [1, -1]) {
    const v = sign > 0 ? L : L.map((q) => 255 - q);
    const open = slide(slide(v, W, H, r, Math.min), W, H, r, Math.max);
    const inside = [], out = [];
    for (let i = 0; i < v.length; i++) (m[i] ? inside : out).push(v[i] - open[i]);
    inside.sort((p, q) => p - q);
    out.sort((p, q) => p - q);
    const strong = inside[(inside.length * 0.85) | 0], usual = out[(out.length * 0.85) | 0] || 0;
    // The strokes have to clearly outdo the photo's own detail.
    if (strong < 20 || strong < usual * 1.7 || strong - usual < top) continue;
    const s = connected(m, W, H, (i) => v[i] - open[i], strong * 0.45, strong * 0.22, 0.65);
    if (s) { best = s; top = strong - usual; }
  }
  return best;
}

function bounds(m, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!m[y * W + x]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Fills the masked pixels, changing `img` in place. */
export function heal(img, mask) {
  const W = img.width, H = img.height;
  const b = bounds(mask, W, H);
  if (!b) return img;
  // Enough of the photo around the gap to borrow from.
  const pad = clampI(Math.round(Math.max(b.w, b.h) * 0.6), 48, 900);
  const x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad);
  const w = Math.min(W, b.x + b.w + pad) - x0, h = Math.min(H, b.y + b.h + pad) - y0;
  let px = region(img, x0, y0, w, h);
  const m = new Uint8Array(w * h);
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[(y + y0) * W + x + x0]) { m[y * w + x] = 1; n++; }
  // Very large gaps are worked out at a smaller size and scaled back up.
  const k = Math.max(1, Math.ceil(Math.sqrt(Math.max(n / 350000, (w * h) / 6e6))));
  if (k > 1) {
    const sw = Math.ceil(w / k), sh = Math.ceil(h / k);
    const [sp, sm] = shrink(px, m, w, h, k, sw, sh);
    const done = fill(sp, sm, sw, sh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      const fx = clampI((x + 0.5) / k - 0.5, 0, sw - 1), fy = clampI((y + 0.5) / k - 0.5, 0, sh - 1);
      const xa = fx | 0, ya = fy | 0, xb = Math.min(sw - 1, xa + 1), yb = Math.min(sh - 1, ya + 1), u = fx - xa, v = fy - ya;
      for (let c = 0; c < 3; c++) {
        px[i * 3 + c] = (done[(ya * sw + xa) * 3 + c] * (1 - u) + done[(ya * sw + xb) * 3 + c] * u) * (1 - v) + (done[(yb * sw + xa) * 3 + c] * (1 - u) + done[(yb * sw + xb) * 3 + c] * u) * v;
      }
    }
  } else px = fill(px, m, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!m[i]) continue;
    const o = ((y + y0) * W + x + x0) * 4;
    img.data[o] = Math.round(clampI(px[i * 3], 0, 255));
    img.data[o + 1] = Math.round(clampI(px[i * 3 + 1], 0, 255));
    img.data[o + 2] = Math.round(clampI(px[i * 3 + 2], 0, 255));
  }
  return img;
}

/** k× smaller. A small pixel is known only when nothing under it is masked. */
function shrink(px, m, w, h, k, sw, sh) {
  const sp = new Float32Array(sw * sh * 3), sm = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let n = 0, hole = 0, r = 0, g = 0, b = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
      const X = x * k + dx, Y = y * k + dy;
      if (X >= w || Y >= h) continue;
      const i = Y * w + X;
      if (m[i]) { hole = 1; continue; }
      r += px[i * 3]; g += px[i * 3 + 1]; b += px[i * 3 + 2]; n++;
    }
    const j = y * sw + x;
    sm[j] = hole;
    if (n) { sp[j * 3] = r / n; sp[j * 3 + 1] = g / n; sp[j * 3 + 2] = b / n; }
  }
  return [sp, sm];
}

const R = 3; // patches are 7×7

/**
 * Fills by finding, for each patch over the gap, the most similar patch of the photo around it
 * (PatchMatch), and blending what those say. Small first, then finer.
 */
function fill(px, m, w, h) {
  const levels = [{ px, m, w, h }];
  for (;;) {
    const l = levels[levels.length - 1];
    if (Math.min(l.w, l.h) < 40 || widest(l.m, l.w, l.h) < 5 || levels.length > 8) break;
    const sw = (l.w + 1) >> 1, sh = (l.h + 1) >> 1;
    const [sp, sm] = shrink(l.px, l.m, l.w, l.h, 2, sw, sh);
    levels.push({ px: sp, m: sm, w: sw, h: sh });
  }
  const rnd = random(w * 7919 + h);
  let nnf = null, prev = null;
  for (let L = levels.length - 1; L >= 0; L--) {
    const l = levels[L];
    // Where a whole patch of known pixels fits: only those can be copied.
    const src = grow(l.m, l.w, l.h, R);
    for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (x < R || y < R || x >= l.w - R || y >= l.h - R) src[y * l.w + x] = 1;
    const good = [];
    for (let i = 0; i < src.length; i++) if (!src[i]) good.push(i);
    if (good.length < 60) {
      // No room for patches at this size: a smooth fill to start from.
      smoothFill(l.px, l.m, l.w, l.h);
      prev = l;
      nnf = null;
      continue;
    }
    const near = grow(l.m, l.w, l.h, R); // every patch that touches the gap
    const at = [];
    for (let i = 0; i < near.length; i++) if (near[i]) at.push(i);
    const f = new Int32Array(l.w * l.h).fill(-1);
    if (nnf && prev) {
      for (const i of at) {
        const x = i % l.w, y = (i / l.w) | 0;
        const q = nnf[Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1)];
        if (q >= 0) {
          const X = clampI((q % prev.w) * 2 + (x & 1), 0, l.w - 1), Y = clampI(((q / prev.w) | 0) * 2 + (y & 1), 0, l.h - 1);
          if (!src[Y * l.w + X]) f[i] = Y * l.w + X;
        }
        if (f[i] < 0) f[i] = good[(rnd() * good.length) | 0];
      }
      vote(l, f, at, null);
    } else {
      if (prev) {
        for (let i = 0; i < l.m.length; i++) if (l.m[i]) {
          const j = (((i / l.w) | 0) >> 1) * prev.w + ((i % l.w) >> 1);
          for (let c = 0; c < 3; c++) l.px[i * 3 + c] = prev.px[j * 3 + c];
        }
      } else smoothFill(l.px, l.m, l.w, l.h);
      for (const i of at) f[i] = good[(rnd() * good.length) | 0];
    }
    const big = at.length;
    const rounds = big > 250000 ? 1 : big > 60000 ? 2 : big > 15000 ? 4 : 8;
    const d = new Float32Array(l.w * l.h);
    for (let k = 0; k < rounds; k++) {
      search(l, f, d, at, src, rnd, big > 60000 ? 1 : 2);
      vote(l, f, at, d);
    }
    nnf = f;
    prev = l;
  }
  const l = levels[0];
  if (nnf) evenOut(l, nnf);
  return l.px;
}

/**
 * Matches the fill's brightness and color to the photo along the edge of the gap, fading the
 * correction towards the middle, so the edge doesn't show.
 */
function evenOut(l, f) {
  const { px, m, w, h } = l;
  const off = new Float32Array(w * h * 3), open = new Uint8Array(w * h);
  const edge = grow(m, w, h, 2);
  for (let i = 0; i < m.length; i++) {
    if (m[i]) { open[i] = 1; continue; }
    if (!edge[i] || f[i] < 0) continue;
    // The average of a small patch, so texture doesn't count as a difference.
    const x = i % w, y = (i / w) | 0;
    let n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h || m[Y * w + X]) continue;
      const a = (Y * w + X) * 3, b = (f[i] + dy * w + dx) * 3;
      for (let c = 0; c < 3; c++) off[i * 3 + c] += px[a + c] - px[b + c];
      n++;
    }
    for (let c = 0; c < 3; c++) off[i * 3 + c] = clampI(off[i * 3 + c] / n, -30, 30);
  }
  smoothFill(off, open, w, h);
  for (let i = 0; i < m.length; i++) if (m[i]) for (let c = 0; c < 3; c++) px[i * 3 + c] += off[i * 3 + c];
}

/** Roughly how far the middle of the gap is from known pixels. */
function widest(m, w, h) {
  let r = 0, cur = m;
  while (r < 5) {
    if (!cur.includes(1)) return r;
    cur = grow(cur, w, h, 1, 0);
    r++;
  }
  return r;
}

function dist(px, w, h, a, b, best) {
  const ax = a % w, ay = (a / w) | 0;
  let s = 0;
  for (let dy = -R; dy <= R; dy++) {
    const y = ay + dy;
    if (y < 0 || y >= h) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = ax + dx;
      if (x < 0 || x >= w) continue;
      const i = (y * w + x) * 3, j = (b + dy * w + dx) * 3;
      const p = px[i] - px[j], q = px[i + 1] - px[j + 1], r = px[i + 2] - px[j + 2];
      s += p * p + q * q + r * r;
    }
    if (s >= best) return s;
  }
  return s;
}

function search(l, f, d, at, src, rnd, passes) {
  const { px, w, h } = l;
  for (const i of at) d[i] = dist(px, w, h, i, f[i], Infinity);
  for (let p = 0; p < passes; p++) {
    const back = p & 1, step = back ? 1 : -1;
    for (let n = 0; n < at.length; n++) {
      const i = at[back ? at.length - 1 - n : n];
      let bi = f[i], bd = d[i];
      const x = i % w, y = (i / w) | 0;
      const go = (X, Y) => {
        if (X < R || Y < R || X >= w - R || Y >= h - R) return;
        const q = Y * w + X;
        if (src[q] || q === bi) return;
        const e = dist(px, w, h, i, q, bd);
        if (e < bd) { bd = e; bi = q; }
      };
      // What worked for the neighbours, shifted by one.
      if (x + step >= 0 && x + step < w && f[i + step] >= 0) go((f[i + step] % w) - step, (f[i + step] / w) | 0);
      if (y + step >= 0 && y + step < h && f[i + step * w] >= 0) go(f[i + step * w] % w, ((f[i + step * w] / w) | 0) - step);
      // And a few random spots, closer and closer to the best one.
      for (let r = Math.max(w, h); r >= 1; r >>= 1) {
        go(((bi % w) + (rnd() * 2 - 1) * r) | 0, (((bi / w) | 0) + (rnd() * 2 - 1) * r) | 0);
      }
      f[i] = bi;
      d[i] = bd;
    }
  }
}

function vote(l, f, at, d) {
  const { px, m, w, h } = l;
  let sigma = 1;
  if (d) {
    const s = at.filter((_, i) => i % 7 === 0).map((i) => d[i]).sort((a, b) => a - b);
    sigma = Math.max(200, s[(s.length * 0.6) | 0] || 1);
  }
  const weight = (i) => (d ? Math.exp(-d[i] / (2 * sigma)) + 1e-6 : 1);
  const out = new Float32Array(at.length * 3);
  at.forEach((i, n) => {
    if (!m[i]) return;
    const x = i % w, y = (i / w) | 0;
    let r = 0, g = 0, b = 0, t = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const q = Y * w + X;
      if (f[q] < 0) continue;
      // Patches centered nearer count more, which keeps detail crisp.
      const k = weight(q) / (1 + dx * dx + dy * dy);
      const j = (f[q] - dy * w - dx) * 3;
      r += px[j] * k; g += px[j + 1] * k; b += px[j + 2] * k; t += k;
    }
    out[n * 3] = r / t; out[n * 3 + 1] = g / t; out[n * 3 + 2] = b / t;
  });
  at.forEach((i, n) => {
    if (m[i]) for (let c = 0; c < 3; c++) px[i * 3 + c] = out[n * 3 + c];
  });
}

/**
 * Looks for a watermark: a row of thin strokes of one even brightness, close to an edge.
 * Answers boxes as fractions of the photo, best first. Signs and labels in the middle of a
 * photo are left alone.
 */
export function findMarks(img) {
  const k = Math.max(1, Math.round(Math.max(img.width, img.height) / 1400));
  const W = Math.floor(img.width / k), H = Math.floor(img.height / k);
  if (W < 60 || H < 60) return [];
  const L = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += lum(img.data, ((y * k + dy) * img.width + x * k + dx) * 4);
    L[y * W + x] = s / (k * k);
  }
  const r = Math.max(4, Math.round(Math.min(W, H) / 110)); // half the widest stroke
  const found = [];
  for (const sign of [1, -1]) {
    const v = sign > 0 ? L : L.map((q) => 255 - q);
    const open = slide(slide(v, W, H, r, Math.min), W, H, r, Math.max);
    // Faint marks need a low bar; ones on a busy photo only come apart from it at a high one.
    for (const bar of [16, 32, 56]) {
      const m = new Uint8Array(W * H);
      for (let i = 0; i < m.length; i++) if (v[i] - open[i] > bar) m[i] = 1;
      for (const row of rows(parts(m, v, W, H), Math.min(W, H))) {
        const s = score(row, m, W, H);
        if (s > 0) found.push({ ...row.box, s });
      }
    }
  }
  found.sort((a, b) => b.s - a.s);
  const out = [];
  for (const f of found) {
    // Sure ones first. A weaker one only counts as the rest of the same line.
    const line = out.find((q) => Math.abs(q.y + q.h / 2 - f.y - f.h / 2) < f.h * 0.6 && Math.max(q.x - f.x - f.w, f.x - q.x - q.w) < f.h * 3);
    if (f.s < 3 && !(line && f.s > 1.5)) continue;
    const p = Math.max(3, f.h * 0.35);
    const b = { x: Math.max(0, f.x - p), y: Math.max(0, f.y - p) };
    b.w = Math.min(W, f.x + f.w + p) - b.x;
    b.h = Math.min(H, f.y + f.h + p) - b.y;
    // Lines of one mark (a name over a web address) become one box.
    const o = (f.s < 3 && line) || out.find((q) => b.x < q.x + q.w + p && q.x < b.x + b.w + p && b.y < q.y + q.h + p && q.y < b.y + b.h + p);
    if (o) {
      const x1 = Math.max(o.x + o.w, b.x + b.w), y1 = Math.max(o.y + o.h, b.y + b.h);
      o.x = Math.min(o.x, b.x); o.y = Math.min(o.y, b.y); o.w = x1 - o.x; o.h = y1 - o.y;
    } else if (out.length < 3) out.push(b);
  }
  return out.map((b) => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H }));
}

/** Smallest (or largest) value within r pixels, both ways. */
function slide(v, W, H, r, pick) {
  const pass = (a, n, count, step, stride) => {
    const o = new Float32Array(a.length);
    const size = 2 * r + 1, pre = new Float32Array(n), suf = new Float32Array(n);
    for (let j = 0; j < count; j++) {
      const b = j * stride;
      for (let i = 0; i < n; i++) pre[i] = i % size ? pick(pre[i - 1], a[b + i * step]) : a[b + i * step];
      for (let i = n - 1; i >= 0; i--) suf[i] = i === n - 1 || (i + 1) % size === 0 ? a[b + i * step] : pick(suf[i + 1], a[b + i * step]);
      for (let i = 0; i < n; i++) o[b + i * step] = pick(suf[Math.max(0, i - r)], pre[Math.min(n - 1, i + r)]);
    }
    return o;
  };
  return pass(pass(v, W, H, 1, W), H, W, W, 1);
}

/** Connected pieces of a mask, with their box, size and brightness. */
function parts(m, v, W, H) {
  const seen = new Uint8Array(m.length), out = [], st = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0, s = 0, s2 = 0;
    st.push(i);
    seen[i] = 1;
    while (st.length) {
      const p = st.pop(), x = p % W, y = (p / W) | 0;
      n++; s += v[p]; s2 += v[p] * v[p];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const q = Y * W + X;
        if (m[q] && !seen[q]) { seen[q] = 1; st.push(q); }
      }
    }
    const mean = s / n;
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n, mean, dev: Math.sqrt(Math.max(0, s2 / n - mean * mean)) });
  }
  return out;
}

/** Groups letter-sized pieces that sit side by side on one line. */
function rows(ps, short) {
  const c = ps.filter((p) => p.h >= Math.max(6, short * 0.008) && p.h <= short * 0.12 && p.w <= p.h * 9 && p.n >= 10 && p.n / (p.w * p.h) < 0.85).sort((a, b) => a.x - b.x);
  const out = [];
  for (const p of c) {
    const row = out.find((r) => {
      const l = r.items[r.items.length - 1], h = Math.max(l.h, p.h);
      return p.x - r.right < h * 1.3 && Math.abs(p.y + p.h - l.y - l.h) < h * 0.45 && Math.max(p.h, r.tall) < 2.6 * Math.min(p.h, l.h) && Math.abs(p.mean - l.mean) < 40;
    });
    if (row) {
      row.items.push(p);
      row.right = Math.max(row.right, p.x + p.w);
      row.tall = Math.max(row.tall, p.h);
    } else out.push({ items: [p], right: p.x + p.w, tall: p.h });
  }
  for (const r of out) {
    const x = Math.min(...r.items.map((p) => p.x)), y = Math.min(...r.items.map((p) => p.y));
    r.box = { x, y, w: Math.max(...r.items.map((p) => p.x + p.w)) - x, h: Math.max(...r.items.map((p) => p.y + p.h)) - y };
  }
  return out;
}

function score(row, m, W, H) {
  const { box: b, items } = row;
  if (items.length < 4 || b.w < b.h * 2 || b.w > W * 0.75) return 0;
  const edge = Math.min(b.y + b.h / 2, H - b.y - b.h / 2) / H;
  if (edge > 0.16) return 0;
  // Ink of a watermark is even; leaves, water and stones aren't.
  const mean = items.reduce((a, p) => a + p.mean, 0) / items.length;
  const spread = Math.sqrt(items.reduce((a, p) => a + (p.mean - mean) ** 2, 0) / items.length);
  if (spread > 22) return 0;
  // Letters share a height.
  const hs = items.map((p) => p.h).sort((x, y) => x - y), mid = hs[hs.length >> 1];
  const even = hs.filter((x) => Math.abs(x - mid) <= mid * 0.4).length / hs.length;
  if (even < 0.6) return 0;
  // The same kind of strokes all around it means it's texture, not a mark.
  let inside = 0, near = 0, area = 0;
  const p = Math.round(b.h * 1.2);
  for (let y = Math.max(0, b.y - p); y < Math.min(H, b.y + b.h + p); y++) for (let x = Math.max(0, b.x - p); x < Math.min(W, b.x + b.w + p); x++) {
    const on = m[y * W + x];
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) inside += on;
    else { near += on; area++; }
  }
  const dens = inside / (b.w * b.h), out = near / Math.max(1, area);
  if (dens < 0.08 || dens > 0.65 || out > dens * 0.45) return 0;
  if (b.h < Math.min(W, H) * 0.012 || b.w < Math.min(W, H) * 0.09) return 0;
  return Math.min(items.length, 14) * even * (1 - out / dens) * (1.2 - edge * 3) * (1 - spread / 40);
}
