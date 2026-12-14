# Photo and video editors

## Photo editor

Open a photo and choose **Edit** (or press E). The editor runs in the browser or the desktop app, and draws everything from the untouched original.

- **Adjust:** exposure, contrast, highlights, shadows, whites, blacks, saturation, vibrance, warmth, tint, fade, sharpness, vignette and grain. **Auto** sets a starting point from the photo's brightness and contrast.
- **Filters:** 12 looks with a strength slider. They add to your own adjustments.
- **Crop and rotate:**
  - free or fixed shapes (square, 4:3, 16:9, 9:16, 4:5 and more)
  - straighten up to 45° (the corners are filled automatically)
  - rotate and flip
- **Resize:** by pixels, percent or common sizes. You can keep the proportions or stretch.
- **Text:** fonts, size, color, bold, shadow and a background. Drag text to move it.
- **Draw:**
  - pen, marker and highlighter
  - an eraser that only removes drawing
  - arrows, lines, boxes and circles
  - any color
- **Hide parts:** pixelate, blur or black out faces, number plates, screens and addresses. The saved file contains only the hidden version.
- **Draw** also has nine brushes (pen, pencil, marker, highlighter, spray, calligraphy, neon, chalk, eraser), filled or outlined shapes, a fill bucket and an eyedropper.
- **Select:** rectangle, ellipse, lasso, magic wand (with tolerance), sky and subject, plus Select all and Invert. Then erase, fill, blur, pixelate, make black and white, brighten or darken just the selection.
- **Effects:** blur, glow, tilt-shift, motion blur, pixelate, light leak and duotone, each with a strength.
- **Layers:** every drawing, text, hidden part, selection change and added photo is a layer. Reorder, hide, set opacity, rename by type or delete. **Add photo** places another picture as a layer.

Undo and redo (Ctrl+Z, Ctrl+Shift+Z) and **Compare** (hold the button, or press `\`) work throughout.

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
- **Text:** a caption with size, color, position and an optional background, for the whole video or from one point to another.
- **Music:** add an audio file to loop under the video, and set its volume and the video's own sound (0 mutes it).

**Save…** asks for the format (MP4, MOV, WebM, or a silent GIF loop) and the size (original, 4K, 1080p, 720p or 480p, never larger than the video). **Save new video** joins the parts you kept into one file. **Save parts separately** makes one file per part. The original is never changed, and the new videos keep its date.

- **Fast cuts** (the default) copy the video and sound without re-encoding, so quality is untouched and saving takes seconds. Each part starts at the nearest keyframe, which can be up to a couple of seconds before the point you chose.
- **Exact cuts** re-encode to H.264 and AAC, so each cut lands on the frame you chose. Saving takes longer.
- Any change from the other tabs also re-encodes, so cuts are exact then too.

The Docker image doesn't include FFmpeg, to stay small, so video editing isn't offered there yet.
