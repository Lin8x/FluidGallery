// Hidden, locked and encrypted, through the app itself. Run it with scripts/hidden-check.sh.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';

const URL = process.env.FG_URL || 'http://127.0.0.1:8803';
const LIB = process.env.FG_LIB;
const OUT = process.argv[2];
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const PIN = '80264197530864';
const PASS = 'möwen über der düne';

const ctx = await browser.newContext({ viewport: { width: 1200, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => { try { localStorage.setItem('fg-onboarded', '1'); } catch { /* about:blank */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
const shot = async (name) => {
  if (!OUT) return;
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const size = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}-phone.png` });
  await page.setViewportSize(size);
};
const press = (name) => page.getByRole('button', { name, exact: true }).click();
const pad = async (digits) => { await page.waitForSelector('.lock .dots'); await page.keyboard.type(digits); await page.keyboard.press('Enter'); };
const field = async (text) => { await page.fill('.lkform input', text); await page.keyboard.press('Enter'); };
const byName = async (q = '') => Object.fromEntries((await (await page.request.get(`${URL}/api/items?limit=50${q}`)).json()).items.map((i) => [i.name, i.id]));

async function run() {
  const ids = await byName();
  const open = async (id, at) => {
    await page.goto('about:blank');
    await page.goto(`${URL}/#/${at}`);
    await page.locator(`.tile img[src*="/items/${id}/"]`).first().click();
  };

  // Hiding for the first time offers to lock them away.
  await open(ids['photo1.jpg'], 'library');
  await page.locator('.vbar button[title="Hide"]').click();
  await page.waitForSelector('.modal');
  await shot('1-offer');
  await press('Set up');
  await page.waitForSelector('.vault');
  await shot('2-why');
  await press('Continue');
  await pad('1234');
  await page.waitForSelector('.lock h2:has-text("again")');
  await pad('1234');
  await page.waitForSelector('.lkmsg:has-text("first things someone would try")');
  check(true, 'an easy PIN is refused');
  await page.keyboard.type(PIN);
  await shot('3-pin');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.lock h2:has-text("again")');
  await pad(PIN);
  await page.waitForSelector('.vkey code');
  const key = (await page.locator('.vkey code').allTextContents()).join('-');
  check(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/.test(key), 'the recovery key shows');
  check(existsSync(`${LIB}/photo1.jpg`), 'nothing is encrypted before the key is saved');
  await shot('4-key');
  await press('Copy');
  check(await page.evaluate(() => navigator.clipboard.readText()) === key, 'the key can be copied');
  await page.getByLabel('I’ve saved it').check();
  await press('Turn on');
  await page.waitForSelector('.toast:has-text("now encrypted")');
  for (let i = 0; i < 50 && existsSync(`${LIB}/photo1.jpg`); i++) await page.waitForTimeout(100);
  check(!existsSync(`${LIB}/photo1.jpg`) && existsSync(`${LIB}/photo2.jpg`), 'the photo is gone from its folder');

  // A video, hidden now that it's on: no questions, and it plays and seeks from the encrypted file.
  await open(ids['clip.webm'], 'library');
  await page.locator('.vbar button[title="Hide"]').click();
  await page.waitForSelector('.toast:has-text("Hid 1 item")');
  for (let i = 0; i < 50 && existsSync(`${LIB}/clip.webm`); i++) await page.waitForTimeout(100);
  check(!existsSync(`${LIB}/clip.webm`), 'the video is gone from its folder');
  await open(ids['photo1.jpg'], 'hidden');
  await page.waitForFunction(() => document.querySelector('.vstage img:not(.soft)')?.naturalWidth === 1200);
  check(true, 'the photo opens in Hidden');
  await open(ids['clip.webm'], 'hidden');
  await page.waitForFunction(() => document.querySelector('.vstage video')?.readyState >= 2);
  const at = await page.evaluate(() => new Promise((ok) => {
    const v = document.querySelector('.vstage video');
    v.pause();
    v.onseeked = () => ok(v.currentTime);
    v.currentTime = 6;
  }));
  check(Math.abs(at - 6) < 0.2, 'the video plays and seeks');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tile img');
  await shot('5-hidden');

  // Locked again: the PIN opens it, a wrong one doesn't.
  const lock = async () => {
    await page.request.post(`${URL}/api/lock/lock`);
    await page.goto('about:blank');
    await page.goto(`${URL}/#/hidden`);
  };
  await lock();
  await pad('8026419753086');
  await page.waitForSelector('.lkmsg:has-text("Wrong PIN")');
  check(true, 'a wrong PIN is refused');
  await pad(PIN);
  await page.waitForSelector('.tile img');
  check(true, `a ${PIN.length}-digit PIN opens Hidden`);

  // A password instead.
  await page.goto(`${URL}/#/settings/privacy`);
  await press('Change');
  await pad(PIN);
  await press('Password');
  await page.fill('.lkform input', PASS);
  await shot('6-password');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.lock h2:has-text("again")');
  await field(PASS);
  await page.waitForSelector('.toast:has-text("Saved")');
  await shot('7-settings');
  await lock();
  await page.waitForSelector('.lock h2:has-text("password")');
  await shot('8-unlock');
  await field(PASS);
  await page.waitForSelector('.tile img');
  check(true, 'the password opens Hidden');

  // Forgotten.
  await lock();
  await press('Forgot it?');
  await field(key.toLowerCase().replaceAll('-', ' '));
  await page.waitForSelector('.lock .seg');
  await press('PIN');
  await pad('739182');
  await page.waitForSelector('.lock h2:has-text("again")');
  await pad('739182');
  await page.waitForSelector('.tile img');
  check(Object.keys(await byName('&view=hidden')).sort().join() === 'clip.webm,photo1.jpg', 'the recovery key sets a new PIN and everything is there');

  // Back in the library, the same file in the same place.
  await open(ids['photo1.jpg'], 'hidden');
  await page.locator('.vbar button[title="Unhide"]').click();
  await page.waitForSelector('.toast:has-text("back in the library")');
  check(existsSync(`${LIB}/photo1.jpg`), 'unhiding puts the photo back in its folder');
}
try {
  await run();
} catch (e) {
  check(false, e.message);
  if (OUT) await page.screenshot({ path: `${OUT}/failed.png` });
}
await browser.close();
process.exit(failed ? 1 : 0);
