# Changelog

All notable changes to FluidGallery. Versions follow [Semantic Versioning](https://semver.org).

## [0.10.2] - 2026-12-30

- **Linux and Windows: make FluidGallery your default app for photos and videos.** It now tells the
  system every type it opens, so KDE's Default Applications no longer warns about it, and it's
  offered in "Open with" and in Windows' Default apps. It never makes itself the default.
- **Double-click a photo or video to open it in FluidGallery.** The desktop app used to ignore the file
  it was started with. Files open in the window you already have, and stay out of your library
  unless you edit or keep them, as on Android.
- **"Edit with FluidGallery"** in the right-click menu (Dolphin and Windows) opens the editor
  directly. Other Linux file managers list **FluidGallery Editor** under "Open with".
- **Mac icon files (.icns)** can be viewed, as well as photos and videos ending in .jfif, .hif, .qt
  and .3gpp.

## [0.10.1] - 2026-12-30

- **Files opened from another app stay out of the library.** Opening one of FluidCamera's private
  captures with FluidGallery used to put a copy in the library, where it stayed. "Open with" and
  "Edit with" now only show the file, and FluidGallery's copy is deleted when you close it. It's
  kept only if you made it a favorite, hid it, put it in an album, or saved an edit that the other
  app couldn't take back. **Share** to FluidGallery still adds the photo.
- **Private captures that got in before move to Hidden** on the first start after this update.
  Nothing is deleted: look through them there and delete what you don't need.
- **New photos show up faster, above all on Android**: when you come back to FluidGallery
  (from the camera, say) it asks Android what's new at once instead of a second later, the
  grid updates as soon as a photo is added rather than after its preview is made, and the app
  stops waiting on a request the phone paused while it was in the background. Changes while
  the app is open are picked up after a third of a second instead of a whole second.

## [0.10.0] - 2026-12-26

- **Hidden photos are encrypted and gone from other gallery apps.** Until now hiding only took them
  out of FluidGallery's own library. After you turn encryption on, hidden photos and videos,
  their previews, names and places are locked away on the device. Only your PIN, your password or
  your recovery key opens them, and unhiding puts the same file back where it was. FluidGallery
  offers it when you hide something or open Hidden, and it covers what you hid before too.
  **Save the recovery key**: if you forget the PIN or remove the app, nothing else opens them.
- **A PIN as long as you like, or a password.** The PIN used to stop at 12 digits. Now it can have up
  to 256, or you choose a password with any characters. The most common ones are refused.
- **Stronger protection against guessing.** PINs and passwords are stored with Argon2id, and closing
  the app no longer gives new tries after wrong ones. Your current PIN keeps working.
- **Android** needs its "All files access" permission to encrypt hidden photos, as it can't take the
  readable file away without it. If that isn't allowed, the photo stays as it was and Hidden says so.
- **Select photos by dragging.** Hold a photo, then drag to select everything up to your finger.
  Drag back to let go of some, and keep your finger near the top or bottom edge to scroll on.
  While you're selecting, a sideways swipe starts it without holding, and starting on a selected
  photo deselects. With a mouse, press on a photo and drag.
- **Select from one photo to another.** Hold the first photo, scroll as far as you like and hold
  the last one: everything between them is selected. **Select to…** in the selection bar does the
  same with a tap, and Shift-click still works.
- **Videos loop** when you watch them. Turn it off in Settings › Library › Videos.

## [0.9.1] - 2026-12-26

- **Android: other apps see what you save.** Discord, messengers and Android's own photo picker
  only list photos Android knows about, and FluidGallery never told it about the ones it saved.
  Now edits, copies, saved frames and photos sent from a linked device show up there right away,
  and the first start after this update adds the ones saved before. Hidden photos are left out.
- **Android: edits of a photo another app shared** without letting its file be changed are saved as
  a new photo in Pictures › FluidGallery. They used to stay in the app's own folder, where no other
  app can look.
- **Saving photos is faster.** Color, clarity, sharpness and enlarging a saved view or video frame
  now use several processor cores, and the app stays smooth meanwhile. The result is the same.
- **Saving videos is much faster.** Filters, speed, crop and text take less than half the time for
  about the same size and quality, and only changing the size, format, text or music of a whole
  video no longer encodes it twice.

## [0.9.0] - 2026-12-24

- **Editing is as easy as a story**: the editor now opens in a simple mode with the photo
  big, a few buttons on the side and filters along the bottom. Swipe the photo to change the
  filter, type text right on the photo with fonts and colors under it, add stickers from one
  sheet, draw, crop, resize to a story and adjust in a tap. Drag anything to the bin to remove
  it. Nothing was taken away: **More** lists every tool and opens it, and **All tools**
  opens the full editor. The editor remembers which one you like.
- **Remove a watermark, logo or date stamp from a photo**: **Remove** in the photo editor looks for
  one near the edges by itself, or you drag a box around it or brush over it. Only the lettering is
  filled in where it can be told apart, from the photo around it. Undo or change it any time.
- **Remove a watermark from a video**: **Remove** in the video editor finds a logo that stays put
  while the picture moves, or you box it yourself, with a start and an end for ones that jump
  around. **See the result** shows the frame you're on before you save.
- **Save what you see as a new photo.** Zoom in on a photo and tap **Save this view** (or press
  S): the part on screen becomes its own photo and the original stays as it was. It comes from
  the full-size original, not from the screen, and small areas are enlarged up to 4× and
  sharpened. Videos have **Save frame** for the frame on screen.
- **Pinch to zoom works on the photo itself,** around your fingers. Before, it zoomed the whole
  page, buttons included. Scrolling and double-clicking zoom in where you point, and a zoomed
  photo can no longer be dragged off the screen.
- **Double-tap to zoom,** on photos and now videos too. The first double-tap fills the screen,
  the second goes further in when the picture has the detail for it, and the next goes back.
  Videos also zoom with two fingers or the wheel, and **Save frame** saves the part you see.
- **Hold a video to speed it up.** Press and hold its left or right side for 2×, and let go for
  normal speed. Settings › Library and folders › Videos has 1.5×, 2×, 3×, 4× and off.
- The video player has its own bar, which stays put while you zoom: play, position, volume,
  picture-in-picture and full screen, as before. Tap a video to play or pause it.
- A copy saved from a hidden photo, or a video made from a hidden one, is hidden too. It used to
  show up in the library.

## [0.8.0] - 2026-12-23

- **New app icon**: a moonlit landscape stepping out of its picture, on every platform. It has a
  simpler drawing for the smallest sizes, and a one-color version for Android's themed icons.
- **Choose your app icon** in Settings › Appearance and themes: Moonlit, Dark, Light, Minimal,
  Violet, Sky or Sunrise. It changes the home screen icon on Android, the window and dock on Linux,
  the window and taskbar on Windows, and the tab in a browser. Settings says what each one can't
  change.
- Settings icons and empty pages have small lit tiles, with one color per section.
- Android TV shows a proper banner, and installed web apps an icon that fits every shape.

## [0.7.1] - 2026-12-23

- **Scrolling is smooth in a library of any size.** The grid used to load photos a page at a time
  and keep every one it had passed, so it got slower the further you went, and the oldest photos
  took ages to reach. Now it knows the whole library from the start and keeps only what's on
  screen: any year is one tap or one scroll away.
- **Every photo gets its preview ahead of time.** Only the newest 5,000 did; anything older was
  made while you looked at it. Photos on screen are made first, and ones you scrolled past no
  longer hold them up. The small preview phones and cameras store in their photos is used when
  it's good enough, which is much faster.
- **Photos show up right after the app finds them,** newest first, instead of after each file has
  been read from start to end.
- **Opening a photo shows it at once,** then sharpens it, and the next and previous ones are
  loaded ahead.
- Group headings stay fully visible while scrolling, and "Select all" really selects everything,
  not only what had loaded.
- **Backups include every item.** In libraries with more than 5,000 photos and videos, only the
  newest 5,000 were backed up. Run a backup after updating to add the rest.

## [0.7.0] - 2026-12-21

- **Folders**: browse your library as it's kept on disk. Each folder shows the folders inside
  it, with how many photos and videos each holds, then the photos and videos right in it.
- **Hide a folder** from your library, and every folder inside it goes with it: its photos
  and videos leave Library, search, albums, places, people, clean up, memories and the counts.
  Nothing on disk changes, they're still backed up, and the folder still opens from Folders.
  Hidden folders are listed in Settings › Library and folders, where they can be shown again.
- **The photo editor works more like a story editor, with more of a design app's tools.**
- **Crop stays in the edit:** the frame sits in the middle and the photo zooms in to it when you
  let go of a corner, instead of switching to the result. Drag the photo behind the frame, pinch
  or scroll to zoom, and use **Done** or **Cancel**. Reopening Crop shows the whole photo with
  your frame, so a crop can always be changed.
- **Format:** turn a photo into any shape, like a 16:9 photo into a 9:16 story, without cutting
  it. The space around it is filled with a blurred copy of the photo, a color, a gradient or
  another picture, and the photo can be moved, resized, turned and given rounded corners.
- **Stickers:** location, music, weather, time, date, mention, hashtag, link, poll, countdown
  and quote, each with several looks (tap to switch), plus emoji, 12 shapes and photos with
  polaroid, circle and other frames.
- **Text:** 10 fonts, ready-made styles, alignment, spacing, a background behind each line, and
  outline, neon, hollow, echo and lift effects.
- **Move, resize and turn anything** with handles or two fingers, with snapping to the middle,
  a bar to duplicate, reorder, lock and delete, alignment buttons and keyboard shortcuts.
  Layers can be dragged to reorder.
- **10 more filters** (with live previews of your photo), a Clarity slider and Color to tint the
  shadows and highlights.
- The editor's preview now shows the Effects too, not only the saved file.

- **The layout follows the window, not the device**: the app picks its layout from the width and
  height it actually has, and changes it live as the window is resized, rotated, folded or split.
  Narrow, tall windows get the phone layout (bottom tabs, one pane, larger touch targets) on any
  platform; medium windows and phones in landscape get a side rail with every menu item; wide
  windows get the full sidebar, and Settings shows its list beside the open page. Very wide
  screens get more columns with text kept at a readable width. Short windows get a smaller top
  bar that tucks away while scrolling down, and very short ones hide extras first. Changing
  layout keeps the open screen, selection, scroll position and anything being typed, and the
  on-screen keyboard no longer hides fields or flips the layout. See [docs/layout.md](docs/layout.md).
- **New photos show up right away**, like a phone's gallery: a photo you take, save, download
  or copy into a library folder appears within about a second, with its preview, without
  waiting for the next check of every folder or reopening the app. Renamed, moved and deleted
  files update just as quickly.
  - **Linux, Windows, server and Docker**: FluidGallery watches the library folders and looks
    only at the files that changed. Folders that can't be watched, such as network shares,
    are still checked every hour (every half hour in the desktop app).
  - **Android**: as in Aves, FluidGallery listens to Android's own photo index, and when you
    come back to the app it asks what changed while you were away. Only those files are read.
    Photos deleted or put in the trash by another app disappear too.
- Open pages and windows update as soon as the library changes (a page in the background
  when it's shown again), and keep your place in the grid.

## [0.6.6] - 2026-12-18

- **Android back gesture and back button** close what's on top first: the photo viewer, the
  photo and video editors (which ask about unsaved changes), dialogs, the menu and a selection.
  In the welcome tour back is the previous step. Only then does it go back a page or leave the app.
- **Opens much faster on Android**: the app no longer looks through the whole phone's storage
  for photo folders before showing anything. That now happens in the background, only for a
  library without folders. The first check of your folders also waits until the app is on screen.
- **Video previews on Android**: made by Android itself, which reads every video the phone plays.
  The app no longer loads each whole video into the page, which failed for most of them. HEIC,
  AVIF and RAW photos get their previews the same way.
- Previews on screen are made first. The rest follow in the background, newest first.

## [0.6.5] - 2026-12-17

- **Previews appear much faster**: camera photos are now read at 1/2, 1/4 or 1/8 of their size
  to make the grid preview, instead of decoding all 12 to 50 megapixels first. On a phone
  that's several times quicker and uses far less memory.
- Previews are made on several cores **while the folders are still being checked**, newest
  photos first, instead of one at a time once the whole check is done.
- **New photos show up in the library as they're found**, without leaving and reopening it.
  The grid keeps your place when it updates.

## [0.6.4] - 2026-12-16

- **Copy a report** in the folder checklist (welcome tour and Settings › Library and folders):
  when photos don't show up, it checks what FluidGallery can and can't read and copies it so
  you can paste it in a message. It lists the phone, the access Android gave, the folders
  Android's own photo index knows with how many photos each has, and for each library folder
  and the usual photo places whether they could be read. Only folder paths and counts, never
  file names or photos.
- Android: FluidGallery now asks Android where the phone's storage is instead of assuming
  `/storage/emulated/0`, so folders are found and added on phones where the app runs as a
  second user, in a work profile or as a cloned app.

## [0.6.3] - 2026-12-15

- **Android stops asking for access again and again**: Android's photos and videos prompt
  shows once, on the first start, and after that only when you tap **Allow access**. Once
  Android won't show the prompt any more, that button opens the app's page in Android's
  settings instead.
- Photos and videos access is enough now: the "can only see some of your photos" card no
  longer shows when you allowed it. *All files access* is only offered when Android really
  refused some files during a check.
- The access card notices changes made in Android's settings within a couple of seconds.
- **Smoother folder checklist** in the welcome tour and Settings: ticking a folder no longer
  searches the whole phone again, so it responds right away. The list says it's looking
  while Auto-detect runs.

## [0.6.2] - 2026-12-15

- **Android: FluidGallery is now a photo and video viewer and editor for other apps.** It's
  offered in "Open with", "Edit with" and the share sheet for photos and videos. "Open with"
  and Share open them in FluidGallery's viewer; "Edit with" goes straight to the photo or
  video editor, and back to the other app when you're done.
- Saving an edit works as it does inside the app: **Save** changes the file itself (the
  original is kept, so you can revert) and **Save a copy** puts a new file next to it. A file
  from another app's own storage is copied into FluidGallery first; when that app allows it,
  saving writes the edited photo back to its file too.
## [0.6.1] - 2026-12-14

- **Android: no more "permission denied (os error 13)"**: the app now asks for *All files
  access* (in the welcome tour and Settings › Library and folders), which it needs to read
  folders by path. With only "photos and videos" access Android refuses files its media
  index leaves out, and every photo you didn't pick when access is limited.
- **Folders found by themselves**: every folder on the phone or SD card with photos or videos
  in it (Camera, Screenshots, Pictures, Download, WhatsApp, Telegram…) is listed with how many
  it holds. Tick the ones you want, untick the rest, and add your own. Linux and Windows offer
  Pictures, Videos and Downloads. The same checklist, with an **Auto-detect** button, is in
  Settings › Library and folders.
- A library folder that can't be read (not allowed, or an SD card that's out) no longer stops
  the other folders from being scanned, and says why in words.
- Android: picking a folder that Android's picker won't share (like Download) can be done by
  typing its path.
- **The welcome tour no longer comes back at every start** of the desktop and Android apps:
  finishing or skipping it is now kept in the library's settings.

## [0.6.0] - 2026-12-14

Phase 3 of building every mockup feature into the app: the editors.

- **Photo editor layers**: every drawing, text, hidden part and added photo is a layer you
  can reorder, hide, fade or delete. Add another photo as a layer.
- **Select tools**: rectangle, ellipse, lasso, magic wand, sky and subject, Select all and
  Invert. Erase, fill, blur, pixelate, make black and white, brighten or darken a selection.
- **Brushes and shapes**: pen, pencil, marker, highlighter, spray, calligraphy, neon, chalk
  and eraser; filled or outlined arrows, lines, boxes and circles; fill bucket; eyedropper.
- **Effects**: blur, glow, tilt-shift, motion blur, pixelate, light leak and duotone.
- **Save dialog**: replace or save a copy with its own name; JPEG, WebP, PNG, TIFF or AVIF
  (with FFmpeg); quality; size; keep all details, all but location, or none; watermark.
- **Video editor**: speed from 0.25× to 4× (sound keeps its pitch), filters, brightness,
  contrast and saturation, crop to 1:1, 9:16, 16:9, 4:5, 4:3 or free, stabilize, slow zoom,
  captions with timing, a music track with its own volume, mute, and timeline zoom.
- **Video export**: MP4, MOV, WebM or GIF at the original size, 4K, 1080p, 720p or 480p.
- **Android updates install**: every Android build up to 0.3.1 said it was version 1.0
  (code 1), so Settings › Updates answered "You already have this version". The APK now
  carries the release's version, the build checks it, and the app only refuses an older
  download. Copies on 0.3.1 or older update in-app to this release.
- **Android folder picker**: Add folder in the welcome tour and Settings opens the system
  folder picker.
- **Fixes**: messages at the bottom of the screen now go away on their own instead of
  staying until three more arrived; copies saved in PNG, WebP, TIFF or AVIF sit next to
  the original in the timeline; scrolling no longer shows a photo twice when one was just
  added.

## [0.5.0] - 2026-12-14

Phase 2 of building every mockup feature into the app.

- **App lock**: Settings › Privacy can lock the whole app behind your PIN. It asks when the
  app opens and again after you've been away (right away, 1, 5 or 15 minutes, or only at
  start). Lock now in the menu, or Ctrl+L. The server enforces it, not just the screen.
