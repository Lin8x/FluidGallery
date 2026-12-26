# Mockup coverage

Every feature of the approved [gallery mockup](../mockups/gallery/) and whether the real app
(Svelte web UI: Linux and Windows desktop, Android, the server's web app) has it. Updated with
each phase. ✅ built · 🟡 partly · ❌ not yet.

## Library and viewer
| Feature | State | Notes |
| --- | --- | --- |
| Time scales Decades … Days, zoom pill, pinch, Ctrl+scroll | ✅ | 0.3.0 |
| Year scrubber, sticky headers, select a whole day/month/year | ✅ | 0.3.0 |
| Range select (Shift, hold two photos, Select to…), drag to select, select mode, selection bar | ✅ | |
| On this day | ✅ | |
| Viewer: zoom, swipe, details cards, all metadata | ✅ | |
| Viewer: save the zoomed view or a video frame as a new photo | ✅ | not in the mockup, asked for later |
| Viewer: double-tap zoom in steps, hold a video to speed it up | ✅ | not in the mockup, asked for later |
| Viewer: videos loop, with a setting to turn it off | ✅ | not in the mockup, asked for later |
| Viewer: map in details, captions, edit place | ❌ | Phase 4 |
| Live photos, motion photos, RAW+JPEG pairs, stacks | ❌ | Phase 4 |
| Frame-accurate video player, speed | ✅ | |
| Player: A/B loop, scopes | ❌ | Phase 3 |
| Search by name, camera, lens, folder | ✅ | |
| Search by people, places, things, year, type | 🟡 | people pages only; Phase 4 |
| Empty, loading and error states | 🟡 | |

## Collections
| Feature | State | Notes |
| --- | --- | --- |
| Albums: create, rename, delete, combine | ✅ | |
| Albums: separate (split), share an album | ✅ | 0.4.0. Share links come from the server web app (the desktop and phone apps only listen on the device, so they offer Send to apps) |
| Favorites, Videos | ✅ | |
| People: faces on device, name, merge, not this person | ✅ | |
| People: Known / Unknown, hide, remove, not a face, hidden list, select several | ✅ | 0.4.0 |
| Pets | ❌ | Phase 4 (needs a model) |
| Things (object labels) | ❌ | Phase 4 (needs a model) |
| Places map | ✅ | |
| Clean up: duplicates, screenshots, large videos | ✅ | |
| Clean up: similar, blurry, old screenshots | ❌ | Phase 4 |
| Metadata explorer, auto-organize rules | ❌ | Phase 4 |
| Converter (formats) | ❌ | Phase 4 |

## Privacy and security
| Feature | State | Notes |
| --- | --- | --- |
| Hidden with PIN, wrong-try waits | ✅ | |
| Strip location/camera/dates when sharing | ✅ | |
| Recently deleted | ✅ | |
| App lock (whole app), Lock now, lock again after leaving | ✅ | 0.5.0 |
| Fingerprint / face unlock | ❌ | needs an Android and Windows Hello bridge; later |
| Decoy PIN and decoy library builder, always-open decoy | ✅ | 0.5.0, enforced by the server |
| Panic PIN, erase after N wrong tries | ✅ | 0.5.0. Erases the library on the device; deleting hidden files is an opt-in |
| Offline mode (kill switch) | ✅ | 0.4.0 |
| Guest view (Show only these) | ✅ | 0.4.0 |
| Hidden-photos leak check | ✅ | 0.5.0. Says which hidden items are still files other apps can open |
| Encrypted Hidden vault (hidden files moved out of your folders) | ✅ | 0.10.0, with a recovery key. See [hidden.md](hidden.md) |
| Blur other faces when sharing, sensitive photo suggestions, auto-hide | ❌ | Phase 4 |
| Network log, Tor routing | ❌ | Phase 5 |

## Backup and devices
| Feature | State | Notes |
| --- | --- | --- |
| Encrypted backups to folders, S3, WebDAV, rclone services | ✅ | 0.2.1 |
| Schedule, run, verify, versions, restore | ✅ | |
| Free up space after N confirmed copies, keep previews | 🟡 | saved previews ✅; auto-free Phase 5 |
| Backup status symbols on thumbnails | ❌ | Phase 5 |
| What's in your backups (presets), restore dry run | ❌ | Phase 5 |
| Destination and device managers (search, filter, bulk, per-item schedule, cron, Wi-Fi/charging) | ❌ | Phase 5 |
| Link devices by code, sync | ✅ | |
| Link by QR or nearby, send to a device, receive, Servers page | ❌ | Phase 5 |
| Import Google Takeout / iCloud, export everything | ❌ | Phase 5 |

## Editors
| Feature | State | Notes |
| --- | --- | --- |
| Photo: adjust, filters, crop/straighten, resize, text, draw, hide parts, background | ✅ | |
| Photo: layers, select (box, ellipse, lasso, wand, subject, sky), 9 brushes, shapes, fill, eyedropper, effects | ✅ | 0.6.0 |
| Photo: Save dialog with formats, quality, size, details, watermark, file name | ✅ | 0.6.0: JPEG, WebP, PNG, TIFF, AVIF. HEIC and JPEG XL aren't offered: no encoder ships with the app |
| Photo: undo/redo, hold to compare | ✅ | |
| Video: trim, cut out, split, lossless or exact | ✅ | |
| Video: speed, text, music track, filters, crop, stabilize, zoom, timeline zoom, export formats | ✅ | 0.6.0: MP4, MOV, WebM, GIF |

## Settings and app
| Feature | State | Notes |
| --- | --- | --- |
| Settings pages, themes and custom colors | ✅ | 0.3.0 |
| About and in-app updates | ✅ | |
| Welcome tour | ✅ | 0.3.0 |
| Usual photo folders added by themselves | ✅ | 0.3.1 |
| Reset settings, export and import settings | ✅ | 0.4.0 |
| Larger text, reduce motion | ✅ | 0.4.0 |
| Command palette, keyboard shortcuts list | ✅ | 0.4.0 |
| Language | ❌ | Phase 5 |
| Android TV (10-foot UI, remote navigation, slideshow, screensaver) | ❌ | Phase 6 |

## Phases
1. ✅ **Quick wins on what the app already has** (0.4.0): albums split/share, People known/unknown/hide,
   offline mode, guest view, reset/export/import settings, larger text and reduce motion,
   command palette and shortcuts.
2. ✅ **Locks** (0.5.0): app lock, decoy PIN and library, panic PIN, leak check.
3. ✅ **Editors** (0.6.0): the full photo editor toolset and save dialog; video editor tools and export.
4. **Smarts and tools**: things and pets, similar and blurry, metadata explorer and rules,
   converter, live photos and stacks, search by everything, map in details.
5. **Backup and devices at scale**: managers, auto free up space, thumbnail symbols, QR and
   nearby linking, import/export, language, network log.
6. **Android TV.**
