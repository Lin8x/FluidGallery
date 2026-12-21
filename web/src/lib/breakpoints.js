// The named window sizes every screen switches at, and the rule that turns a window's width and
// height into a layout. Plain JavaScript so the layout tests and the mockup can use the same
// rule; lib/layout.svelte.js applies it to the running app.

/** Breakpoints in CSS pixels (dp on Android). Change them here only. */
export const BREAKPOINTS = Object.freeze({
  /** Narrower than this is compact: one pane, bottom navigation. */
  medium: 600,
  /** From here: full sidebar, list and detail side by side. */
  expanded: 1000,
  /** From here (ultrawide monitors, TVs): more panes and columns, text kept at a readable width. */
  wide: 1600,
  /** Narrow and tall windows up to this width still get the phone layout... */
  tallMaxWidth: 840,
  /** ...when they are at least this much taller than wide (9:16 is 1.78; 2:3 is 1.5). */
  tallRatio: 1.5,
  /** Lower than this is short: smaller headers and toolbars, navigation at the side. */
  short: 540,
  /** Lower than this is very short: secondary panels and decorations hide first. */
  tiny: 360,
  /** Width the content needs before a list and its detail sit side by side. */
  twoPane: 880,
});

/** Width the main navigation takes in each mode, in CSS pixels. */
export const NAV_WIDTH = Object.freeze({ tabs: 0, rail: 84, sidebar: 240, sidebarWide: 264 });

/** Works the layout out from a width and height. Pure, so tests and the mockup can use it too. */
export function classify(w, h) {
  const B = BREAKPOINTS;
  const hc = h < B.tiny ? 'tiny' : h < B.short ? 'short' : 'tall';
  const narrowTall = w < B.tallMaxWidth && h / w >= B.tallRatio;
  const wc = w < B.medium || narrowTall ? 'compact' : w < B.expanded ? 'medium' : w < B.wide ? 'expanded' : 'wide';
  // Bottom tabs only where the window is narrow and not lying on its side; a short, wide window
  // keeps its height for the photos and moves the navigation to the side.
  const landscape = w > h * 1.2;
  const nav = wc === 'compact' && !(hc !== 'tall' && landscape) ? 'tabs' : wc === 'compact' || wc === 'medium' ? 'rail' : 'sidebar';
  const navw = nav === 'tabs' ? NAV_WIDTH.tabs : nav === 'rail' ? NAV_WIDTH.rail : wc === 'wide' ? NAV_WIDTH.sidebarWide : NAV_WIDTH.sidebar;
  const shape = hc === 'tiny' ? 'very-short'
    : hc === 'short' && landscape ? 'short-wide'
    : wc === 'compact' ? 'narrow-tall'
    : wc === 'medium' ? 'medium'
    : wc === 'wide' ? 'very-wide' : 'wide';
  return { w, h, wc, hc, nav, navw, shape, panes: w - navw >= B.twoPane ? 2 : 1 };
}
