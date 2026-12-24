// What double-tapping does in the viewer: closer in one or two steps, then back out.

export const MAX_ZOOM = 8;

/**
 * The steps for a picture of `natural` pixels across, shown `w` × `h` in a stage of `sw` × `sh`,
 * on a screen with `dpr` pixels to each of those units. The first step fills the screen, or
 * doubles the picture when it nearly does already. The second goes on towards the picture's own
 * pixels, for those with detail left to show: a 50 megapixel photo gets further in than a 12
 * megapixel one, and a small picture or video has one step.
 */
export function zoomSteps({ natural, w, h, sw, sh, dpr = 1 }) {
  if (!(w > 0 && h > 0)) return [2];
  const fill = Math.max(sw / w, sh / h);
  const first = fill >= 1.3 ? Math.min(fill, 4) : 2;
  const own = natural / (w * dpr); // here one pixel of the picture is one of the screen's
  const second = Math.min(own, first * 2.5, MAX_ZOOM);
  return second > first * 1.4 ? [first, second] : [first];
}
