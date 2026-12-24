// The photo editor's renderer. Everything is described by a recipe (plain JSON) and drawn
// from the untouched original, so any edit can be changed or undone later.
//
// Pipeline: remove marked parts (remove.js) → background → orient (rotate, flip, straighten) → crop → tone and color → effects → the new
// canvas shape with its background → layers (drawing, text, stickers, shapes, photos) → resize. The same code draws the small preview and the
// full-size file that gets saved.

import { applySelection, blurred, brush, bucket, effects } from './extra.js';
import { drawObject, FONTS, OBJECT_TYPES } from './objects.js';
import { canvasSize, compose, placePhoto } from './format.js';

export { FONTS };

export const ADJ = [
  // key, label, min, max
  ['exposure', 'Exposure', -100, 100],
  ['contrast', 'Contrast', -100, 100],
  ['highlights', 'Highlights', -100, 100],
  ['shadows', 'Shadows', -100, 100],
  ['whites', 'Whites', -100, 100],
  ['blacks', 'Blacks', -100, 100],
  ['saturation', 'Saturation', -100, 100],
  ['vibrance', 'Vibrance', -100, 100],
  ['warmth', 'Warmth', -100, 100],
  ['tint', 'Tint', -100, 100],
  ['fade', 'Fade', 0, 100],
  ['clarity', 'Clarity', -100, 100],
  ['sharpness', 'Sharpness', 0, 100],
  ['vignette', 'Vignette', -100, 100],
  ['grain', 'Grain', 0, 100],
];

export const FILTERS = [
  ['none', 'Original', {}],
  ['vivid', 'Vivid', { contrast: 18, saturation: 25, vibrance: 20 }],
  ['punch', 'Punch', { contrast: 35, blacks: -15, saturation: 15, sharpness: 25 }],
  ['warm', 'Warm', { warmth: 35, vibrance: 10 }],
  ['cool', 'Cool', { warmth: -35, tint: -5 }],
  ['soft', 'Soft', { contrast: -20, highlights: -20, fade: 15 }],
  ['film', 'Film', { fade: 25, warmth: 12, contrast: -8, grain: 30, saturation: -12 }],
  ['matte', 'Matte', { fade: 40, contrast: -15, shadows: 15 }],
  ['mono', 'Mono', { saturation: -100, contrast: 10 }],
  ['noir', 'Noir', { saturation: -100, contrast: 45, blacks: -25, vignette: 35 }],
  ['sepia', 'Sepia', { saturation: -100, warmth: 60, tint: 8, fade: 10 }],
  ['dramatic', 'Dramatic', { contrast: 40, highlights: -40, shadows: 30, vibrance: 15, vignette: 30 }],
  ['clear', 'Clear', { contrast: 10, vibrance: 20, clarity: 18, highlights: -10 }],
  ['golden', 'Golden', { warmth: 25, exposure: 6, saturation: 8, tone: { hi: '#ffc45c', hiK: 30, sh: '#6b3a1a', shK: 15 } }],
  ['teal', 'Teal & orange', { contrast: 15, saturation: 6, tone: { sh: '#0b7f8c', shK: 40, hi: '#ff9a3c', hiK: 32 } }],
  ['pastel', 'Pastel', { fade: 25, saturation: -25, exposure: 10, contrast: -15, tone: { hi: '#ffd2e6', hiK: 25 } }],
  ['moody', 'Moody', { exposure: -10, contrast: 20, saturation: -30, tone: { sh: '#18324a', shK: 35 }, vignette: 25 }],
  ['retro', 'Retro', { fade: 30, warmth: 20, tint: 10, saturation: -20, grain: 20, tone: { sh: '#40307a', shK: 25 } }],
  ['lush', 'Lush', { vibrance: 40, saturation: 10, contrast: 10, tint: -8 }],
  ['chrome', 'Chrome', { contrast: 25, saturation: -10, clarity: 25, highlights: -15, tone: { sh: '#20364a', shK: 15 } }],
  ['dusk', 'Dusk', { warmth: -10, tint: 12, tone: { hi: '#ff7eb3', hiK: 28, sh: '#2b1b6e', shK: 30 } }],
  ['silver', 'Silver', { saturation: -100, fade: 20, contrast: -5, highlights: -15 }],
];

