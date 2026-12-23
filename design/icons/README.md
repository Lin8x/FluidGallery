# Icons

The sources of FluidGallery's icons. Never resize or edit an exported icon by hand: change the
source and export again.

- `shape.svg`: the rounded square every icon is cut to, the same for all the Fluid apps.
- `app/icon.svg`: the app icon, in two layers, `<g id="background">` and `<g id="object">`.
- `app/icon.small.svg`: the same layers without fine detail, for 16 to 32 px.
- `app/icon.glyph.svg`: one flat shape, for Android themed icons, iOS tinted icons and Linux
  symbolic icons.
- `app/variants.json`: the icons to choose from in Settings, the default one first. Each recolors
  the gradients of `icon.svg` by id, and can hide parts of it.
- `concepts/`: the 12 ideas the app icon was picked from, shown in
  [mockups/icons](../../mockups/icons/).

## Drawing

Each source is 1024 x 1024. Draw the background to the edges and don't cut the corners: the export
does that. Keep the object inside the middle 680 px, front-facing and lit from the top, with a soft
shadow. No text.

## Exporting

```sh
(cd web && npm ci)
./scripts/icons.sh
```

It needs Google Chrome (`CHROME=/path/to/chrome` to pick one). What the apps use is written where
they use it, and is committed: `web/public`, `crates/fg-desktop/icons`,
`crates/fg-desktop/android/res` and `docs/images`. The rest goes to `icons-out/`: iOS (light, dark,
tinted), macOS (`.icns`), Windows tiles, every Linux size and the store art, ready for when those
apps or listings exist.

A new variant also needs its id in `ICONS` in `crates/fg-desktop/src/lib.rs` and
`crates/fg-desktop/android/GalleryActivity.kt`. A test and the Android build fail if it's missing.
`scripts/layout-check.sh` checks the picker and takes pictures of every icon at its real sizes.
