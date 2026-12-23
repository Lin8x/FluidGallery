// App icon check: the picker in Settings switches the icon in the app and on the browser tab and
// remembers it, and every icon loads. Takes screenshots of the picker, and of every icon at its
// real sizes on light, dark and colored backgrounds.
//
//   FG_URL=http://127.0.0.1:8797 node tests/icons.mjs [screenshot folder]
//
// scripts/layout-check.sh runs it after the layout check, on the same server.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { APP_ICONS, DEFAULT_ICON } from '../src/lib/app-icons.js';

const URL = process.env.FG_URL || 'http://127.0.0.1:8797';
const OUT = process.argv[2] || 'layout-shots';
mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (ok, m) => ok || (fails.push(m), console.log(`FAIL ${m}`));

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('fg-onboarded', '1'));
const page = await ctx.newPage();
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));

const open = async () => {
  await page.goto(`${URL}/#/settings/appearance`);
  await page.reload();
  await page.waitForSelector('[role=radiogroup] img');
};
const shown = () =>
  page.evaluate(() => ({
    picked: document.querySelector('[role=radiogroup] [aria-checked=true]')?.textContent.trim(),
    brand: document.querySelector('.brand img').getAttribute('src'),
    tab: document.getElementById('tab-icon').getAttribute('href'),
  }));
const expect = async (id, name, when) => {
  const s = await shown();
  check(s.picked === name && s.brand === `/icons/${id}-small.svg` && s.tab === s.brand, `${when}: wanted ${name}, got ${JSON.stringify(s)}`);
};

await open();
await expect(DEFAULT_ICON, APP_ICONS[0][1], 'at first');
check((await page.locator('[role=radiogroup] button').count()) === APP_ICONS.length, 'the picker should offer every icon');
for (const [id, name] of APP_ICONS.slice(1)) {
  await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() !== 'GET'), page.getByRole('radio', { name }).click()]);
  await expect(id, name, `after picking ${name}`);
}
const last = APP_ICONS.at(-1);
await open();
await expect(...last, 'after reloading');
for (const [shape, width, height] of [['wide', 1280, 900], ['phone', 390, 844]]) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => document.querySelector('[role=radiogroup]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/app-icon-picker-${shape}.png` });
}
await page.getByRole('radio', { name: APP_ICONS[0][1] }).click();
await expect(DEFAULT_ICON, APP_ICONS[0][1], 'back to the default');

// Every icon at its real sizes. An image that doesn't load has no width.
await page.setViewportSize({ width: 1500, height: 1000 });
const files = ['/icon.svg', '/favicon.ico', '/apple-touch-icon.png', '/icons/pwa-192.png', '/icons/pwa-512.png', '/icons/maskable-192.png', '/icons/maskable-512.png', '/icons/monochrome-512.png'];
const broken = await page.evaluate(async ([ids, files]) => {
  const row = ids.map((id) => [128, 64, 48, 32, 24, 16].map((s) => `<img src="/icons/${id}${s <= 32 ? '-small' : ''}.svg" width="${s}" height="${s}">`).join(' '));
  document.body.innerHTML = ['#fff', '#17181c', '#1f8a6f', '#e8b23c'].map((c) => `<div style="background:${c};padding:12px;display:flex;flex-wrap:wrap;gap:14px 34px">${row.map((r) => `<span>${r}</span>`).join('')}</div>`).join('') + `<div style="background:#7a8296;padding:12px">${files.map((f) => `<img src="${f}" height="96">`).join(' ')}</div>`;
  const all = [...document.images];
  await Promise.all(all.map((i) => i.decode().catch(() => {})));
  return all.filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src'));
}, [APP_ICONS.map(([id]) => id), files]);
check(!broken.length, `icons that don't load: ${broken}`);
await page.screenshot({ path: `${OUT}/app-icons-real-sizes.png`, fullPage: true });

await browser.close();
if (fails.length) process.exit(1);
console.log('ok   app icon picker, and every icon at its real sizes');