export function blankRecipe() {
  return {
    v: 1,
    adj: Object.fromEntries(ADJ.map(([k]) => [k, 0])),
    filter: 'none',
    strength: 100,
    rotate: 0, // quarter turns clockwise
    flipH: false,
    flipV: false,
    straighten: 0, // degrees, -45..45
    tone: null, // split toning: {sh: color, shK 0..100, hi: color, hiK 0..100}
    crop: null, // {x,y,w,h} as fractions of the oriented image
    size: null, // {w,h} output pixels, or null for natural size
    remove: [], // watermarks and other marked parts filled in from around them, see remove.js
    bg: null, // background: {mode: 'remove'|'color'|'blur', color, blur}; needs the subject mask
    canvas: null, // a new shape with a background around the photo, see format.js
    layers: [],
    fx: {}, // effects: blur, glow, tilt, motion, pixelate, leak, duotone (0..100), duoA, duoB
  };
}

/** The adjustments after the filter is mixed in. */
export function effective(r) {
  const f = FILTERS.find((x) => x[0] === r.filter)?.[2] || {};
  const k = (r.strength ?? 100) / 100;
  const out = {};
  for (const [key, min, max] of ADJ.map((a) => [a[0], a[2], a[3]])) {
    out[key] = Math.max(min, Math.min(max, (r.adj[key] || 0) + (f[key] || 0) * k));
  }
  // Split toning: your own colors win over the filter's.
  const t = r.tone && (r.tone.shK || r.tone.hiK) ? r.tone : f.tone ? { ...f.tone, shK: (f.tone.shK || 0) * k, hiK: (f.tone.hiK || 0) * k } : null;
  if (t && (t.shK || t.hiK)) out.tone = t;
  return out;
}

export function isBlank(r) {
  const a = effective(r);
  return (
    Object.values(a).every((v) => !v) && !r.rotate && !r.flipH && !r.flipV && !r.straighten && !r.crop && !r.size && !r.bg && !r.remove?.length && !r.canvas && !(r.tone && (r.tone.shK || r.tone.hiK)) && !r.layers.length && !Object.entries(r.fx || {}).some(([k, v]) => typeof v === 'number' && v)
  );
}

/**
 * Replaces the background of `src` using a subject mask (white = keep), before anything
 * else in the recipe. `mask` may be smaller than `src`; it's stretched to fit.
 */
export function withBackground(src, mask, bg) {
  const W = src.width, H = src.height;
  const m = canvas(W, H);
  const mx = m.getContext('2d', { willReadFrequently: true });
  mx.imageSmoothingQuality = 'high';
  mx.drawImage(mask, 0, 0, W, H);
  const d = mx.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i];
  mx.putImageData(d, 0, 0);
  const s = canvas(W, H);
  const sx = s.getContext('2d');
  sx.drawImage(src, 0, 0);
  sx.globalCompositeOperation = 'destination-in';
  sx.drawImage(m, 0, 0);
  if (bg.mode === 'remove') return s;
  const o = canvas(W, H);
  const ox = o.getContext('2d');
  if (bg.mode === 'color') {
    ox.fillStyle = bg.color || '#ffffff';
    ox.fillRect(0, 0, W, H);
  } else {
    const px = Math.max(1, ((bg.blur ?? 50) / 100) * Math.min(W, H) * 0.03);
    if ('filter' in ox) {
      // Draw a little larger so the blurred edges don't fade to transparent.
      ox.filter = `blur(${px}px)`;
      ox.drawImage(src, -px * 2, -px * 2, W + px * 4, H + px * 4);
      ox.filter = 'none';
    } else {
      const k = Math.max(1, Math.round(px));
      const t = canvas(Math.max(1, Math.round(W / k)), Math.max(1, Math.round(H / k)));
      const tx = t.getContext('2d');
      tx.imageSmoothingQuality = 'high';
      tx.drawImage(src, 0, 0, t.width, t.height);
      ox.imageSmoothingQuality = 'high';
      ox.drawImage(t, 0, 0, W, H);
    }
  }
  ox.drawImage(s, 0, 0);
  return o;
}

/** Size of the image after rotation (before crop). */
export function orientedSize(w, h, r) {
  return r.rotate % 2 ? [h, w] : [w, h];
}

/** Scale that hides the empty corners a straighten would leave. */
export function straightenScale(w, h, deg) {
  const a = Math.abs((deg * Math.PI) / 180);
  if (!a) return 1;
  return Math.max((w * Math.cos(a) + h * Math.sin(a)) / w, (w * Math.sin(a) + h * Math.cos(a)) / h);
}

