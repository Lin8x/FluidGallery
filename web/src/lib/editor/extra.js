// More of the photo editor: effects, selections, bucket fill and the extra brushes.
// Everything here is drawn from the recipe, so it stays editable and undoable.

import { canvas } from './render.js';

export const EFFECTS = [
  // key, label, what it does
  ['blur', 'Soft blur', 'Softens the whole photo'],
  ['glow', 'Glow', 'A dreamy bloom on the bright parts'],
  ['tilt', 'Tilt-shift', 'Sharp band in the middle, blurred top and bottom'],
  ['motion', 'Motion blur', 'Streaks sideways, like a fast pan'],
  ['pixelate', 'Pixelate', 'Big square pixels'],
  ['leak', 'Light leak', 'Warm light from the edges, like old film'],
  ['duotone', 'Duotone', 'Two colors instead of all of them'],
];

export const BRUSHES = [
  ['pen', 'Pen'], ['pencil', 'Pencil'], ['marker', 'Marker'], ['highlighter', 'Highlighter'], ['spray', 'Spray'],
  ['calligraphy', 'Calligraphy'], ['neon', 'Neon'], ['chalk', 'Chalk'], ['eraser', 'Eraser'],
];
export const SHAPES = [['arrow', 'Arrow'], ['line', 'Line'], ['rect', 'Box'], ['ellipse', 'Circle']];

/** Blurs a canvas by about `px` pixels into a new canvas (works without ctx.filter). */
export function blurred(c, px) {
  const W = c.width, H = c.height;
  const o = canvas(W, H);
  const x = o.getContext('2d');
  if (px < 0.5) {
    x.drawImage(c, 0, 0);
    return o;
  }
  if ('filter' in x && typeof x.filter === 'string') {
    x.filter = `blur(${px}px)`;
    if (x.filter !== 'none') {
      x.drawImage(c, 0, 0);
      x.filter = 'none';
      return o;
    }
  }
  const k = Math.max(1, px / 2);
  const t = canvas(Math.max(1, Math.round(W / k)), Math.max(1, Math.round(H / k)));
  const tx = t.getContext('2d');
  tx.imageSmoothingQuality = 'high';
  tx.drawImage(c, 0, 0, t.width, t.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(t, 0, 0, W, H);
  return o;
}

function hex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
  const v = m ? parseInt(m[1], 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Effects, in place, after tone and color. */
export function effects(c, fx) {
  if (!fx) return;
  const W = c.width, H = c.height, x = c.getContext('2d', { willReadFrequently: true });
  const unit = Math.min(W, H) / 1000;
  if (fx.blur) {
    const b = blurred(c, (fx.blur / 100) * 12 * unit);
    x.clearRect(0, 0, W, H);
    x.drawImage(b, 0, 0);
  }
  if (fx.motion) {
    const n = 10, d = (fx.motion / 100) * 40 * unit;
    const base = canvas(W, H);
    base.getContext('2d').drawImage(c, 0, 0);
    for (let i = 1; i <= n; i++) {
      x.globalAlpha = 1 / (i + 1);
      x.drawImage(base, ((i / n) - 0.5) * d * 2, 0);
    }
    x.globalAlpha = 1;
  }
  if (fx.tilt) {
    const b = blurred(c, (fx.tilt / 100) * 14 * unit);
    const m = canvas(W, H);
    const mx = m.getContext('2d');
    const g = mx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#000');
    g.addColorStop(0.32, 'rgba(0,0,0,0)');
    g.addColorStop(0.68, 'rgba(0,0,0,0)');
    g.addColorStop(1, '#000');
    mx.fillStyle = g;
    mx.fillRect(0, 0, W, H);
    mx.globalCompositeOperation = 'source-in';
    mx.drawImage(b, 0, 0);
    x.drawImage(m, 0, 0);
  }
  if (fx.glow) {
    const b = blurred(c, 10 * unit);
    x.save();
    x.globalCompositeOperation = 'screen';
    x.globalAlpha = (fx.glow / 100) * 0.7;
    x.drawImage(b, 0, 0);
    x.restore();
  }
  if (fx.leak) {
    x.save();
    x.globalCompositeOperation = 'screen';
    const a = (fx.leak / 100) * 0.75;
    for (const [cx, cy, r, col] of [[0, 0.1, 0.7, '255,120,40'], [1, 0.85, 0.6, '255,60,120'], [0.15, 1, 0.5, '255,200,80']]) {
      const g = x.createRadialGradient(cx * W, cy * H, 0, cx * W, cy * H, r * Math.max(W, H));
      g.addColorStop(0, `rgba(${col},${a})`);
      g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
    }
    x.restore();
  }
  if (fx.duotone) {
    const [a, b] = [hex(fx.duoA || '#1b2a6b'), hex(fx.duoB || '#ffcf6b')];
    const k = fx.duotone / 100;
    const img = x.getImageData(0, 0, W, H), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = d[i + ch] * (1 - k) + (a[ch] + (b[ch] - a[ch]) * l) * k;
    }
    x.putImageData(img, 0, 0);
  }
  if (fx.pixelate) {
    const block = Math.max(2, Math.round((fx.pixelate / 100) * 60 * unit));
    const t = canvas(Math.max(1, Math.round(W / block)), Math.max(1, Math.round(H / block)));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    x.save();
    x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, W, H);
    x.drawImage(t, 0, 0, W, H);
    x.restore();
  }
}

