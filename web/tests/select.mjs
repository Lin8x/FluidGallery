// Selecting check: holds, drags and swipes over photos with real touch input, and drags with the
// mouse, and checks which photos end up selected.
//
//   FG_URL=http://127.0.0.1:8801 node tests/select.mjs
//
// Needs a running server with a few hundred photos (scripts/select-check.sh sets one up) and
// Google Chrome or Chromium (CHROME=/path/to/chrome to pick one). SHOT=file.png saves a picture
// in the middle of a drag.
import { chromium } from 'playwright-core';

const URL = process.env.FG_URL || 'http://127.0.0.1:8801';
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const errors = [];
let failed = 0;
function is(what, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? `ok   ${what}` : `FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

async function open(opt) {
  const ctx = await browser.newContext(opt);
  await ctx.addInitScript(() => { localStorage.setItem('fg-onboarded', '1'); localStorage.setItem('fg-scale', 'month'); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + '/#/library');
  await page.waitForSelector('.tile img');
  await page.waitForTimeout(500);
  return { ctx, page };
}
// Every photo's place in the library, newest first, by its id.
const order = (await (await fetch(URL + '/api/items?limit=1000')).json()).items.map((x) => x.id);
const helpers = (page) => ({
  // The tiles fully on screen, in order: { i: place in the library, x, y: middle, on }.
  tiles: async () => (await page.evaluate(() => [...document.querySelectorAll('.tile')].map((t) => {
    const r = t.getBoundingClientRect();
    return { id: Number(t.querySelector('img')?.src.match(/items\/(\d+)\//)?.[1]), x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.top, bottom: r.bottom, on: t.classList.contains('sel') };
  }).filter((t) => t.top > 110 && t.bottom < innerHeight - 190))).map((t) => ({ ...t, i: order.indexOf(t.id) })).sort((a, b) => a.i - b.i),
  count: () => page.evaluate(() => Number(document.querySelector('.selbar b')?.textContent.match(/^[\d,.]+/)?.[0].replace(/\D/g, '') || 0)),
  top: () => page.evaluate(() => document.querySelector('main').scrollTop),
  clear: async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(80); },
});
const on = (list) => list.filter((t) => t.on).map((t) => t.i);
const span = (a, b) => Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => Math.min(a, b) + k);

// ---------- touch ----------
{
  const { ctx, page } = await open({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const { tiles, count, top, clear } = helpers(page);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  let at = [0, 0];
  const down = (t) => touch('touchStart', (at = [t.x, t.y]));
  const to = async (x, y, n = 12) => {
    const [x0, y0] = at;
    for (let k = 1; k <= n; k++) { await touch('touchMove', (at = [x0 + ((x - x0) * k) / n, y0 + ((y - y0) * k) / n])); await page.waitForTimeout(12); }
  };
  const up = async () => { await touch('touchEnd'); await page.waitForTimeout(120); };
  const hold = () => page.waitForTimeout(550);

  let t = await tiles();
  const cols = t.filter((x) => Math.abs(x.y - t[0].y) < 2).length;
  const [a, b, c] = [t[1], t[cols * 2 + 2], t[cols * 3]];

  await down(a); await hold(); await up();
  is('holding a photo selects it and nothing opens', [on(await tiles()), await page.locator('.viewer').count()], [[a.i], 0]);
  await down(c); await hold(); await up();
  is('holding a second photo takes everything between', on(await tiles()), span(a.i, c.i));
  await clear();

  await down(a); await hold(); await to(c.x, c.y);
  is('hold and drag down selects up to the finger', on(await tiles()), span(a.i, c.i));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await to(b.x, b.y);
  is('dragging back lets go of the rest', on(await tiles()), span(a.i, b.i));
  await up();
  is('it stays after lifting the finger, without scrolling', [on(await tiles()), await top()], [span(a.i, b.i), 0]);

  await down(t[2]); await hold(); await to(b.x, b.y); await up();
  is('dragging from a selected photo deselects', on(await tiles()), [a.i]);
  await clear();

  // Swipes, once something is selected.
  await down(a); await hold(); await up();
  const row = t.filter((x) => Math.abs(x.y - c.y) < 2);
  await down(row[0]); await to(row[0].x + 60, row[0].y + 4, 6); await to(row.at(-1).x, row.at(-1).y); await up();
  is('a sideways swipe selects without holding', on(await tiles()), [a.i, ...row.map((x) => x.i)]);
  const n = await count();
  await down(c); await to(c.x + 5, c.y - 250); await up();
  await page.waitForTimeout(700);
  is('an up and down swipe still scrolls', [await count(), (await top()) > 100], [n, true]);
  await clear();
  await page.evaluate(() => (document.querySelector('main').scrollTop = 0));
  await page.waitForTimeout(200);

  // To the edge: it scrolls by itself, well past where the first photo leaves the page.
  await down(a); await hold(); await to(c.x, c.y); await to(200, 905);
  await page.waitForTimeout(3000);
  const far = await top();
  const held = await count();
  await page.waitForTimeout(300);
  is('at the bottom edge it scrolls on and keeps selecting', [far > 1500, held > 60, (await count()) >= held], [true, true, true]);
  await to(200, 450);
  const most = await count();
  const still = await top();
  await page.waitForTimeout(300);
  is('away from the edge it stops', await top(), still);
  await to(200, 5);
  await page.waitForTimeout(700);
  is('at the top edge it goes back and lets go', [(await top()) < still, (await count()) < most], [true, true]);
  await to(200, 450);
  await up();
  t = await tiles();
  const now = await count();
  const last = Math.max(...on(t));
  is('everything from the first photo is selected', now, last - a.i + 1);
  await clear();
  await page.evaluate(() => (document.querySelector('main').scrollTop = 0));
  await page.waitForTimeout(200);

  // Two fingers are a pinch, not a hold.
  await touch('touchStart', [a.x, a.y]);
  await touch('touchStart', [a.x, a.y], [c.x, c.y]);
  await hold(); await up();
  is('two fingers select nothing', await count(), 0);

  // The button, for those who don't know the gestures.
  await down(a); await hold(); await up();
  await page.getByRole('button', { name: 'Select to…' }).tap();
  is('the bar says what to do', await page.locator('.selbar b').textContent(), 'Now tap the last photo');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(100);
  is('Select to… takes everything to the next photo', on(await tiles()), span(a.i, c.i));
  await page.touchscreen.tap(b.x, b.y);
  await page.waitForTimeout(100);
  is('after that a tap is just a tap', await count(), c.i - a.i);
  await clear();
  await page.touchscreen.tap(a.x, a.y);
  await page.waitForSelector('.viewer');
  console.log('ok   with nothing selected a tap opens the photo');
  await ctx.close();
}

// ---------- mouse ----------
{
  const { ctx, page } = await open({ viewport: { width: 1280, height: 850 } });
  const { tiles, count, clear } = helpers(page);
  const t = await tiles();
  const [a, c] = [t[1], t[12]];
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(c.x, c.y, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(100);
  is('dragging with the mouse selects', on(await tiles()), span(a.i, c.i));
  await clear();
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(c.x, c.y, { steps: 5 }); await page.mouse.move(a.x, a.y, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(100);
  is('back on the first photo keeps just that one, and nothing opens', [on(await tiles()), await page.locator('.viewer').count()], [[a.i], 0]);
  await page.keyboard.down('Shift'); await page.mouse.click(c.x, c.y); await page.keyboard.up('Shift');
  is('Shift-click still takes a range', await count(), c.i - a.i + 1);
  await clear();
  await page.mouse.click(a.x, a.y);
  await page.waitForSelector('.viewer');
  console.log('ok   a click opens the photo');
  await ctx.close();
}
await browser.close();
if (errors.length) { failed++; console.log('FAIL page errors: ' + errors.join('; ')); }
if (failed) process.exit(1);
console.log('selecting ok');
