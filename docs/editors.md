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

Undo and redo (Ctrl+Z, Ctrl+Shift+Z) and **Compare** (hold the button, or press `\`) work throughout.

### Saving

**Save** replaces the file on disk:

- First, the untouched original is copied into the data folder (`originals/`). The steps of the edit are saved with it.
- Opening the editor again starts from the original with every setting as you left it, so you can change any part of the edit later.
- **Revert** puts the original back.
- Favorites, albums and hidden status stay with the photo.
- The camera, date and location details are carried over into the edited JPEG, with its rotation reset to upright.

**Save as copy** writes `<name> (edited).jpg`, `.png` or `.webp` next to the original and leaves the original alone. When **Remove location, camera and dates when sharing** is on in Settings, copies are saved without those details.

On a read-only server (the Docker default), only **Save as copy** is offered. Copies go to an `edited` folder inside the data folder, which is added to the library.

## Video editor

Open a video and choose **Edit**. This needs FFmpeg on the server or computer.

- **Split here (S):** splits the video at the playhead.
- **Cut out this part (Delete):** marks the part under the playhead to leave out. Use it again to keep the part.
- **Trim start ([) and Trim end (]):** cut out everything before or after the playhead.
- Playing previews the result by skipping the parts you cut out.
- Arrow keys move 1 second (5 seconds with Shift), and `,` and `.` step one frame.

**Save new video** joins the parts you kept into one file. **Save parts separately** makes one file per part. The original is never changed, and the new videos keep its date.

- **Fast cuts** (the default) copy the video and sound without re-encoding, so quality is untouched and saving takes seconds. Each part starts at the nearest keyframe, which can be up to a couple of seconds before the point you chose.
- **Exact cuts** re-encode to H.264 and AAC, so each cut lands on the frame you chose. Saving takes longer.

The Docker image doesn't include FFmpeg, to stay small, so video editing isn't offered there yet.
