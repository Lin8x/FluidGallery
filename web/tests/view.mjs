// "Save this view": what's saved has to match what was on screen, at the original's resolution.
//
//   FG_URL=http://127.0.0.1:8801 node tests/view.mjs [screenshot folder]
//
// Needs the library scripts/view-check.sh makes, and Google Chrome or Chromium
// (CHROME=/path/to/chrome to pick one).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const URL = process.env.FG_URL || 'http://127.0.0.1:8801';
const OUT = process.argv[2];
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

async function open(opt) {
  const ctx = await browser.newContext(opt);
  await ctx.addInitScript(() => { try { localStorage.setItem('fg-onboarded', '1'); } catch { /* about:blank */ } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
  return page;
}
const items = async (page, q = '') => (await (await page.request.get(`${URL}/api/items?limit=100${q}`)).json()).items;
async function show(page, name, q = '', at = 'library') {
  const it = (await items(page, q)).find((x) => x.name === name);
  await page.goto('about:blank');
  await page.goto(`${URL}/#/${at}`);
  await page.locator(`.tile img[src*="/items/${it.id}/"]`).first().click();
  await page.waitForSelector(it.kind === 'video' ? '.vstage video' : '.vstage img:not(.soft)');
  if (it.kind !== 'video') await page.waitForFunction(() => !document.querySelector('.vstage img.soft'));
  return it;
}
/** Presses the button (or key) and answers the new item. */
async function save(page, press, q = '') {
  const before = new Set((await items(page, q)).map((x) => x.id));
  await press();
  await page.waitForSelector('.toast:has-text("Saved as a new photo")', { timeout: 30000 });
  return (await items(page, q)).find((x) => !before.has(x.id));
}
/** How far the saved photo is from the photo's part of a screenshot, 0 to 255. */
async function difference(page, shot, id) {
  return page.evaluate(async ([a, b]) => {
    const px = async (src) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const g = c.getContext('2d');
      // Down in halves, so both are averaged the same way.
      let s = i, w = i.naturalWidth, h = i.naturalHeight;
      while (w > 192 && h > 192) {
        const n = document.createElement('canvas');
        n.width = w = w >> 1;
        n.height = h = h >> 1;
        n.getContext('2d').drawImage(s, 0, 0, w, h);
        s = n;
      }
      g.drawImage(s, 0, 0, 96, 96);
      return g.getImageData(0, 0, 96, 96).data;
    };
    const [p, q] = [await px(a), await px(b)];
    let d = 0;
    for (let i = 0; i < p.length; i++) if (i % 4 !== 3) d += Math.abs(p[i] - q[i]);
    return d / (96 * 96 * 3);
  }, [`data:image/png;base64,${shot.toString('base64')}`, `/api/items/${id}/file`]);
}
/** A screenshot of the photo on screen without the buttons over it. */
async function shoot(page) {
  await page.waitForTimeout(150);
  const css = await page.addStyleTag({ content: '.vstage button,.toasts,.vflash{visibility:hidden!important}' });
  const clip = await page.evaluate(() => {
    const s = document.querySelector('.vstage').getBoundingClientRect(), i = document.querySelector('.vstage img:not(.soft)').getBoundingClientRect();
    const x = Math.max(s.left, i.left), y = Math.max(s.top, i.top);
    return { x, y, width: Math.min(s.right, i.right) - x, height: Math.min(s.bottom, i.bottom) - y };
  });
  const png = await page.screenshot({ clip });
  await css.evaluate((e) => e.remove());
  return png;
}
const pic = (page, name) => (OUT ? page.screenshot({ path: `${OUT}/${name}.png` }) : null);

// ---------- a large window, with the wheel ----------
{
  const page = await open({ viewport: { width: 1280, height: 800 } });
  for (const [name, W] of [['big.jpg', 6000], ['turned.jpg', 3000]]) {
    const src = await show(page, name);
    check(!(await page.$('.saveview')), `${name}: no button before zooming in`);
    await page.mouse.move(420, 300);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
    await page.mouse.move(700, 420);
    await page.mouse.down();
    await page.mouse.move(640, 380, { steps: 4 });
    await page.mouse.up();
    const shot = await shoot(page);
    if (name === 'big.jpg') await pic(page, 'view-desktop');
    const got = await save(page, () => page.click('.saveview'));
    const d = await difference(page, shot, got.id);
    check(d < 6, `${name}: saved photo matches the screen (off by ${d.toFixed(1)} of 255)`);
    if (name === 'big.jpg') {
      // Zoomed 2.3 times, the view is wider than 2560 pixels of the original: saved pixel for pixel.
      const want = await page.evaluate((w) => {
        const s = document.querySelector('.vstage').getBoundingClientRect(), i = document.querySelector('.vstage img:not(.soft)').getBoundingClientRect();
        return ((Math.min(s.right, i.right) - Math.max(s.left, i.left)) / i.width) * w;
      }, W);
      check(Math.abs(got.width - want) <= 2, `${name}: ${got.width} × ${got.height}, the original's own pixels (${Math.round(want)} across)`);
    }
    check(got.name === name.replace('.jpg', ' (view).jpg'), `${name}: named ${got.name}`);
    check(Math.abs(got.taken - src.taken) < 2, `${name}: keeps the date`);
    await page.click('.toast button');
    await page.waitForFunction((n) => document.querySelector('.vt small').textContent.includes(n), got.name);
    check(true, `${name}: View opens it`);
  }

  await show(page, 'small.jpg');
  await page.mouse.move(640, 400);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -100);
  const shot = await shoot(page);
  const got = await save(page, () => page.keyboard.press('s'));
  const d = await difference(page, shot, got.id);
  check(d < 6, `small.jpg: enlarged photo matches the screen (off by ${d.toFixed(1)} of 255)`);
  check(Math.max(got.width, got.height) > 1000, `small.jpg: enlarged to ${got.width} × ${got.height}`);

  // Dragging can't lose the photo.
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 3 });
  await page.mouse.up();
  const lost = await page.evaluate(() => {
    const s = document.querySelector('.vstage').getBoundingClientRect(), i = document.querySelector('.vstage img:not(.soft)').getBoundingClientRect();
    return (i.width >= s.width && i.right < s.right - 1) || (i.height >= s.height && i.bottom < s.bottom - 1);
  });
  check(!lost, 'a zoomed photo stays on screen when dragged away');

  // A video frame.
  await show(page, 'clip.webm');
  await page.waitForSelector('.vctl button[title^="Save this frame"]:not([disabled])');
  await page.evaluate(() => document.querySelector('video').pause());
  await pic(page, 'view-video');
  const fr = await save(page, () => page.click('.vctl button[title^="Save this frame"]'));
  check(fr.kind === 'photo' && fr.width === 2560 && fr.height === 1440, `clip.webm: frame saved at ${fr.width} × ${fr.height}`);

  // The player bar has what the browser's own had.
  const vid = (f) => page.evaluate(f);
  await page.locator('.volume').fill('0.4');
  check(await vid(() => Math.abs(document.querySelector('video').volume - 0.4) < 0.01), 'clip.webm: the volume slider sets the volume');
  await page.click('.vctl button[aria-label="Mute"]');
  check(await vid(() => document.querySelector('video').muted), 'clip.webm: mute');
  await page.click('.vctl button[aria-label="Sound on"]');
  await page.locator('.seekbar input[aria-label="Position"]').fill('1');
  const t1 = await vid(() => document.querySelector('video').currentTime);
  await page.keyboard.press('ArrowRight');
  const t2 = await vid(() => document.querySelector('video').currentTime);
  check(Math.abs(t1 - 1) < 0.1 && t2 > t1, `clip.webm: the position slider seeks, and so do the arrow keys on it (${t1.toFixed(2)} to ${t2.toFixed(2)})`);
  const pip = await vid(() => document.pictureInPictureEnabled);
  check(!pip || (await page.locator('.vctl button[aria-label="Picture in picture"]').count()) === 1, `clip.webm: picture-in-picture button${pip ? '' : ' (this browser has none)'}`);
  await vid(() => { const v = document.querySelector('video'); return v.play(); });
  await page.click('.vctl button[aria-label="Full screen"]');
  await page.waitForSelector('.viewer.full.idle', { timeout: 6000 });
  await page.waitForTimeout(300);
  await pic(page, 'view-video-full');
  const whole = await vid(() => { const s = document.querySelector('.vstage').getBoundingClientRect(); return s.height >= innerHeight - 1 && getComputedStyle(document.querySelector('.vbar')).opacity === '0'; });
  check(whole, 'clip.webm: full screen shows the video alone');
  await page.mouse.move(500, 300);
  await page.mouse.move(520, 320);
  check(!(await page.$('.viewer.idle')), 'clip.webm: moving the mouse brings the bars back');
  await page.waitForTimeout(300);
  await pic(page, 'view-video-full-bars');
  await page.click('.vctl button[aria-label="Leave full screen"]');
  await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.viewer.full'));

  // A hidden photo's view is hidden too.
  const secret = (await items(page)).find((x) => x.name === 'secret.jpg');
  await page.request.patch(`${URL}/api/items`, { data: { ids: [secret.id], hidden: true } });
  await show(page, 'secret.jpg', '&view=hidden', 'hidden');
  await page.mouse.move(640, 400);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
  await save(page, () => page.click('.saveview'), '&view=hidden');
  check(!(await items(page)).some((x) => x.name.startsWith('secret')), 'secret.jpg: its saved view is hidden too');
  await page.context().close();
}

