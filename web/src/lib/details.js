// The full details of photos the grid only knows in short form (see `api.index`).
import { api } from './api.js';

const AT_ONCE = 200;

/** Whether an item has its details already. */
export const isFull = (it) => !!it?.mime;

/** The same items with their details, in the same order; those that are gone are left out. */
export async function details(items, filter = {}) {
  const want = items.filter((x) => !isFull(x)).map((x) => x.id);
  const got = new Map();
  for (let i = 0; i < want.length; i += AT_ONCE) {
    const ids = want.slice(i, i + AT_ONCE);
    const r = await api.items({ ...filter, ids: ids.join(','), limit: ids.length });
    for (const x of r.items) got.set(x.id, x);
  }
  return items.map((x) => (isFull(x) ? x : got.get(x.id))).filter(Boolean);
}