/**
 * Draws the oriented, straightened (uncropped) image at `scale` of its pixel size.
 */
export function orient(src, r, scale = 1) {
  const sw = src.width, sh = src.height;
  const [ow, oh] = orientedSize(sw, sh, r);
  const W = Math.max(1, Math.round(ow * scale)), H = Math.max(1, Math.round(oh * scale));
  const c = canvas(W, H);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.translate(W / 2, H / 2);
  const s = straightenScale(W, H, r.straighten || 0);
  x.rotate(((r.straighten || 0) * Math.PI) / 180);
  x.scale(s, s);
  x.rotate((r.rotate * Math.PI) / 2);
  x.scale(r.flipH ? -1 : 1, r.flipV ? -1 : 1);
  const dw = sw * scale, dh = sh * scale;
  x.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  return c;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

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

/** Tone and color, in place. */
export function adjust(c, a) {
  const keys = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'saturation', 'vibrance', 'warmth', 'tint', 'fade'];
  const x = c.getContext('2d', { willReadFrequently: true });
  if (a.clarity) clarity(c, a.clarity / 100);
  const tone = a.tone ? [toneOffset(a.tone.sh), (a.tone.shK || 0) / 100, toneOffset(a.tone.hi), (a.tone.hiK || 0) / 100] : null;
  if (keys.some((k) => a[k]) || tone) {
    const img = x.getImageData(0, 0, c.width, c.height);
    const d = img.data;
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
    x.putImageData(img, 0, 0);
  }
  if (a.sharpness) sharpen(c, a.sharpness / 100);
  if (a.vignette) {
    const w = c.width, h = c.height;
    const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2);
    const k = Math.abs(a.vignette) / 100 * 0.75;
    const col = a.vignette > 0 ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${col},0)`);
    g.addColorStop(1, `rgba(${col},${k})`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  if (a.grain) grain(c, a.grain / 100);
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

/** Local contrast: brings out (or softens) texture and detail without touching the overall tone. */
function clarity(c, k) {
  const x = c.getContext('2d', { willReadFrequently: true });
  const W = c.width, H = c.height;
  // A wide blur, made at a quarter size.
  const q = canvas(Math.max(1, Math.round(W / 4)), Math.max(1, Math.round(H / 4)));
  const qx = q.getContext('2d');
  qx.imageSmoothingQuality = 'high';
  qx.drawImage(c, 0, 0, q.width, q.height);
  const b = blurred(q, Math.max(1, Math.min(q.width, q.height) * 0.02));
  const big = canvas(W, H);
  const bx = big.getContext('2d', { willReadFrequently: true });
  bx.imageSmoothingQuality = 'high';
  bx.drawImage(b, 0, 0, W, H);
  const img = x.getImageData(0, 0, W, H), d = img.data;
  const bl = bx.getImageData(0, 0, W, H).data;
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
  x.putImageData(img, 0, 0);
}

function sharpen(c, k) {
  const x = c.getContext('2d', { willReadFrequently: true });
  const w = c.width, h = c.height;
  const img = x.getImageData(0, 0, w, h);
  const s = img.data, o = new Uint8ClampedArray(s);
  const amt = k * 1.2;
  for (let y = 1; y < h - 1; y++) {
    for (let xx = 1; xx < w - 1; xx++) {
      const i = (y * w + xx) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const p = i + ch;
        const blur = (s[p - 4] + s[p + 4] + s[p - w * 4] + s[p + w * 4]) / 4;
        o[p] = s[p] + (s[p] - blur) * amt;
      }
    }
  }
  img.data.set(o);
  x.putImageData(img, 0, 0);
}

function grain(c, k) {
  const x = c.getContext('2d', { willReadFrequently: true });
  const img = x.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let seed = 1234567;
  const amp = k * 40;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = ((seed / 0x7fffffff) - 0.5) * amp;
    d[i] = clamp(d[i] + n);
    d[i + 1] = clamp(d[i + 1] + n);
    d[i + 2] = clamp(d[i + 2] + n);
  }
  x.putImageData(img, 0, 0);
}

/** Crops an oriented canvas to the recipe's crop (fractions). */
export function cropTo(c, crop) {
  if (!crop) return c;
  const sx = Math.round(crop.x * c.width), sy = Math.round(crop.y * c.height);
  const w = Math.max(1, Math.round(crop.w * c.width)), h = Math.max(1, Math.round(crop.h * c.height));
  const o = canvas(w, h);
  o.getContext('2d').drawImage(c, sx, sy, w, h, 0, 0, w, h);
  return o;
}

/**
 * Draws the layers in order, bottom first. `assets` holds loaded pictures (photo layers by
 * id, selection masks by their data URL); `subject` is the subject mask lined up with the
 * canvas, for "Select subject". Returns the boxes of the objects (text, photos, stickers,
 * shapes) in picture pixels, for picking them up: {i, cx, cy, w, h, rot}.
 */
export function drawLayers(c, layers, assets = {}, subject = null) {
  const x = c.getContext('2d');
  const W = c.width, H = c.height;
  const unit = Math.min(W, H) / 1000; // sizes are in thousandths of the short side
  const boxes = [];
  let sheet = null; // consecutive drawing shares a sheet so the eraser only removes drawing
  const flush = () => {
    if (sheet) x.drawImage(sheet, 0, 0);
    sheet = null;
  };
  layers.forEach((l, i) => {
    if (l.hidden) return;
    if (l.t === 'draw') {
      if (!sheet) sheet = canvas(W, H);
      const sx = sheet.getContext('2d');
      sx.save();
      sx.globalAlpha = l.o ?? 1;
      stroke(sx, l, W, H, unit);
      sx.restore();
      return;
    }
    flush();
    x.save();
    x.globalAlpha = l.o ?? 1;
    if (l.t === 'redact') redact(c, x, l, W, H, unit);
    else if (l.t === 'sel') applySelection(c, l, assets, subject);
    else if (l.t === 'fill') bucket(c, l);
    else if (OBJECT_TYPES.has(l.t)) {
      const b = drawObject(x, l, i, W, H, unit, assets);
      if (b) boxes.push(b);
    }
    x.restore();
  });
  flush();
  return boxes;
}

function redact(c, x, l, W, H, unit) {
  const rx = Math.round(l.x * W), ry = Math.round(l.y * H);
  const rw = Math.max(1, Math.round(l.w * W)), rh = Math.max(1, Math.round(l.h * H));
  if (l.mode === 'black') {
    x.fillStyle = '#000';
    x.fillRect(rx, ry, rw, rh);
    return;
  }
  const block = Math.max(4, Math.round((l.mode === 'blur' ? 24 : 14) * unit));
  const sw = Math.max(1, Math.round(rw / block)), sh = Math.max(1, Math.round(rh / block));
  const t = canvas(sw, sh);
  const tx = t.getContext('2d');
  tx.imageSmoothingQuality = 'high';
  tx.drawImage(c, rx, ry, rw, rh, 0, 0, sw, sh);
  x.imageSmoothingEnabled = l.mode === 'blur';
  x.imageSmoothingQuality = 'high';
  x.drawImage(t, 0, 0, sw, sh, rx, ry, rw, rh);
}

function stroke(x, l, W, H, unit) {
  const p = l.points;
  if (!p?.length) return;
  x.save();
  x.lineCap = l.tool === 'highlighter' ? 'square' : 'round';
  x.lineJoin = 'round';
  x.lineWidth = Math.max(1, l.size * unit);
  x.strokeStyle = l.color;
  x.fillStyle = l.color;
  x.globalAlpha = l.tool === 'highlighter' ? 0.35 : l.tool === 'marker' ? 0.8 : 1;
  if (l.tool === 'eraser') {
    x.globalCompositeOperation = 'destination-out';
    x.globalAlpha = 1;
  }
  if (brush(x, l, W, H, unit)) {
    x.restore();
    return;
  }
  if (l.tool === 'arrow' || l.tool === 'line' || l.tool === 'rect' || l.tool === 'ellipse') {
    const [a, b] = [p[0], p[p.length - 1]];
    const ax = a[0] * W, ay = a[1] * H, bx = b[0] * W, by = b[1] * H;
    x.beginPath();
    if (l.tool === 'rect') x.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    else if (l.tool === 'ellipse') x.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, Math.PI * 2);
    else {
      x.moveTo(ax, ay);
      x.lineTo(bx, by);
    }
    if (l.fill && (l.tool === 'rect' || l.tool === 'ellipse')) x.fill();
    else x.stroke();
    if (l.tool === 'arrow') {
      const ang = Math.atan2(by - ay, bx - ax), hl = x.lineWidth * 4;
      x.beginPath();
      x.moveTo(bx, by);
      x.lineTo(bx - hl * Math.cos(ang - 0.45), by - hl * Math.sin(ang - 0.45));
      x.lineTo(bx - hl * Math.cos(ang + 0.45), by - hl * Math.sin(ang + 0.45));
      x.closePath();
      x.fill();
    }
  } else {
    x.beginPath();
    x.moveTo(p[0][0] * W, p[0][1] * H);
    if (p.length === 1) x.lineTo(p[0][0] * W + 0.01, p[0][1] * H);
    for (let i = 1; i < p.length; i++) {
      const [px, py] = p[i - 1], [qx, qy] = p[i];
      x.quadraticCurveTo(px * W, py * H, ((px + qx) / 2) * W, ((py + qy) / 2) * H);
    }
    x.stroke();
  }
  x.restore();
}

/** Final resize. */
export function resizeTo(c, size) {
  if (!size || (size.w === c.width && size.h === c.height)) return c;
  let cur = c;
  // Halve in steps for a clean downscale.
  while (cur.width / 2 >= size.w && cur.height / 2 >= size.h) {
    const n = canvas(Math.round(cur.width / 2), Math.round(cur.height / 2));
    const nx = n.getContext('2d');
    nx.imageSmoothingQuality = 'high';
    nx.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  const o = canvas(size.w, size.h);
  const ox = o.getContext('2d');
  ox.imageSmoothingQuality = 'high';
  ox.drawImage(cur, 0, 0, size.w, size.h);
  return o;
}

/** The base (no layers) at a scale: oriented, cropped, adjusted, on its canvas. */
export function renderBase(src, r, scale, assets = {}) {
  return compose(renderBaseFrom(orient(src, r, scale), r), r.canvas, assets);
}

export function renderBaseFrom(oriented, r) {
  const c = cropTo(oriented, r.crop);
  const a = effective(r);
  // Pixel sizes of sharpen and grain scale with the image; fine for a preview.
  adjust(c, a);
  effects(c, r.fx);
  return c;
}

/** Full-size output as a Blob. */
export async function renderFull(src, r, type = 'image/jpeg', quality = 0.92, opt = {}) {
  let c = renderBase(src, r, 1, opt.assets || {});
  drawLayers(c, r.layers, opt.assets || {}, opt.subject ? subjectFor(opt.subject, r) : null);
  c = resizeTo(c, opt.size || r.size);
  if (opt.watermark) watermark(c, opt.watermark);
  if (type === 'image/jpeg') {
    // JPEG has no transparency: put it on white.
    const o = canvas(c.width, c.height);
    const ox = o.getContext('2d');
    ox.fillStyle = '#fff';
    ox.fillRect(0, 0, o.width, o.height);
    ox.drawImage(c, 0, 0);
    c = o;
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the image'))), type, quality));
}

/** The subject mask lined up with the edited picture (rotated, flipped, straightened, cropped). */
export function subjectFor(mask, r) {
  const m = cropTo(orient(mask, r, 1), r.crop);
  if (!r.canvas) return m;
  // Line the mask up with the photo on its canvas; the background around it isn't the subject.
  const [W, H] = canvasSize(m.width, m.height, r.canvas);
  const o = canvas(W, H);
  placePhoto(o.getContext('2d'), m, W, H, r.canvas, { shadow: false });
  return o;
}

/** A small text mark in a corner. */
export function watermark(c, w) {
  const x = c.getContext('2d');
  const size = Math.max(12, Math.min(c.width, c.height) * 0.035);
  x.save();
  x.font = `600 ${size}px ${FONTS.sans}`;
  x.textBaseline = 'bottom';
  const pad = size * 0.8;
  const tw = x.measureText(w.text).width;
  const right = w.pos !== 'left';
  x.textAlign = right ? 'right' : 'left';
  x.shadowColor = 'rgba(0,0,0,.5)';
  x.shadowBlur = size * 0.2;
  x.fillStyle = 'rgba(255,255,255,.85)';
  x.fillText(w.text, right ? c.width - pad : pad, c.height - pad);
  x.restore();
  return tw;
}
