// Formatting. Times are the photo's own wall-clock time, stored as UTC, so always format in UTC.

const lang = navigator.language || 'en';
const fm = (o) => new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...o });
const F = {
  day: fm({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  dayShort: fm({ day: 'numeric', month: 'short' }),
  month: fm({ month: 'long', year: 'numeric' }),
  monthShort: fm({ month: 'short' }),
  year: fm({ year: 'numeric' }),
  full: fm({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
  time: fm({ hour: 'numeric', minute: '2-digit' }),
};

export const d = (t) => new Date(t * 1000);
export const fmtDay = (t) => F.day.format(d(t));
export const fmtMonth = (t) => F.month.format(d(t));
export const fmtYear = (t) => F.year.format(d(t));
export const fmtFull = (t) => F.full.format(d(t));
export const fmtTime = (t) => F.time.format(d(t));
export const fmtShort = (t) => F.dayShort.format(d(t));
export const fmtMonthShort = (t) => F.monthShort.format(d(t));

/** Key for grouping: "2024", "2024-06", "2024-06-21". */
export function bucketKey(t, scale) {
  const x = d(t).toISOString();
  return scale === 'years' ? x.slice(0, 4) : scale === 'months' ? x.slice(0, 7) : x.slice(0, 10);
}

export function bucketLabel(key, t) {
  if (key.length === 4) return key;
  if (key.length === 7) return fmtMonth(t);
  const today = new Date();
  const k = (x) => x.toISOString().slice(0, 10);
  // Compare against the viewer's own calendar day.
  const local = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  if (key === k(local)) return 'Today';
  if (key === k(new Date(local - 864e5))) return 'Yesterday';
  return fmtDay(t);
}

export function bytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
}

export function dur(s) {
  if (s == null) return '';
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}

export function timecode(t, fps = 30) {
  const f = Math.floor((t % 1) * fps);
  return dur(Math.floor(t)) + '.' + String(f).padStart(2, '0');
}

export const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function coord(lat, lon) {
  const f = (v, p, n) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? p : n}`;
  return `${f(lat, 'N', 'S')}, ${f(lon, 'E', 'W')}`;
}

/** The library's time scales, coarsest first: [key, label, tile size in px]. As in the approved mockup. */
export const SCALES = [
  ['decade', 'Decades', 30], ['year', 'Years', 40], ['half', '6 months', 52], ['quarter', '3 months', 64],
  ['month', 'Months', 112], ['2w', '2 weeks', 124], ['week', 'Week', 134], ['5d', '5 days', 142],
  ['3d', '3 days', 150], ['day', 'Days', 170],
];
export const COARSE = new Set(['decade', 'year', 'half', 'quarter']);

/** Group key and heading for a time `t` at scale `sc`: [key, label]. */
export function groupKey(sc, t) {
  const x = d(t);
  const y = x.getUTCFullYear(), m = x.getUTCMonth();
  const mon = (i) => F.monthShort.format(new Date(Date.UTC(2000, i, 1)));
  if (sc === 'decade') { const k = Math.floor(y / 10) * 10; return [`${k}`, `${k}s`]; }
  if (sc === 'year') return [`${y}`, `${y}`];
  if (sc === 'half') { const h = m < 6 ? 0 : 1; return [`${y}h${h}`, `${mon(h * 6)} – ${mon(h * 6 + 5)} ${y}`]; }
  if (sc === 'quarter') { const q = Math.floor(m / 3); return [`${y}q${q}`, `${mon(q * 3)} – ${mon(q * 3 + 2)} ${y}`]; }
  if (sc === 'month') return [`${y}-${m}`, fmtMonth(t)];
  if (sc === 'day') { const k = bucketKey(t, 'days'); return [k, bucketLabel(k, t)]; }
  const len = { '2w': 14, week: 7, '5d': 5, '3d': 3 }[sc] || 1;
  const off = sc === '2w' || sc === 'week' ? 3 : 0; // weeks start on Monday
  const day = Math.floor(t / 86400);
  const b = Math.floor((day + off) / len);
  const s = (b * len - off) * 86400, e = (b * len - off + len - 1) * 86400;
  const ds = d(s), de = d(e);
  const lab = ds.getUTCFullYear() !== de.getUTCFullYear() ? `${fmtShort(s)}, ${ds.getUTCFullYear()} – ${fmtShort(e)}, ${de.getUTCFullYear()}`
    : `${fmtShort(s)} – ${fmtShort(e)}, ${de.getUTCFullYear()}`;
  return [`${sc}${b}`, lab];
}
