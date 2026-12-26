// Does a strip of a picture off the page, so saving uses every core and the app stays smooth.
import { adjustRows, enlargeRows } from './px-core.js';

const OPS = { adjust: adjustRows, enlarge: enlargeRows };

onmessage = ({ data: { id, op, job } }) => {
  try {
    const out = OPS[op](job);
    postMessage({ id, out }, [out.buffer]);
  } catch (e) {
    postMessage({ id, error: e?.message || String(e) });
  }
};
