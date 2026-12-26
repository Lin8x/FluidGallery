# Photo and video editors

## Save this view

You don't need the editor to cut out a detail. In the viewer, zoom in and choose **Save this view** (or press S) to save the part on screen as a new photo, next to the original, which isn't changed.

- It's cut from the full-size original, so it has every pixel the photo has there, not the screen's.
- When that part is under 2560 pixels on its long side, it's enlarged up to 4× (to at most 4096 pixels) and sharpened a little. That makes it look smoother when shown large, but it can't bring back detail the photo doesn't have.
- For formats the browser can't open, such as HEIC in most of them, it's cut from the 1440-pixel preview instead.
- JPEGs keep the date and camera, and the location only when sharing without details is turned off. PNG, WebP and BMP photos are saved as an exact PNG.
- Animated GIFs can't be saved this way yet.

On a video, **Save frame** (or S) does the same with the frame on screen, or the part of it you zoomed in on. Step to the exact one with `,` and `.`.

## Photo editor

Open a photo and choose **Edit** (or press E). The editor runs in the browser or the desktop app, and draws everything from the untouched original, so every step stays editable until you save and after.

### Simple editing

The editor opens in a simple mode that works like editing a story:

- **Swipe** the photo sideways to change the filter, or tap one in the row along the bottom.
- **Aa** adds text: type right on the photo. Pick a font and color under it, and use the buttons at the top for alignment, a background behind the text (its color, or a see-through box) and a neon or outline effect. The slider on the left sets the size.
- **Stickers:** location, music, weather, time, date, mention, hashtag, link, poll, countdown, quote, photos and emoji. Stickers you can write on open a short form. Tap a sticker again to change its look.
- **Draw:** pen, marker, neon, highlighter and eraser, any color, size on the left.
- **Crop** and **Resize** (change the shape, like a 16:9 photo into a 9:16 story, with the space around it filled in).
- **Remove:** takes out a watermark, logo or date stamp, see [Removing a watermark](#removing-a-watermark).
- **Adjust:** brightness, contrast, saturation, warmth, structure and vignette. **Auto** enhances in one tap, and tapping it again takes it off.
- Drag anything you added to move it, pinch to resize and turn it, and drop it on the bin at the bottom to remove it.

**More** lists every tool of the full editor (adjust, filters, effects, layers, shapes, select, hide parts and the rest) and opens the one you pick. **All tools** switches to the full editor described below, and **Simple** switches back. The editor remembers which one you used last.

### All tools


- **Adjust:** exposure, contrast, highlights, shadows, whites, blacks, saturation, vibrance, warmth, tint, fade, clarity, sharpness, vignette and grain. **Color** tints the shadows and the highlights. **Auto** sets a starting point from the photo's brightness and contrast.
- **Filters:** 22 looks, each shown as a small preview of your photo, with a strength slider. They add to your own adjustments.
- **Crop and rotate:**
  - the crop frame stays in the middle: drag a corner or an edge, and when you let go the picture zooms in to the new frame
  - drag inside the frame to move the photo behind it, and scroll, pinch or use the Zoom slider to zoom
  - free or fixed shapes (square, 4:5, 9:16, 16:9, 4:3, 3:2 and more)
  - straighten up to 45° (the corners are filled automatically), rotate and flip
  - **Done** (or Enter) keeps the crop, **Cancel** (or Esc) puts it back as it was. Reopening Crop later shows the whole photo again with your frame on it.
- **Format:** change the picture's shape without cutting the photo, for example a 16:9 photo into a 9:16 story. The space around it is filled with a blurred copy of the photo (the default), a color, a gradient or another picture from the library or the device, with blur and darken sliders. Drag the photo to move it, use its corners, the wheel or two fingers to resize and turn it, and choose **Fit** or **Fill**. Rounded corners and a shadow are optional. The exact pixel size is set here too.
- **Text:** 10 fonts and 8 ready-made styles (Classic, Strong, Neon, Typewriter, Caption and more), any color, alignment, bold, italic, all caps, letter spacing and line height, a background box or one behind each line, and effects: shadow, outline, neon, hollow, echo and lift.
- **Stickers:**
  - story stickers: location, music (song, artist and an optional cover), weather (temperature, °C or °F, conditions and place), time and date (from when the photo was taken), mention, hashtag, link, poll, countdown and quote. Tap a selected sticker to switch between its looks.
  - emoji
  - shapes: square, rounded, circle, triangle, star, heart, diamond, hexagon, arrow, line, speech bubble and burst, with fill, outline, corners and shadow
  - photos from the library or the device, with a frame: rounded, circle, polaroid or border
- **Moving things around:** tap anything you added to select it. Drag to move it (it snaps to the middle), drag a corner to resize it, the round handle to turn it (it snaps to straight and 45°) and a shape's side handles to stretch it. Two fingers move, resize and turn at once. The bar above it duplicates (Ctrl+D), moves forward or back (Ctrl+] and Ctrl+[), locks and deletes. Arrow keys nudge (Shift for bigger steps), and the Position buttons line it up with an edge or the middle.
- **Layers:** everything you added, top first. Drag to reorder, and hide, lock or delete each one.
- **Draw:**
  - pen, pencil, marker, highlighter, spray, calligraphy, neon and chalk
  - an eraser that only removes drawing
  - arrows, lines, boxes and circles, a fill bucket and an eyedropper
  - any color
- **Effects:** soft blur, glow, tilt-shift, motion blur, pixelate, light leak and duotone.
- **Hide parts:** pixelate, blur or black out faces, number plates, screens and addresses. The saved file contains only the hidden version.
- **Remove:** takes out a watermark, logo, date stamp or anything else you mark, see below.

Undo and redo (Ctrl+Z, Ctrl+Shift+Z) and **Compare** (hold the button, or press `\`) work throughout.

### Removing a watermark

Choose **Remove**, then one of these:

- **Find it for me** looks for a line of lettering near the top or bottom edge and removes it. It leaves signs and labels further in alone, and it can miss marks that are very faint, on a busy background, or only a picture without letters. Mark those yourself.
- **Box:** drag around the mark. Where the lettering can be told from the photo, only the lettering is filled, so the photo between the letters stays as it was. If traces are left, turn on **Fill the whole box**.
- **Brush:** paint over exactly what should go. This also works for small things that aren't watermarks.

What was behind the mark isn't in the file, so it's made up from similar parts of the photo close by. That looks right on skies, walls, grass, wood and fabric, and less so where a mark covers a face, text or a clear edge. It runs on your device, needs no AI model, and stays editable like every other step.

Only remove marks from pictures and videos that are yours or that you're allowed to change.

### Saving

**Save** replaces the file on disk:

- First, the untouched original is copied into the data folder (`originals/`). The steps of the edit are saved with it.
- Opening the editor again starts from the original with every setting as you left it, so you can change any part of the edit later.
- **Revert** puts the original back.
- Favorites, albums and hidden status stay with the photo.
- The camera, date and location details are carried over into the edited JPEG, with its rotation reset to upright.

**Save as copy** writes `<name> (edited).jpg` (or the format you pick) next to the original and leaves the original alone, with a file name you can change.

The Save dialog also chooses:

- **Format:** JPEG, WebP, PNG, TIFF, or AVIF when FFmpeg is installed.
- **Quality** and **size** (original, 4K, 1080p, 720p or your own width).
- **Details:** keep camera, date and location; keep everything but the location; or remove them all. When **Remove location, camera and dates when sharing** is on in Settings, copies start without those details.
- **Watermark:** a short text in a corner.

On Android, what you save is added to Android's own list of photos, so other apps can pick it at once (hidden photos aren't). A photo another app shared without letting its file be changed is always saved as a copy, in `Pictures/FluidGallery`.

On a read-only server (the Docker default), only **Save as copy** is offered. Copies go to an `edited` folder inside the data folder, which is added to the library.

## Video editor

Open a video and choose **Edit**. This needs FFmpeg on the server or computer.

- **Split here (S):** splits the video at the playhead.
- **Cut out this part (Delete):** marks the part under the playhead to leave out. Use it again to keep the part.
- **Trim start ([) and Trim end (]):** cut out everything before or after the playhead.
- Playing previews the result by skipping the parts you cut out.
- Arrow keys move 1 second (5 seconds with Shift), and `,` and `.` step one frame.
- **Timeline zoom** (the slider, or `+` and `-`) widens the timeline up to 8× for precise cuts.

The other tabs change the look. The preview shows them as you go:

- **Speed:** 0.25× to 4×. The sound keeps its pitch.
- **Adjust:** filters (Mono, Warm, Cool, Vivid, Fade, Vintage), brightness, contrast and saturation, **Stabilize shaky footage**, and a **Slow zoom in** over the whole video.
- **Crop:** Free, 1:1, 9:16, 16:9, 4:5 or 4:3. Drag the box to move it and its corner to resize.
- **Remove:** takes out a watermark or logo.
  - **Find it for me** compares frames from the whole video and finds what stays put while the picture moves. When the camera holds still there's nothing to compare, and it says so.
  - Or drag a box around the mark on the video. Drag the box to move it and its corner to resize.
  - **Starts here** and **Ends here** limit a box to part of the video. For a mark that jumps around, draw a box for each spot.
  - **See the result** shows the frame you're on with the mark removed. **Fill the whole box** helps when traces are left.
  - The gap is filled from the pixels around it, frame by frame, so a large solid logo leaves a soft spot.
- **Text:** a caption with size, color, position and an optional background, for the whole video or from one point to another.
- **Music:** add an audio file to loop under the video, and set its volume and the video's own sound (0 mutes it).

**Save…** asks for the format (MP4, MOV, WebM, or a silent GIF loop) and the size (original, 4K, 1080p, 720p or 480p, never larger than the video). **Save new video** joins the parts you kept into one file. **Save parts separately** makes one file per part. The original is never changed, and the new videos keep its date.

- **Fast cuts** (the default) copy the video and sound without re-encoding, so quality is untouched and saving takes seconds. Each part starts at the nearest keyframe, which can be up to a couple of seconds before the point you chose.
- **Exact cuts** re-encode to H.264 and AAC, so each cut lands on the frame you chose. Saving takes longer.
- Any change from the other tabs also re-encodes, so cuts are exact then too.

The Docker image doesn't include FFmpeg, to stay small, so video editing isn't offered there yet.
