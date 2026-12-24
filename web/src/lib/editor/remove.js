// The photo editor's side of removing a watermark: turns what was marked into masks and has
// the worker fill them. Marks are kept in the recipe as fractions of the original photo, so
// cropping or turning it later doesn't move them:
//   {k: 'area', pts: [[x, y], …], whole}   a marked box (its corners); whole = fill all of it
//   {k: 'brush', pts: [[x, y], …], size}   a brush stroke; size is a fraction of the short side

import { canvas, orientedSize, straightenScale } from './render.js';

let worker = null, n = 0;
const waiting = new Map();

function call(msg, transfer) {
  if (!worker) {
    worker = new Worker(new URL('./heal.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.[1](new Error(data.error));
      else w?.[0](data);
    };
    worker.onerror = () => {
      for (const [, no] of waiting.values()) no(new Error('This part couldn’t be removed'));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((yes, no) => {
    const id = ++n;
    waiting.set(id, [yes, no]);
    worker.postMessage({ id, ...msg }, transfer);
  });
}

/** Stops the worker (and anything it's still doing) when the editor closes. */
export function stop() {
  worker?.terminate();
  worker = null;
  waiting.clear();
}

function pixels(src) {
  const c = canvas(src.width, src.height);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0);
  const { data } = x.getImageData(0, 0, c.width, c.height);
  return [c, x, { data, width: c.width, height: c.height }];
}

/** Boxes that look like a watermark, as marks. */
export async function find(src) {
  const [, , img] = pixels(src);
  const { boxes } = await call({ op: 'find', img }, [img.data.buffer]);
  return boxes.map((b) => ({ k: 'area', pts: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]], whole: false }));
}

/** Draws a mark, for the mask and for the highlight while it's being made. */
export function drawMark(x, m, W, H) {
  x.beginPath();
  if (m.k === 'brush') {
    x.lineCap = x.lineJoin = 'round';
    x.lineWidth = Math.max(2, m.size * Math.min(W, H));
    m.pts.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H)));
    if (m.pts.length === 1) x.lineTo(m.pts[0][0] * W + 0.01, m.pts[0][1] * H);
    x.stroke();
  } else {
    m.pts.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H)));
    x.closePath();
    x.fill();
  }
}

/** The photo with every mark removed, as a new canvas. */
export async function remove(src, marks) {
  const [c, x, img] = pixels(src);
  const W = c.width, H = c.height;
  const m = canvas(W, H);
  const mx = m.getContext('2d', { willReadFrequently: true });
  const list = marks.map((k) => {
    mx.clearRect(0, 0, W, H);
    mx.fillStyle = mx.strokeStyle = '#fff';
    drawMark(mx, k, W, H);
    const d = mx.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] > 100 ? 1 : 0;
    // A brush covers just what it covers; in a box the mark is told apart from the photo.
    return { mask, whole: k.k === 'brush' || !!k.whole };
  });
  const r = await call({ op: 'heal', img, marks: list }, [img.data.buffer, ...list.map((l) => l.mask.buffer)]);
  x.putImageData(new ImageData(r.img.data, W, H), 0, 0);
  return c;
}

/** Where a point of the edited picture (fractions, after crop) is on the original (fractions). */
export function toOriginal([px, py], r, sw, sh) {
  const [W, H] = orientedSize(sw, sh, r);
  const c = r.crop || { x: 0, y: 0, w: 1, h: 1 };
  let x = (c.x + px * c.w) * W - W / 2, y = (c.y + py * c.h) * H - H / 2;
  const k = straightenScale(W, H, r.straighten || 0);
  const a = (-(r.straighten || 0) * Math.PI) / 180;
  [x, y] = [(x * Math.cos(a) - y * Math.sin(a)) / k, (x * Math.sin(a) + y * Math.cos(a)) / k];
  const q = (-r.rotate * Math.PI) / 2;
  [x, y] = [x * Math.cos(q) - y * Math.sin(q), x * Math.sin(q) + y * Math.cos(q)];
  if (r.flipH) x = -x;
  if (r.flipV) y = -y;
  return [x / sw + 0.5, y / sh + 0.5];
}
