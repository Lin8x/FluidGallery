// Layout check: opens the app at every window shape, takes a screenshot of each main screen,
// and fails if the layout is wrong for the shape, anything sticks out sideways, the content
// loses most of the height, or resizing loses the open screen, the scroll position, a selection
// or text being typed.
//
//   FG_URL=http://127.0.0.1:8797 node tests/layout.mjs [screenshot folder]
//
// Needs a running server with a few dozen photos (scripts/layout-check.sh sets one up) and
// Google Chrome or Chromium (CHROME=/path/to/chrome to pick one).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { classify } from '../src/lib/breakpoints.js';

const URL = process.env.FG_URL || 'http://127.0.0.1:8797';
const OUT = process.argv[2] || 'layout-shots';
mkdirSync(OUT, { recursive: true });

// The shapes in the request, plus a desktop window dragged narrow.
const SHAPES = [
  ['narrow-tall', 390, 844, 'tabs'],
  ['narrow-window', 560, 900, 'tabs'],
  ['medium', 820, 1180, 'rail'],
  ['wide', 1440, 900, 'sidebar'],
  ['very-wide', 2560, 1080, 'sidebar'],
  ['short-wide', 844, 390, 'rail'],
  ['very-short', 1280, 340, 'sidebar'],
];
const ROUTES = ['library', 'albums', 'search', 'settings', 'settings/privacy', 'backups', 'devices', 'about'];

const fails = [];
const fail = (m) => {
  fails.push(m);
  console.log(`FAIL ${m}`);
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('fg-onboarded', '1'));
const page = await ctx.newPage();
page.on('pageerror', (e) => fail(`page error: ${e.message}`));

async function settle() {
  await page.waitForTimeout(450);
}
async function inspect() {
  return page.evaluate(() => {
    const d = document.documentElement.dataset;
    const vis = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight ? r.toJSON() : null;
    };
    const main = document.querySelector('main');
    const top = document.querySelector('header.top');
    return {
      shape: d.shape, nav: d.nav, w: d.w, h: d.h,
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      mainOverflow: main ? main.scrollWidth - main.clientWidth : 0,
      topOverflow: top ? top.scrollWidth - top.clientWidth : 0,
      mainH: main ? main.getBoundingClientRect().height : 0,
      vh: innerHeight,
      tabs: vis('nav.tabs'), side: vis('nav.side'),
    };
  });
}

for (const [name, w, h, nav] of SHAPES) {
  const want = classify(w, h);
  await page.setViewportSize({ width: w, height: h });
  for (const route of ROUTES) {
    await page.goto(`${URL}/#/${route}`);
    await page.waitForSelector('.shell');
    await settle();
    const s = await inspect();
    const at = `${name} ${w}x${h} #/${route}`;
    if (s.nav !== nav) fail(`${at}: navigation is ${s.nav}, wanted ${nav}`);
    if (s.shape !== want.shape) fail(`${at}: shape is ${s.shape}, wanted ${want.shape}`);
    if (nav === 'tabs' && (!s.tabs || s.side)) fail(`${at}: bottom tabs should show and the menu should be a closed drawer`);
    if (nav !== 'tabs' && (s.tabs || !s.side)) fail(`${at}: the ${nav} should show and the bottom tabs should not`);
    if (s.docOverflow > 1) fail(`${at}: page is ${s.docOverflow}px wider than the window`);
    if (s.mainOverflow > 1) fail(`${at}: content is ${s.mainOverflow}px wider than its area`);
    if (s.topOverflow > 1) fail(`${at}: top bar is ${s.topOverflow}px too wide`);
    if (s.mainH < s.vh * (h < 360 ? 0.7 : 0.6)) fail(`${at}: content only gets ${Math.round(s.mainH)} of ${s.vh}px`);
    await page.screenshot({ path: `${OUT}/${name}-${route.replace('/', '-')}.png` });
  }
  console.log(`ok   ${name} ${w}x${h}: ${nav}`);
}

// Dragging the window from full screen down to phone size and back keeps everything.
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${URL}/#/library`);
await page.waitForSelector('.tile');
await settle();
await page.evaluate(() => document.querySelector('main').scrollTo(0, 600));
await page.fill('#q', 'IMG_1');
await settle();
const before = await page.evaluate(() => ({ top: document.querySelector('main').scrollTop, hash: location.hash }));
const SWEEP = [[1440, 900], [1100, 800], [900, 900], [700, 900], [390, 844], [844, 390], [1280, 340], [2560, 1080], [1440, 900]];
for (const [w, h] of SWEEP) {
  await page.setViewportSize({ width: w, height: h });
  await settle();
  const s = await page.evaluate(() => ({ hash: location.hash, q: document.getElementById('q')?.value, top: document.querySelector('main').scrollTop, ov: document.documentElement.scrollWidth - innerWidth }));
  const at = `resize to ${w}x${h}`;
  if (s.hash !== before.hash) fail(`${at}: moved from ${before.hash} to ${s.hash}`);
  if (s.q !== 'IMG_1') fail(`${at}: lost the text being typed (${s.q})`);
  if (s.top < 100) fail(`${at}: scrolled back to the top (${s.top})`);
  if (s.ov > 1) fail(`${at}: page is wider than the window`);
}
console.log('ok   resize sweep keeps the screen, the scroll position and the typed search');

// The viewer and Settings' open page stay open through a resize.
await page.goto(`${URL}/#/library`);
await page.waitForSelector('.tile');
await page.locator('.tile').first().click();
await page.waitForSelector('.viewer');
for (const [w, h] of SWEEP) {
  await page.setViewportSize({ width: w, height: h });
  await settle();
  if (!(await page.$('.viewer'))) fail(`viewer closed when resized to ${w}x${h}`);
}
await page.screenshot({ path: `${OUT}/viewer-after-sweep.png` });
await page.keyboard.press('Escape');
await page.goto(`${URL}/#/settings/privacy`);
await page.setViewportSize({ width: 1440, height: 900 });
await settle();
if (!(await page.$('.split'))) fail('settings: list and detail should sit side by side at 1440x900');
await page.setViewportSize({ width: 390, height: 844 });
await settle();
if (await page.$('.split')) fail('settings: one pane at phone size');
if (!(await page.getByText('Privacy and security').first().isVisible())) fail('settings: the open page was lost at phone size');
console.log('ok   viewer and settings keep their place');

await browser.close();
if (fails.length) {
  console.log(`\n${fails.length} layout problem(s)`);
  process.exit(1);
}
console.log(`\nAll layout checks passed. Screenshots in ${OUT}/`);