- **Decoy PIN**: opens a normal-looking library made only of photos you choose. Hidden,
  albums, people, places, backups and devices look empty, and nothing can be changed. Decoy
  photos builds it from random safe photos (no faces, no screenshots, between two dates, how
  many, new ones each time if you like) or ones you pick, with a preview. It can also open in
  decoy mode without a PIN; your real PIN gets you to your real library.
- **Panic PIN**: typed at any PIN prompt, it silently erases the library on this device:
  catalog, albums, people, previews, edit history, settings, backup settings and linked
  devices. Photo files stay unless you also turn on deleting hidden files. Optionally erase
  after 5 to 30 wrong PINs in a row, with a warning 3 tries before.
- **Hidden leak check**: shows where hidden items could still be seen. It says plainly that
  hidden items are still files in your folders that other apps can open.

## [0.4.0] - 2026-12-14

Phase 1 of building every mockup feature into the app (see docs/mockup-coverage.md).

- **People**: Known and Unknown sections, Select to merge, hide or remove several at once,
  Hide and Remove on each person, "Not a face" and "It's someone I know…" for unnamed faces,
  a Hidden people list to show them again, and "Not this person" for several photos at once
  from the selection bar.
- **Albums**: Separate an album into new ones by month, year, type, camera or folder, and
  Share with people: a link to a simple page with the album, set to view or view and download,
  with an expiry, an optional password and location removed from downloads. Hidden and
  deleted photos never show. Links come from the server web app; the desktop and phone apps
  offer Send to apps instead, since nobody else can reach them.
