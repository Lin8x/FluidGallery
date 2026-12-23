# Icons

The sources of FluidGallery's icons. Never resize or edit an exported icon by hand: change the
source and export again.

- `shape.svg`: the rounded square every icon is cut to, the same for all the Fluid apps.
- `concepts/`: the ideas to pick from, shown in [mockups/icons](../../mockups/icons/).

## Drawing one

A 1024 x 1024 SVG with two layers, `<g id="background">` and `<g id="object">`. Draw the
background to the edges and don't cut the corners: the export does that. Keep the object inside
the middle 680 px, front-facing and lit from the top, with a soft shadow. No text. Anything in the
object layer that reaches the edge has to go 256 px past it, because Android moves the layers.

Two files beside it are optional but every shipped icon should have them:

- `<name>.small.svg`: the same two layers without fine detail, for 16 to 32 px.
- `<name>.glyph.svg`: one flat shape in `<g id="object">`, for Android themed icons, iOS tinted
  icons and Linux symbolic icons.

## Exporting

```sh
(cd web && npm ci)
./scripts/icons.sh design/icons/concepts/01-moonlit-print.svg icons-out
```

That writes Android (adaptive layers, round, TV banner), iOS (light, dark, tinted), macOS
(`.icns`), Windows (`.ico` and tiles), Linux (hicolor and symbolic), web (favicon, maskable, Apple
touch) and store files. It needs Google Chrome (`CHROME=/path/to/chrome` to pick one).
