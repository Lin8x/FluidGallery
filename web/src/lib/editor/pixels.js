// Splits the heavy work of saving a full-size picture into strips and shares them between a few
// workers. Where workers can't run, the strips are done here instead, one at a time.
import { adjustRows, enlargeRows, hasTone, rowsFor } from './px-core.js';

const OPS = { adjust: adjustRows, enlarge: enlargeRows };
/** Pixels in a strip: small enough that a few at a time don't fill a phone's memory. */
const STRIP = 1.5e6;

const pause = () => new Promise((r) => setTimeout(r));

function startWorker() {
  try {
    return new Worker(new URL('./pixels.worker.js', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

/** Runs one job in a worker; null when the worker can't (it never started, or it crashed). */
function runIn(worker, op, job, transfer) {
  return new Promise((done, fail) => {
    worker.onmessage = ({ data }) => (data.error ? fail(new Error(data.error)) : done(data.out));
    worker.onerror = (e) => { e.preventDefault?.(); done(null); };
    worker.postMessage({ op, job }, transfer);
  });
}

/**
 * Does `count` jobs of kind `op`. `make(i)` builds a job when its turn comes (so only a few exist
 * at once) as [job, buffers to hand over], and `take(i, pixels)` gets its result.
 */
async function share(op, count, make, take) {
  const cores = navigator.hardwareConcurrency || 2;
  const workers = Array.from({ length: Math.min(count, Math.max(1, Math.min(6, cores - 1))) }, startWorker);
  let next = 0;
  try {
    await Promise.all(workers.map(async (w) => {
      while (next < count) {
        const i = next++;
        let out = null;
        if (w) {
          out = await runIn(w, op, ...make(i));
          if (!out) { w.terminate(); w = null; }
        }
        if (!out) {
          // The job's pixels went to the worker: build it again.
          out = OPS[op](make(i)[0]);
          await pause();
        }
        take(i, out);
      }
    }));
  } finally {
    for (const w of workers) w?.terminate();
  }
}

const strips = (w, h) => {
  const rows = Math.max(16, Math.round(STRIP / w));
  return Array.from({ length: Math.ceil(h / rows) }, (_, i) => [i * rows, Math.min(h, (i + 1) * rows)]);
};

/**
 * Clarity, tone and color, and sharpness on a whole canvas, in place: the same pixels as doing it
 * in one go. `blur` is the canvas blurred wide, for clarity.
 */
export async function adjustCanvas(c, a, blur) {
  if (!a.clarity && !a.sharpness && !hasTone(a)) return;
  const W = c.width, H = c.height, row = W * 4;
  const x = c.getContext('2d', { willReadFrequently: true });
  const bx = a.clarity ? blur.getContext('2d', { willReadFrequently: true }) : null;
  const img = x.getImageData(0, 0, W, H);
  const list = strips(W, H);
  // Results go back into the same pixels, so keep the rows neighbors need as they were.
  const edge = a.sharpness ? 1 : 0;
  const kept = list.map(([y0, y1]) => [
    edge && y0 ? img.data.slice((y0 - 1) * row, y0 * row) : null,
    edge && y1 < H ? img.data.slice(y1 * row, (y1 + 1) * row) : null,
  ]);
  await share('adjust', list.length, (i) => {
    const [y0, y1] = list[i], [up, down] = kept[i];
    const above = up ? 1 : 0, below = down ? 1 : 0;
    const d = new Uint8ClampedArray((y1 - y0 + above + below) * row);
    if (up) d.set(up);
    d.set(img.data.subarray(y0 * row, y1 * row), above * row);
    if (down) d.set(down, d.length - row);
    const job = { d, w: W, a, above, below };
    if (bx) job.blur = bx.getImageData(0, y0 - above, W, y1 - y0 + above + below).data;
    return [job, bx ? [d.buffer, job.blur.buffer] : [d.buffer]];
  }, (i, out) => img.data.set(out, list[i][0] * row));
  x.putImageData(img, 0, 0);
}

/** Enlarges opaque pixels to w × h and draws them on `x`. */
export async function enlargeTo(x, img, w, h) {
  const { data, width: sw, height: sh } = img;
  const list = strips(w, h);
  await share('enlarge', list.length, (i) => {
    const [y0, y1] = list[i];
    const [top, end] = rowsFor(sh, h, y0, y1);
    const d = data.slice(top * sw * 4, end * sw * 4);
    return [{ d, sw, sh, top, w, h, y0, y1 }, [d.buffer]];
  }, (i, out) => x.putImageData(new ImageData(out, w), 0, list[i][0]));
}
