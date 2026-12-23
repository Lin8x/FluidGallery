// The one place that decides the app's layout from the space the window actually has, width and
// height, and keeps it up to date as that space changes. It never asks what kind of device this
// is: a desktop window dragged narrow gets the phone layout, a phone in landscape gets a side
// rail, and so on. Every screen switches at the same sizes because they all read these.
//
// The result is put on <html> as data attributes, which the stylesheets key off:
//   data-w    compact | medium | expanded | wide        (the width class)
//   data-h    tall | short | tiny                       (the height class)
//   data-nav  tabs | rail | sidebar                     (where the main navigation goes)
//   data-shape narrow-tall | medium | wide | very-wide | short-wide | very-short (for tests and people)
//   data-kb   present while the on-screen keyboard is up
// and as CSS variables: --navw (width the navigation takes), --vvh (visible height, keyboard aside).

import { classify } from './breakpoints.js';

export { BREAKPOINTS, NAV_WIDTH, classify } from './breakpoints.js';

const initial = typeof window === 'undefined' ? classify(1280, 800) : classify(innerWidth, innerHeight);
/** The current layout. Read it in components: it is reactive. */
export const layout = $state({ ...initial, keyboard: false, vvh: initial.h });

let started = false;
let stableH = initial.h;
let lastW = initial.w;
const typing = () => {
  const a = document.activeElement;
  return !!a && (a.isContentEditable || (a.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color|file)$/.test(a.type)) || a.tagName === 'TEXTAREA');
};

/** Starts following the window. Call once, before the app is drawn, so the first paint is right. */
export function startLayout() {
  if (started || typeof window === 'undefined') return;
  started = true;
  apply(measure(), true);
  let raf = 0;
  const later = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      apply(measure());
    });
  };
  addEventListener('resize', later);
  visualViewport?.addEventListener('resize', later);
  // Folding, rotating and moving to another screen fire resize too; orientationchange is for old
  // WebViews that fire it alone.
  addEventListener('orientationchange', later);
  // When the keyboard goes away the field loses focus first; measure again then.
  addEventListener('focusout', () => setTimeout(later, 50));
}

function measure() {
  const w = innerWidth;
  const vv = visualViewport;
  const full = innerHeight;
  const visible = vv ? Math.min(full, Math.round(vv.height)) : full;
  // The on-screen keyboard either shrinks the window (Android's adjustResize) or only the
  // visual viewport (iOS, browsers). Either way, while someone types, the width stays put and
  // the height drops a lot: keep the layout picked from the height before, so the screen doesn't
  // jump to another layout under their fingers, and only make room for the keyboard.
  const kbShrink = Math.max(stableH - full, full - visible);
  const keyboard = typing() && Math.abs(w - lastW) < 2 && kbShrink > 120;
  if (!keyboard) stableH = full;
  lastW = w;
  return { w, h: keyboard ? stableH : full, keyboard, vvh: visible };
}

function apply({ w, h, keyboard, vvh }, first = false) {
  const next = classify(w, h);
  const changed = first || next.nav !== layout.nav || next.wc !== layout.wc || next.hc !== layout.hc;
  const anchor = changed && !first ? captureAnchor() : null;
  Object.assign(layout, next, { keyboard, vvh });
  const root = document.documentElement;
  const d = root.dataset;
  d.w = next.wc;
  d.h = next.hc;
  d.nav = next.nav;
  d.shape = next.shape;
  if (keyboard) d.kb = '';
  else delete d.kb;
  root.style.setProperty('--navw', `${next.navw}px`);
  root.style.setProperty('--vvh', `${vvh}px`);
  // The shell animates into its new shape for a moment, so hold the place for that long.
  if (anchor) {
    const end = performance.now() + 400;
    const hold = () => {
      restoreAnchor(anchor);
      if (performance.now() < end) requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
  }
}

// Keeping the place: content reflows when the layout changes (more or fewer columns), which
// would leave the scroll position pointing somewhere else. Remember what was at the top of the
// scrolling area and bring it back to the same spot afterwards.
function scroller() {
  return document.querySelector('main');
}
function captureAnchor() {
  const sc = scroller();
  if (!sc || sc.scrollTop < 8) return null;
  const r = sc.getBoundingClientRect();
  for (const y of [r.top + 24, r.top + 64, r.top + 120]) {
    const el = document.elementFromPoint(r.left + Math.min(60, r.width / 3), y)?.closest('.tile,.card,.row,.grp,section,.memrow,h2,h3,p');
    // The photo grid keeps its own place (Gallery.svelte).
    if (el?.closest('.vgrid')) return null;
    if (el && sc.contains(el)) return { el, off: el.getBoundingClientRect().top - r.top };
  }
  return null;
}
function restoreAnchor({ el, off }) {
  const sc = scroller();
  if (!sc || !el.isConnected) return;
  const now = el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
  sc.scrollTop += now - off;
}