- **Offline mode**: a kill switch in the menu and in Settings › Privacy. It stops backups to
  servers and cloud services, device sync, share links, model downloads and update checks
  until you turn it off, with a banner while it's on.
- **Guest view**: select photos and choose Show only these to hand your device over. Swiping
  can't leave them, and leaving needs your PIN when one is set.
- **Settings**: export your settings to a file, import them on another device, or reset them
  (photos, PIN, backups and linked devices stay). Text size (Normal, Large, Larger) and
  Reduce motion in Appearance.
- **Command palette** (Ctrl+K or the keyboard button) and a keyboard shortcuts list (?).
  Ctrl+L locks Hidden again.

## [0.3.1] - 2026-12-13

- Your photos show up without picking folders. A library with no folders starts with the
  usual ones that exist: Pictures and Videos on Linux (your own XDG folders if you moved them)
  and on Windows (plus OneDrive Pictures), Camera, Pictures and Movies on Android. This also
  covers installs that started out empty before. The Linux and Windows server does the same
  when it is started without `--library`. They are added once: any you remove in
  Settings → Library and folders stay removed.
- The welcome tour lists those folders, with a button to remove each one, instead of asking
  you to choose a folder. It shows on any start with an empty library, and Settings → Help
  can replay it.
- More room around "Add another folder" in the welcome tour, and on phones its picture and
  text no longer run into each other or under the Continue button.

