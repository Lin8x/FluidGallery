// Scrolling check on a big library: how fast the first photos show, how smooth a long fling is,
// how long the oldest photo takes to reach, and how much of the page is kept in memory.
// Fails when the grid keeps more than the screen needs or the oldest photo is slow to reach.
//
//   FG_URL=http://127.0.0.1:8797 node tests/scroll.mjs
//
// Needs a running server with a few thousand photos (scripts/scroll-check.sh sets one up) and
// Google Chrome or Chromium (CHROME=/path/to/chrome to pick one). CPU=4 slows the page down by
// that much, about a mid-range phone.
import { chromium } from 'playwright-core';

const URL = process.env.FG_URL || 'http://127.0.0.1:8797';
const CPU = Number(process.env.CPU || 4);
const REPORT = process.env.REPORT === '1'; // print the numbers only
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await ctx.addInitScript(() => localStorage.setItem('fg-onboarded', '1'));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });

const out = {};
// Tiles on screen, and how many of them don't show their photo yet.
const tiles = () => page.evaluate(() => {
  const seen = [...document.querySelectorAll('.tile')].filter((t) => { const r = t.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  return { n: seen.length, blank: seen.filter((t) => { const i = t.querySelector('img'); return !i || !i.complete || !i.naturalWidth; }).length };
});
async function filled(max = 20000) {
  const t = Date.now();
  while (Date.now() - t < max) {
    const s = await tiles();
    if (s.n > 0 && s.blank === 0) return Date.now() - t;
    await page.waitForTimeout(30);
  }
  return max;
}
let t0 = Date.now();
await page.goto(URL + '/#/library');
await filled();
out.firstScreenMs = Date.now() - t0;
await page.waitForTimeout(500);

// A long, steady fling: 100 px a frame for 6 seconds.
Object.assign(out, await page.evaluate(() => new Promise((done) => {
  const m = document.querySelector('main');
  const gaps = [];
  let blank = 0, seen = 0, last = performance.now(), n = 0;
  const end = last + 6000;
  const step = (now) => {
    gaps.push(now - last);
    last = now;
    m.scrollTop += 100;
    if (++n % 10 === 0) for (const t of document.querySelectorAll('.tile')) {
      const r = t.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      seen++;
      const i = t.querySelector('img');
      if (!i?.complete || !i.naturalWidth) blank++;
    }
    if (now < end) return requestAnimationFrame(step);
    gaps.sort((a, b) => a - b);
    done({ flingFrames: gaps.length, flingP95Ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]), flingWorstMs: Math.round(gaps.at(-1)), flingBlankPct: Math.round((100 * blank) / Math.max(1, seen)) });
  };
  requestAnimationFrame(step);
})));
out.settleMs = await filled();

// To the very oldest photo: to the bottom again and again until it's on screen.
const total = (await (await page.request.get(URL + '/api/items?limit=1')).json()).total;
const oldest = (await (await page.request.get(`${URL}/api/items?limit=1&offset=${total - 1}`)).json()).items[0].id;
t0 = Date.now();
out.oldestMs = null;
while (Date.now() - t0 < 60000) {
  const ok = await page.evaluate((id) => {
    const m = document.querySelector('main');
    m.scrollTop = m.scrollHeight;
    return [...document.querySelectorAll(`.tile img[src*="/items/${id}/"]`)].some((i) => i.complete && i.naturalWidth && i.getBoundingClientRect().top < innerHeight);
  }, oldest);
  if (ok) { out.oldestMs = Date.now() - t0; break; }
  await page.waitForTimeout(50);
}
out.tilesKept = await page.evaluate(() => document.querySelectorAll('.tile').length);
out.total = total;
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (!REPORT) {
  const bad = [];
  if (errors.length) bad.push(`page errors: ${errors.join('; ')}`);
  if (out.tilesKept > 600) bad.push(`${out.tilesKept} tiles kept in the page`);
  if (out.oldestMs === null || out.oldestMs > 5000) bad.push(`the oldest photo took ${out.oldestMs ?? 'over 60000'} ms`);
  if (bad.length) { console.error('FAIL ' + bad.join('\nFAIL ')); process.exit(1); }
  console.log('scrolling ok');
}