/** A white-on-transparent mask of a selection shape at W×H. */
export function selectionMask(shape, W, H, assets = {}, subject = null) {
  const m = canvas(W, H);
  const x = m.getContext('2d');
  x.fillStyle = '#fff';
  if (shape.k === 'rect') x.fillRect(shape.x * W, shape.y * H, shape.w * W, shape.h * H);
  else if (shape.k === 'ellipse') {
    x.beginPath();
    x.ellipse((shape.x + shape.w / 2) * W, (shape.y + shape.h / 2) * H, (shape.w / 2) * W, (shape.h / 2) * H, 0, 0, Math.PI * 2);
    x.fill();
  } else if (shape.k === 'poly' && shape.pts?.length > 2) {
    x.beginPath();
    shape.pts.forEach(([px, py], i) => (i ? x.lineTo(px * W, py * H) : x.moveTo(px * W, py * H)));
    x.closePath();
    x.fill();
  } else if (shape.k === 'mask' && assets[shape.src]) {
    x.imageSmoothingQuality = 'high';
    x.drawImage(assets[shape.src], 0, 0, W, H);
  } else if (shape.k === 'subject' && subject) {
    // The subject mask is grey levels; turn it into alpha.
    const t = canvas(W, H);
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.drawImage(subject, 0, 0, W, H);
    const d = tx.getImageData(0, 0, W, H);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i + 3] = d.data[i];
      d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
    }
    tx.putImageData(d, 0, 0);
    x.drawImage(t, 0, 0);
  }
  if (shape.invert) {
    const inv = canvas(W, H);
    const ix = inv.getContext('2d');
    ix.fillStyle = '#fff';
    ix.fillRect(0, 0, W, H);
    ix.globalCompositeOperation = 'destination-out';
    ix.drawImage(m, 0, 0);
    return inv;
  }
  return m;
}

/** Applies a selection operation (erase, fill, blur, pixelate, mono, brighten) in place. */
export function applySelection(c, l, assets, subject) {
  const W = c.width, H = c.height, x = c.getContext('2d');
  const unit = Math.min(W, H) / 1000;
  const mask = selectionMask(l.shape, W, H, assets, subject);
  if (l.op === 'erase') {
    x.save();
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(mask, 0, 0);
    x.restore();
    return;
  }
  let t;
  if (l.op === 'fill') {
    t = canvas(W, H);
    const tx = t.getContext('2d');
    tx.fillStyle = l.color || '#ffffff';
    tx.fillRect(0, 0, W, H);
  } else if (l.op === 'blur') {
    t = blurred(c, (l.amount ?? 50) / 100 * 30 * unit);
  } else if (l.op === 'pixelate') {
    t = canvas(W, H);
    const block = Math.max(3, Math.round(((l.amount ?? 50) / 100) * 50 * unit));
    const s = canvas(Math.max(1, Math.round(W / block)), Math.max(1, Math.round(H / block)));
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    const tx = t.getContext('2d');
    tx.imageSmoothingEnabled = false;
    tx.drawImage(s, 0, 0, W, H);
  } else if (l.op === 'mono' || l.op === 'brighten' || l.op === 'darken') {
    t = canvas(W, H);
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.drawImage(c, 0, 0);
    const img = tx.getImageData(0, 0, W, H), d = img.data;
    const k = l.op === 'brighten' ? 1.35 : 0.65;
    for (let i = 0; i < d.length; i += 4) {
      if (l.op === 'mono') {
        const v = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        d[i] = d[i + 1] = d[i + 2] = v;
      } else {
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
      }
    }
    tx.putImageData(img, 0, 0);
  } else return;
  const tx = t.getContext('2d');
  tx.globalCompositeOperation = 'destination-in';
  tx.drawImage(mask, 0, 0);
  x.drawImage(t, 0, 0);
}