// ---------- a phone, with two fingers, and with larger text ----------
for (const size of ['', 'larger']) {
  const page = await open({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await page.request.put(`${URL}/api/settings`, { data: { text_size: size } });
  const at = size ? 'phone, larger text' : 'phone';
  await show(page, 'big.jpg');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[180, 420], [230, 480]]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[180 - i * 12, 420 - i * 14], [230 + i * 12, 480 + i * 14]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(200);
  const s = await page.evaluate(() => ({ page: visualViewport.scale, zoom: +document.querySelector('.vstage img:not(.soft)').style.transform.match(/scale\((.+)\)/)[1] }));
  check(s.page === 1 && s.zoom > 3, `${at}: pinching zooms the photo (${s.zoom.toFixed(1)}×), not the page`);
  const b = await page.locator('.saveview').boundingBox();
  check(b && b.x >= 0 && b.x + b.width <= 412 && b.y + b.height <= 915 && b.height >= 44, `${at}: the button fits the screen`);
  const shot = await shoot(page);
  await pic(page, size ? 'view-phone-larger' : 'view-phone');
  const got = await save(page, () => page.tap('.saveview'));
  const d = await difference(page, shot, got.id);
  check(d < 6, `${at}: saved photo matches the screen (off by ${d.toFixed(1)} of 255), ${got.width} × ${got.height}`);
  if (!size) await pic(page, 'view-phone-saved');
  await show(page, 'clip.webm');
  await page.waitForSelector('.vctl button[title^="Save this frame"]:not([disabled])');
  await pic(page, size ? 'view-phone-video-larger' : 'view-phone-video');
  // Holding a side plays faster until let go; the middle doesn't.
  const rate = () => page.evaluate(() => document.querySelector('.vstage video').playbackRate);
  const box = await page.locator('.vstage').boundingBox();
  const [vy, side, middle] = [box.y + box.height / 2, box.x + box.width * 0.9, box.x + box.width / 2];
  const holdAt = async (x) => { await touch('touchStart', [[x, vy]]); await page.waitForTimeout(500); const r = await rate(); await touch('touchEnd', []); return r; };
  const wait = (ms) => page.waitForTimeout(ms);
  check((await holdAt(side)) === 2 && (await rate()) === 1, `${at}: holding the right side plays at 2×, letting go at 1×`);
  check((await holdAt(box.x + 20)) === 2, `${at}: so does the left side`);
  check((await holdAt(middle)) === 1, `${at}: but not the middle`);
  if (!size) {
    await touch('touchStart', [[side, vy]]);
    await wait(500);
    await pic(page, 'view-phone-hold');
    await touch('touchEnd', []);
    const tapAt = async (n) => { for (let i = 0; i < n; i++) { await touch('touchStart', [[middle, vy]]); await touch('touchEnd', []); await wait(60); } await wait(500); };
    const state = () => page.evaluate(() => { const v = document.querySelector('.vstage video'); return { paused: v.paused, zoom: +v.style.transform.match(/scale\((.+)\)/)[1] }; });
    await page.evaluate(() => { const v = document.querySelector('.vstage video'); return v.play(); });
    await tapAt(1);
    const one = await state();
    check(one.paused && one.zoom === 1, `${at}: a tap pauses the video`);
    await tapAt(2);
    const two = await state();
    check(two.paused && two.zoom > 1.9, `${at}: a double-tap zooms it (${two.zoom.toFixed(1)}×) and leaves it paused`);
    await pic(page, 'view-phone-video-zoomed');
    const part = await save(page, () => page.tap('.vctl button[title^="Save this frame"]'));
    check(part.width < part.height, `${at}: the saved frame is the part on screen (${part.width} × ${part.height})`);
    await page.request.put(`${URL}/api/settings`, { data: { hold_speed: 0 } });
    await show(page, 'clip.webm');
    await wait(300);
    check((await holdAt(side)) === 1, `${at}: turned off in Settings, holding does nothing`);
    await page.request.put(`${URL}/api/settings`, { data: { hold_speed: 2 } });
    // Videos start over at the end, unless that's turned off in Settings.
    const nearEnd = async () => {
      await page.waitForSelector('.vctl button[title^="Save this frame"]:not([disabled])');
      await page.evaluate(() => {
        const v = document.querySelector('.vstage video');
        window.ended = false;
        v.addEventListener('ended', () => (window.ended = true));
        v.currentTime = v.duration - 0.4;
        return v.play();
      });
      await wait(1400);
      return page.evaluate(() => { const v = document.querySelector('.vstage video'); return { ended: window.ended, paused: v.paused, t: v.currentTime, left: v.duration - v.currentTime }; });
    };
    await show(page, 'clip.webm');
    const around = await nearEnd();
    check(!around.ended && !around.paused && around.t < 2, `${at}: a video starts over at the end (at ${around.t.toFixed(1)} s)`);
    await page.evaluate(() => document.querySelector('.vstage video').pause());
    await wait(100);
    await page.evaluate(() => { const v = document.querySelector('.vstage video'); v.currentTime = v.duration; });
    await wait(400);
    const last = await page.evaluate(() => { const v = document.querySelector('.vstage video'); return v.duration - v.currentTime; });
    check(last < 0.1, `${at}: paused, going to the last frame stays there`);
    await page.tap('.vctl button[aria-label="Play"]');
    await wait(500);
    const again = await page.evaluate(() => { const v = document.querySelector('.vstage video'); return { paused: v.paused, t: v.currentTime }; });
    check(!again.paused && again.t < 2, `${at}: and Play goes on from the start`);
    await page.goto('about:blank');
    await page.goto(`${URL}/#/settings/library`);
    const loopSwitch = page.getByLabel('Loop videos');
    check(await loopSwitch.isChecked(), `${at}: Loop videos is on to begin with`);
    const put = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await loopSwitch.click();
    await put;
    await show(page, 'clip.webm');
    const once = await nearEnd();
    check(once.ended && once.left < 0.1, `${at}: turned off in Settings, it stops at the end`);
    await page.request.put(`${URL}/api/settings`, { data: { loop_videos: true } });
    // Photos: two steps when there's detail for it, one when there isn't, then back.
    for (const [name, want] of [['big.jpg', 2], ['small.jpg', 1]]) {
      await show(page, name);
      const seen = [];
      for (let i = 0; i < 3; i++) {
        await tapAt(2);
        seen.push(await page.evaluate(() => +document.querySelector('.vstage img:not(.soft)').style.transform.match(/scale\((.+)\)/)[1]));
      }
      check(seen.indexOf(1) === want, `${at}: ${name} double-taps through ${seen.map((z) => z.toFixed(1)).join(', ')}`);
    }
    await page.goto('about:blank');
    await page.goto(`${URL}/#/settings/library`);
    await page.getByText('Hold to speed up').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await wait(200);
    await pic(page, 'view-phone-setting');
    await show(page, 'clip.webm');
  }
  const cut = await page.evaluate(() => [...document.querySelectorAll('.vctl button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).length);
  const over = await page.evaluate(() => [...document.querySelectorAll('.vctl')].some((bar) => {
    const r = [...bar.querySelectorAll('button,input,.tc')].map((e) => e.getBoundingClientRect());
    return r.some((p, i) => r.some((q, j) => j > i && p.right - q.left > 1 && q.right - p.left > 1 && p.bottom - q.top > 1 && q.bottom - p.top > 1)) || [...bar.querySelectorAll('.seg button')].some((b) => b.scrollWidth > b.clientWidth + 1);
  }));
  check(!over, `${at}: nothing in the video bar overlaps`);
  check(cut === 0, `${at}: every video button fits the screen (${cut} cut off)`);
  await page.context().close();
}

await browser.close();
if (failed) {
  console.log(`\n${failed} problem(s)`);
  process.exit(1);
}
console.log('\nSave this view ok');
