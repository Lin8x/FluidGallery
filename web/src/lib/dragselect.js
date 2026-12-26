// Selecting photos by dragging over them, as phone galleries do.
//
// Touch: hold a photo, then drag to take in more without lifting the finger. While selecting,
// a sideways swipe over the photos starts it too, without holding; up and down still scrolls.
// Mouse: press on a photo and drag to another one.
// Near the top or bottom of the screen the grid scrolls by itself, faster closer to the edge.

const HOLD = 400; // ms until a held photo is selected
const SLOP = 10; // px a finger may wander and still be holding
const EDGE = 90; // px from the edge where scrolling starts
const FAST = 1800; // px a second at the very edge

/**
 * o.main(): the scrolling element; o.selecting(): is something being selected already;
 * o.at(x, y, near): the index of the photo at a point on screen (the nearest one);
 * o.start(i), o.move(i), o.end(held): the drag itself. `held` when it was a hold.
 */
export function dragSelect(node, o) {
  let g = null; // the press: { x, y, x0, y0, i, on, held, target, touch }
  let timer = 0;
  let raf = 0;
  let last = 0;

  function begin(held) {
    clearTimeout(timer);
    g.on = true;
    g.held = held;
    // Where the drag began: holding a photo near an edge must not scroll by itself.
    g.y0 = g.y;
    o.start(g.i);
    if (held) navigator.vibrate?.(12);
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    const dt = Math.min(50, now - last) / 1000;
    last = now;
    const main = o.main();
    if (!g?.on || !main) return;
    const r = main.getBoundingClientRect();
    const bar = document.querySelector('.selbar')?.getBoundingClientRect();
    const top = Math.max(0, r.top) + EDGE;
    const bottom = Math.min(innerHeight, r.bottom, bar?.top ?? Infinity) - EDGE;
    let v = 0;
    if (g.y < top && g.y < g.y0 - SLOP) v = -Math.min(1, (top - g.y) / EDGE);
    else if (g.y > bottom && g.y > g.y0 + SLOP) v = Math.min(1, (g.y - bottom) / EDGE);
    if (v) {
      // At least a pixel, or slow scrolling is rounded away.
      const by = Math.sign(v) * Math.max(1, v * v * FAST * dt);
      main.scrollTop += by;
      o.move(o.at(g.x, g.y));
    }
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    const was = g;
    g = null;
    if (was?.touch) {
      was.target.removeEventListener('touchmove', tmove);
      was.target.removeEventListener('touchend', tend);
      was.target.removeEventListener('touchcancel', tend);
    }
    removeEventListener('mousemove', mmove);
    removeEventListener('mouseup', mup);
    if (was?.on) o.end(was.held);
    return !!was?.on;
  }

  // ---------- touch ----------
  function tstart(e) {
    if (g?.on) return; // another finger while dragging changes nothing
    if (g) stop();
    if (e.touches.length !== 1 || !e.target.closest('.tile')) return;
    const t = e.touches[0];
    g = { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, id: t.identifier, target: e.target, touch: true };
    g.i = o.at(g.x, g.y);
    // On the photo itself: once it's scrolled out of the page, its events reach nothing else.
    e.target.addEventListener('touchmove', tmove, { passive: false });
    e.target.addEventListener('touchend', tend);
    e.target.addEventListener('touchcancel', tend);
    timer = setTimeout(() => begin(true), HOLD);
  }
  function tmove(e) {
    const t = g && [...e.touches].find((x) => x.identifier === g.id);
    if (!t) return;
    g.x = t.clientX;
    g.y = t.clientY;
    if (!g.on) {
      const dx = Math.abs(g.x - g.x0), dy = Math.abs(g.y - g.y0);
      if (Math.hypot(dx, dy) < SLOP) return;
      if (e.touches.length > 1 || !o.selecting() || dx <= dy) return void stop();
      begin(false);
    }
    if (e.cancelable) e.preventDefault(); // no scrolling meanwhile
    o.move(o.at(g.x, g.y));
  }
  function tend(e) {
    if (!g || [...e.touches].some((x) => x.identifier === g.id)) return;
    // No click after a drag: it would select or open the photo under the finger.
    if (stop() && e.cancelable) e.preventDefault();
  }
  // Holding a photo opens the browser's own menu, which ends the touch.
  const menu = (e) => { if (g?.touch) e.preventDefault(); };
  // Browsers only let a drag stop the scrolling if they know of it before the finger lands.
  const known = () => {};

  // ---------- mouse ----------
  function mdown(e) {
    if (g || e.button !== 0 || e.shiftKey || !e.target.closest('.tile')) return;
    g = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    g.i = o.at(g.x, g.y);
    addEventListener('mousemove', mmove);
    addEventListener('mouseup', mup);
  }
  function mmove(e) {
    if (!e.buttons) return void stop();
    g.x = e.clientX;
    g.y = e.clientY;
    const i = o.at(g.x, g.y);
    if (!g.on) {
      if (i === g.i || Math.hypot(g.x - g.x0, g.y - g.y0) < SLOP) return;
      begin(false);
    }
    o.move(i);
  }
  function mup() {
    if (!stop()) return;
    const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, { capture: true }));
  }

  node.addEventListener('touchstart', tstart, { passive: true });
  node.addEventListener('touchmove', known, { passive: false });
  node.addEventListener('contextmenu', menu);
  node.addEventListener('mousedown', mdown);
  return {
    stop,
    destroy() {
      stop();
      node.removeEventListener('touchstart', tstart);
      node.removeEventListener('touchmove', known);
      node.removeEventListener('contextmenu', menu);
      node.removeEventListener('mousedown', mdown);
    },
  };
}
