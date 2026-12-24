// Runs the removal off the page, so the editor stays responsive.
import { findMarks, heal, strokesIn } from './heal.js';

onmessage = ({ data: { id, op, img, marks } }) => {
  try {
    if (op === 'find') return postMessage({ id, boxes: findMarks(img) });
    for (const { mask, whole } of marks) heal(img, (!whole && strokesIn(img, mask)) || mask);
    postMessage({ id, img }, [img.data.buffer]);
  } catch (e) {
    postMessage({ id, error: String(e?.message || e) });
  }
};