## [0.3.0] - 2026-12-13

The app now looks and works like the approved mockup, on Windows, Linux, Android and the web.

- **Library**: zoom by time from Decades to Days with the floating zoom pill (or pinch,
  Ctrl+scroll, + and -), a year scrubber on the right to jump to any year, sticky time headers
  with a circle to select everything in that day, month or year, and **On this day** at the top.
- **Selection bar**: a dark bar with labeled actions (Share, Album, Favorite, Download, Hide,
  Delete, All) that shows how many items and how much space are selected. Press S or the check
  button in the top bar to start selecting.
- **Menu** grouped like the mockup: Library, Search, Albums, then Collections, Private and
  Tools. On phones the tabs are Library, Albums, Search, Backup and More.
- **Search** has its own page: a big search box, your people, your cameras and shortcuts to
  videos, favorites, places, albums and clean up.
- **Viewer**: date and time at the top, zoom buttons, and the details panel as cards (date,
  camera with its settings, place, people, albums, file) with all metadata folded underneath.
  On phones the less used actions are under a More button.
- **Settings** is split into short pages: Appearance and themes, Library and folders, Smart
  features, Privacy and security, with Backup, Devices and About one tap away.
- **Themes**: nine themes (FluidGallery, Ocean, Forest, Sunset, Grape, Rose, Mint, Graphite,
  Midnight) or your own accent color, a warm, cool or tinted background, pure black for OLED
  screens and corner roundness.