/** Pixels like the one at (px,py), touching it: a mask canvas (the magic wand and fill). */
export function floodMask(c, px, py, tol = 32) {
  const W = c.width, H = c.height;
  const src = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const sx = Math.max(0, Math.min(W - 1, Math.round(px * W))), sy = Math.max(0, Math.min(H - 1, Math.round(py * H)));
  const i0 = (sy * W + sx) * 4;
  const r0 = src[i0], g0 = src[i0 + 1], b0 = src[i0 + 2], a0 = src[i0 + 3];
  const t2 = tol * tol * 3;
  const seen = new Uint8Array(W * H);
  const like = (p) => {
    const i = p * 4;
    const dr = src[i] - r0, dg = src[i + 1] - g0, db = src[i + 2] - b0, da = src[i + 3] - a0;
    return dr * dr + dg * dg + db * db + da * da <= t2;
  };
  const stack = [sy * W + sx];
  while (stack.length) {
    const p = stack.pop();
    if (seen[p]) continue;
    const y = (p / W) | 0;
    let l = p, r = p;
    const row = y * W;
    while (l > row && !seen[l - 1] && like(l - 1)) l--;
    while (r < row + W - 1 && !seen[r + 1] && like(r + 1)) r++;
    for (let q = l; q <= r; q++) {
      seen[q] = 1;
      if (y > 0 && !seen[q - W] && like(q - W)) stack.push(q - W);
      if (y < H - 1 && !seen[q + W] && like(q + W)) stack.push(q + W);
    }
  }
  const m = canvas(W, H);
  const mx = m.getContext('2d');
  const img = mx.createImageData(W, H);
  for (let p = 0; p < seen.length; p++) if (seen[p]) {
    const i = p * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = img.data[i + 3] = 255;
  }
  mx.putImageData(img, 0, 0);
  return m;
}

/** "Select sky": bright, blue-ish or grey areas reached from the top edge. */
export function skyMask(c) {
  const W = c.width, H = c.height;
  const out = canvas(W, H);
  const ox = out.getContext('2d');
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, 1).data;
  for (let k = 0; k < 7; k++) {
    const px = (k + 0.5) / 7;
    const i = Math.round(px * (W - 1)) * 4;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const bright = (r + g + b) / 3;
    if (b >= r - 10 || bright > 170) ox.drawImage(floodMask(c, px, 0, 38), 0, 0);
  }
  return out;
}

/** Bucket fill: fills the area like the tapped pixel with a color, in place. */
export function bucket(c, l) {
  const m = floodMask(c, l.x, l.y, l.tol ?? 32);
  const W = c.width, H = c.height;
  const t = canvas(W, H);
  const tx = t.getContext('2d');
  tx.fillStyle = l.color;
  tx.fillRect(0, 0, W, H);
  tx.globalCompositeOperation = 'destination-in';
  tx.drawImage(m, 0, 0);
  c.getContext('2d').drawImage(t, 0, 0);
}

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** The newer brushes. Returns false when `l.tool` isn't one of them. */
export function brush(x, l, W, H, unit) {
  const p = l.points.map(([a, b]) => [a * W, b * H]);
  const w = Math.max(1, l.size * unit);
  seed = 7 + p.length;
  if (l.tool === 'pencil') {
    x.globalAlpha = 0.85;
    x.lineWidth = Math.max(1, w * 0.45);
    path(x, p);
    return true;
  }
  if (l.tool === 'spray') {
    for (let i = 0; i < p.length; i++) {
      const [cx, cy] = p[i];
      for (let k = 0; k < 18; k++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * w * 1.6;
        x.globalAlpha = 0.35 + rnd() * 0.5;
        x.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.max(1, w * 0.08), Math.max(1, w * 0.08));
      }
    }
    return true;
  }
  if (l.tool === 'calligraphy') {
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i];
      const ang = Math.atan2(by - ay, bx - ax);
      x.lineWidth = Math.max(1, w * (0.25 + 0.75 * Math.abs(Math.sin(ang - Math.PI / 4))));
      x.beginPath();
      x.moveTo(ax, ay);
      x.lineTo(bx, by);
      x.stroke();
    }
    return true;
  }
  if (l.tool === 'neon') {
    x.shadowColor = l.color;
    x.shadowBlur = w * 2.2;
    x.lineWidth = w;
    path(x, p);
    x.shadowBlur = 0;
    x.strokeStyle = 'rgba(255,255,255,.85)';
    x.lineWidth = Math.max(1, w * 0.35);
    path(x, p);
    return true;
  }
  if (l.tool === 'chalk') {
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / Math.max(1, w * 0.15)));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        for (let j = 0; j < 4; j++) {
          x.globalAlpha = 0.25 + rnd() * 0.5;
          x.fillRect(ax + (bx - ax) * t + (rnd() - 0.5) * w, ay + (by - ay) * t + (rnd() - 0.5) * w, Math.max(1, w * 0.18), Math.max(1, w * 0.18));
        }
      }
    }
    return true;
  }
  return false;
}

function path(x, p) {
  x.beginPath();
  x.moveTo(p[0][0], p[0][1]);
  if (p.length === 1) x.lineTo(p[0][0] + 0.01, p[0][1]);
  for (let i = 1; i < p.length; i++) {
    const [px, py] = p[i - 1], [qx, qy] = p[i];
    x.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
  }
  x.stroke();
}
