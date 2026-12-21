# Layout: one app for every window shape

FluidGallery picks its layout from the space the window actually has, width and height, and
updates it live while the window is resized, rotated, folded or split. It never asks whether it
runs on a phone or a desktop: a desktop window dragged narrow gets the phone layout, and a phone
in landscape gets a side rail. Every platform (Linux and Windows through Tauri, Android, the
server's web app and the PWA) uses the same Svelte app, so this is the one layout system for all.

## Where the sizes live

`web/src/lib/breakpoints.js` names every size and holds the rule (`classify(width, height)`).
`web/src/lib/layout.svelte.js` applies it to the running app before the first paint and on every
resize, and writes the result on `<html>`:

| Attribute | Values | Used for |
| --- | --- | --- |
| `data-w` | `compact` < 600, or narrow and tall (under 840 wide and at least 1.5 times taller than wide) · `medium` < 1000 · `expanded` < 1600 · `wide` | content: columns, panes, single-pane screens, editor arrangement |
| `data-h` | `tall` · `short` < 540 · `tiny` < 360 | header and toolbar size, what hides first |
| `data-nav` | `tabs` · `rail` · `sidebar` | where the main navigation goes |
| `data-shape` | `narrow-tall` · `medium` · `wide` · `very-wide` · `short-wide` · `very-short` | tests and the mockup |
| `data-kb` | present while the on-screen keyboard is up | bottom bars step aside, dialogs fit above it |

It also sets `--navw` (the width the navigation takes) and `--vvh` (the visible height above the
keyboard). Stylesheets use `:where(:root[data-w=compact]) { … }` blocks, never their own pixel
breakpoints, so every screen switches at the same sizes. Components read `layout` from
`layout.svelte.js` when they need to change what they draw (Settings shows its list and the open
page side by side when `layout.panes >= 2`).

## Each shape

| Shape | Example | Layout |
| --- | --- | --- |
| Narrow and tall | phone in portrait, a narrow window, Slide Over, folded foldable | one pane, bottom tabs with More for the full menu, larger touch targets |
| Medium | small tablet, unfolded foldable, half a screen | side rail with every menu item, list and detail side by side where they fit |
| Wide | laptop, desktop, tablet in landscape | full sidebar, list and detail side by side, more columns |
| Very wide | ultrawide monitor, TV | wider sidebar, more columns of photos, text pages kept at a readable width |
| Short and wide | phone in landscape, short or docked window | navigation at the side, smaller header that tucks away while scrolling down |
| Very short | top or bottom half of a split screen | memories row, year scrubber and other extras hide first; everything else stays and scrolls |

Every layout has every feature; only the arrangement changes.

## Switching smoothly

The layout changes in place: nothing is reloaded or drawn again, so the open screen, the
selection, the open photo or editor and anything being typed stay as they were. The scrolling
area keeps whatever was at its top in the same spot while the content reflows. The shell glides
into its new shape, or switches at once when Reduce motion is on. While the on-screen keyboard
is up, the layout keeps the height it had before, so typing never flips the screen to another
layout.

## Checking it

- `./scripts/layout-check.sh [folder]` starts a server on a generated library and opens the app
  at every shape (plus a desktop window dragged narrow), screenshots each main screen, then drags
  the window from full screen to phone size and back. It fails if the navigation is wrong for the
  shape, anything sticks out sideways, the content loses most of the height, or the resize loses
  the open screen, the scroll position, the open photo or the typed text. CI runs it and keeps the
  screenshots as the `layout-screenshots` artifact.
- The mockup's strip has a window-shape switch (Fit window, Narrow tall, Medium, Wide, Very wide,
  Short wide, Very short) that uses the same rule.