- **About and updates** is its own page, with the version, in-app updates, Copy diagnostics and
  links to the source code.
- **Welcome tour** on a first start: privacy, choosing your folders and picking a look.

## [0.2.1] - 2026-12-13

- New app icon: a moon over blue and teal waves on a night sky, in the iOS rounded-square style,
  for Windows, Linux, Android and the web app.
- In-app updates in Settings → Updates, like FluidMessages: a daily check while the app is open
  (can be turned off), Check for updates, and Update now. Windows, the AppImage, the .deb, Android
  and the Linux server update themselves; Docker and the Windows server get the command or the
  download. Every update is checked against the release's signed checksums before it installs.
  See [docs/updates.md](docs/updates.md).
- Backups can go to storage services, not only folders: S3 and S3-compatible storage (Amazon S3,
  Backblaze B2, Cloudflare R2, Wasabi, MinIO), Nextcloud and other WebDAV servers, and through
  rclone Google Drive, OneDrive, Dropbox, Box, pCloud, iCloud Drive, Proton Drive, SFTP, SMB and
  FTP. They stay encrypted before they leave the device, as before. The Docker image now
  includes rclone. See [docs/backups.md](docs/backups.md#where-backups-can-go).

### Android

- Photos and videos show up as soon as access to them is given. Before, the library stayed
  empty until the app was opened again, because the first scan ran before the answer.
- The Camera, Pictures and Movies folders are added again when the library has none.
- "Allow limited access" on Android 14 and newer works: the chosen photos show up.
- Share opens Android's share sheet, so photos and videos can be sent to any app. Before,
  the button did nothing on Android, because Android's built-in browser has no web sharing.
- Sharing or downloading a video without its location, camera and date details works on
  Android for MP4, MOV and 3GP videos (the kinds phones record). It no longer needs FFmpeg:
  the details are cleared from the file without re-encoding it. Servers and computers without
  FFmpeg get this too.
- Settings › About no longer squeezes its text on narrow screens: each row shows its title with
  the detail underneath, and the video row says what works on this device instead of
  mentioning a server.

## [0.2.0] - 2026-12-12

FluidGallery for Android, released together with the Windows, Linux and server builds.

### Android

- The app for Android 7 or newer phones and tablets (64-bit ARM): the same
  library, viewer, editors, albums, places, backups and linked devices as the desktop app,
  with the library running privately inside the app.
- On first start it includes the Camera (DCIM), Pictures and Movies folders, asks for access
  to photos and videos, and scans as soon as access is given. Other folders can be added by
  their path in Settings.
- Not yet on Android: video thumbnails and the video editor (they need FFmpeg), on-device AI,
  and saving an edit over a photo or deleting files from the phone (Android only lets an app
  change files it made itself).

### Releases

- Every release now carries Windows, Linux, Android and the server together, with a "Which
  file to download" table in its notes.

## [0.1.0] - 2026-12-10

The first release: the server (Docker, Linux, Windows, headless), the web app (also
installable as a PWA) and the desktop apps for Linux and Windows. Android and Android TV
come later.

### Library and viewer

- Library from your own folders, grouped by years, months or days, with range select,
  pinch or Ctrl+scroll to resize the grid, and search by file name, camera, lens or folder.
- Viewer with zoom, swipe, full details and every metadata field; video player with
  frame-by-frame stepping and playback speed.
- Albums, Places (drawn offline), Favorites, Videos, and Clean up (exact duplicates,
  screenshots, large videos).
- Hidden items with an optional PIN enforced by the server, and Recently deleted with
  restore.
- Share and download without location, camera and dates, without touching the pixels.
- Saved previews: originals moved off the device still show, and moved or renamed files keep
  their albums and favorites.

### Editing

- Photo editor: adjust, filters, crop and straighten, resize, text, drawing and hiding
  parts. The original is always kept, and every edit can be changed or reverted later.
- Video editor: trim, cut parts out and split, losslessly or frame-exact (needs FFmpeg).

### On-device AI (optional, off until you turn it on)

- People: faces are found and grouped by person on your device; name people, combine
  groups, and take a face away from a person.
- Background in the photo editor: remove it, replace it with a color, or blur it.
- Runs in the separate `fluidgallery-ai` helper, so the server stays small. Models (about
  42 MB) download once from their publishers and are checked against fixed SHA-256 sums.
  See [docs/ai.md](docs/ai.md).

### Backups and devices

- Encrypted backups to any folder or drive, on a schedule, copying only what changed, with
  checking and restore.
- Linked devices with a one-time code: favorites, hidden items, albums, date fixes and
  Recently deleted stay the same everywhere, and photos can be copied between devices,
  encrypted end to end.

### Downloads

- `fluidgallery-server-0.1.0-linux-x86_64.tar.gz`, `…-linux-arm64.tar.gz`,
  `…-windows-x86_64.zip`: the server and its AI helper.
- Desktop apps: `.deb` and AppImage for Linux, an installer for Windows.
- Docker: `ghcr.io/lin8x/fluidgallery:0.1.0` (amd64 and arm64).
- `SHA256SUMS` signed in `SHA256SUMS.asc`; see the README for how to check them.

The encryption in backups and device linking hasn't had a third-party review yet.

[0.1.0]: https://github.com/Lin8x/FluidGallery/releases/tag/v0.1.0
