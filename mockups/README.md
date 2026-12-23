# Mockups

Every new or reworked screen gets a clickable mockup first, and is built only once the mockup is
approved. The mockup is a reference, never app code, and is never shipped. Each one lives in its own folder:

```
mockups/<name>/
  index.html       the clickable mockup (open it in a browser)
  styles.css       its stylesheet
  app.js           its script
  screenshots/     what it looks like (optional)
  mockup.json      where it's published, whether it's approved, and what code it stands for
```

`mockup.json`:

| Field | Meaning |
| --- | --- |
| `artifact` | Link to the published mockup (empty if it has none) |
| `status` | `draft`, `approved` or `superseded` |
| `approved` | Date it was approved (YYYY-MM-DD) |
| `version`, `commit` | The release and commit the approval applies to |
| `sources` | The app files that build these screens (paths or globs) |
| `notes` | Decisions taken while reviewing it |
| `superseded_by` | The mockup that replaced it, if any |

`./scripts/mockup-status.sh` checks them all:

- **current**: approved, and none of its `sources` changed since `commit`
- **stale**: approved, but its sources changed since (the commits are listed), or it's older than
  90 days or 3 minor releases; check the real app, then update the mockup
- **superseded**: replaced by a newer mockup
- **draft**: not approved yet; don't build it
- **missing link**: no `artifact` link, or no `sources` listed yet

`--json` prints the same as JSON. The script exits with 1 if an approved mockup is stale; CI shows
that as a warning, and `./scripts/status.sh` shows the summary.

| Mockup | Status | What it covers |
| --- | --- | --- |
| [gallery](gallery/) | approved | The whole app: library, viewer, editors, player, albums, privacy, backup, devices, settings |
| [icons](icons/) | approved | App icon concepts at real sizes, and the tiles behind Settings and feature icons |
