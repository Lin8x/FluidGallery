// "Save this view": the part of a photo on screen, or a video's current frame, as a new photo.
// It's taken from the full-size original, never from the screen, so it's as sharp as the photo
// allows. A small area is enlarged and sharpened a little on top of that.
import { api } from './api.js';
import { enlargeTo } from './editor/pixels.js';

/** Views smaller than this on their long side are enlarged… */
export const ENLARGE_BELOW = 2560;
/** …up to this many times, and up to this long side. */
export const MAX_SCALE = 4;
export const ENLARGE_TO = 4096;
/** The most pixels one saved view has: larger pictures can run a phone out of memory. */
export const MAX_PIXELS = 50e6;

/** The size a view of w × h original pixels is saved at. */
export function outputSize(w, h) {
  const long = Math.max(w, h);
  let k = long < ENLARGE_BELOW ? Math.min(MAX_SCALE, ENLARGE_TO / long) : 1;
  k = Math.min(k, Math.sqrt(MAX_PIXELS / (w * h)));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/**
 * The part of the picture inside `view`, in the picture's own pixels. `box` is where the picture
 * is drawn (both are client rectangles) and nw × nh its real size. Null when none of it shows.
 */
export function visibleArea(box, view, nw, nh) {
  // Inside its box the picture keeps its shape (object-fit: contain).
  const k = Math.min(box.width / nw, box.height / nh);
  if (!(k > 0)) return null;
  const left = box.left + (box.width - nw * k) / 2;
  const top = box.top + (box.height - nh * k) / 2;
  const at = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  const x = at((view.left - left) / k, nw), y = at((view.top - top) / k, nh);
  const w = at((view.right - left) / k, nw) - x, h = at((view.bottom - top) / k, nh) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('This view is too large to save here');
  return [c, g];
}

/** Draws `area` of an image or video at its output size and answers the canvas. */
export async function render(source, area) {
  const size = outputSize(area.w, area.h);
  // Read at once: a video moves on while the rest runs.
  const small = size.w <= area.w;
  const [c, g] = canvas(small ? size.w : area.w, small ? size.h : area.h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, c.width, c.height);
  if (small) return c;
  const [big, b] = canvas(size.w, size.h);
  const px = g.getImageData(0, 0, c.width, c.height);
  let opaque = true;
  for (let i = 3; i < px.data.length && opaque; i += 4) opaque = px.data[i] === 255;
  if (opaque) await enlargeTo(b, px, size.w, size.h);
  else {
    b.imageSmoothingQuality = 'high';
    b.drawImage(c, 0, 0, size.w, size.h);
  }
  return big;
}

/** Saves `area` of what's showing as a new photo beside the original. Answers { id, w, h }. */
export async function saveView(item, source, area, { label, details }) {
  const c = await render(source, area);
  // Formats that keep exact pixels or see-through areas stay exact.
  const type = /^image\/(png|webp|svg\+xml|bmp)$/.test(item.mime) ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((r) => c.toBlob(r, type, 0.95));
  if (!blob) throw new Error('This view is too large to save here');
  const stem = (item.name || 'photo').replace(/\.[^.]+$/, '');
  const { id } = await api.saveEdit(item.id, { mode: 'copy', type, details, blob, name: `${stem.slice(0, 100)} (${label})` });
  return { id, w: c.width, h: c.height };
}
