// Changing the picture's shape (say a 16:9 photo into a 9:16 story) without cutting it:
// the photo sits on a bigger canvas, and the space around it is filled with a blurred copy
// of the photo, a color, a gradient or another picture.
//
// recipe.canvas = null (the photo's own shape), or
//   { ratio: width/height,
//     bg: { mode: 'blur'|'color'|'gradient'|'photo', blur 0..100, dim 0..100, color, c2, src | id },
//     fit: { x, y (center, fractions of the canvas), s (1 = fits inside), rot (degrees),
//            radius 0..100, shadow } }

import { blurred } from './extra.js';
import { canvas } from './render.js';

export const RATIOS = [
  ['Story', 9 / 16], ['Square', 1], ['Portrait', 4 / 5], ['Wide', 16 / 9], ['4:3', 4 / 3], ['3:4', 3 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3], ['Cinema', 21 / 9],
];
export const GRADIENTS = [
  ['#feda75', '#d62976'], ['#4f5bd5', '#962fbf'], ['#ff9a8b', '#ffd1a1'], ['#43cea2', '#185a9d'], ['#0f2027', '#2c5364'],
  ['#f8f9fb', '#d9dde3'], ['#ff512f', '#dd2476'], ['#a1c4fd', '#c2e9fb'],
];

export function newCanvas(ratio, prev) {
  return {
    ratio,
    bg: prev?.bg || { mode: 'blur', blur: 60, dim: 15, color: '#111111', c2: '#2c5364' },
    fit: { x: 0.5, y: 0.5, s: 1, rot: 0, radius: 0, shadow: false, ...(prev?.fit || {}) },
  };
}

const MAX = 8192;

/** Canvas size for a photo of bw × bh: the photo keeps its full resolution when it fits inside. */
export function canvasSize(bw, bh, cv) {
  if (!cv) return [bw, bh];
  let W, H;
  if (bw / bh > cv.ratio) {
    W = bw;
    H = bw / cv.ratio;
  } else {
    H = bh;
    W = bh * cv.ratio;
  }
  const k = Math.min(1, MAX / Math.max(W, H));
  return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))];
}

/** Where the photo goes on the canvas, in canvas pixels: center, size and turn. */
export function photoBox(bw, bh, W, H, cv) {
  const f = cv.fit || {};
  const contain = Math.min(W / bw, H / bh) * (f.s ?? 1);
  return { cx: (f.x ?? 0.5) * W, cy: (f.y ?? 0.5) * H, w: bw * contain, h: bh * contain, rot: f.rot || 0 };
}

/** The `s` that makes the photo cover the whole canvas. */
export function coverScale(bw, bh, cv) {
  const [W, H] = canvasSize(bw, bh, cv);
  return Math.max(W / bw, H / bh) / Math.min(W / bw, H / bh);
}

function cover(x, im, W, H) {
  const k = Math.max(W / im.width, H / im.height);
  x.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
}

/** Draws `img` (lined up with the photo) where the photo goes. Used for the photo and its subject mask. */
export function placePhoto(x, img, W, H, cv, opt = {}) {
  const b = photoBox(img.width, img.height, W, H, cv);
  const f = cv.fit || {};
  x.save();
  x.translate(b.cx, b.cy);
  x.rotate((b.rot * Math.PI) / 180);
  const r = ((f.radius || 0) / 100) * Math.min(b.w, b.h) / 2;
  if (f.shadow && opt.shadow !== false) {
    x.save();
    x.shadowColor = 'rgba(0,0,0,.45)';
    x.shadowBlur = Math.min(W, H) * 0.04;
    x.shadowOffsetY = Math.min(W, H) * 0.012;
    x.fillStyle = '#000';
    x.beginPath();
    if (r && x.roundRect) x.roundRect(-b.w / 2 + 1, -b.h / 2 + 1, b.w - 2, b.h - 2, r);
    else x.rect(-b.w / 2 + 1, -b.h / 2 + 1, b.w - 2, b.h - 2);
    x.fill();
    x.restore();
  }
  if (r) {
    x.beginPath();
    if (x.roundRect) x.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, r);
    else x.rect(-b.w / 2, -b.h / 2, b.w, b.h);
    x.clip();
  }
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, -b.w / 2, -b.h / 2, b.w, b.h);
  x.restore();
  return b;
}

/**
 * Puts the (cropped, adjusted) photo on its new canvas. `assets` holds a background picture
 * by its id or data URL. Returns the canvas, or the photo itself when there's no new shape.
 */
export function compose(base, cv, assets = {}) {
  if (!cv) return base;
  const [W, H] = canvasSize(base.width, base.height, cv);
  const c = canvas(W, H);
  const x = c.getContext('2d');
  const bg = cv.bg || { mode: 'blur' };
  const short = Math.min(W, H);
  if (bg.mode === 'color') {
    x.fillStyle = bg.color || '#111';
    x.fillRect(0, 0, W, H);
  } else if (bg.mode === 'gradient') {
    const g = x.createLinearGradient(0, 0, W * 0.35, H);
    g.addColorStop(0, bg.color || '#feda75');
    g.addColorStop(1, bg.c2 || '#d62976');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  } else {
    const pic = bg.mode === 'photo' ? assets[bg.src || bg.id] : base;
    if (pic) {
      // Blur at a quarter of the size: much faster, and it looks the same.
      const k = 0.25;
      const t = canvas(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)));
      cover(t.getContext('2d'), pic, t.width, t.height);
      const amt = bg.mode === 'photo' ? bg.blur ?? 0 : bg.blur ?? 60;
      const px = (amt / 100) * short * 0.06 * k;
      // Leave out the edges, which the blur fades.
      const b = blurred(t, px);
      const inset = Math.min(px * 2, t.width * 0.15, t.height * 0.15);
      x.imageSmoothingQuality = 'high';
      x.drawImage(b, inset, inset, t.width - inset * 2, t.height - inset * 2, 0, 0, W, H);
    } else {
      x.fillStyle = '#111';
      x.fillRect(0, 0, W, H);
    }
    if (bg.dim) {
      x.fillStyle = `rgba(0,0,0,${(bg.dim / 100) * 0.7})`;
      x.fillRect(0, 0, W, H);
    }
  }
  placePhoto(x, base, W, H, cv);
  return c;
}
