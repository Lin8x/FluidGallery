# On-device AI

FluidGallery can find the people in your photos and cut the subject out of a photo in the
editor. It's off until you turn it on in **Settings → AI features** (or on the **People**
page), and everything runs on your own device. No photo, face or name is sent anywhere.

## What turning it on does

1. Downloads three small open models once, about 42 MB in all, from their original
   publishers. Each file is checked against a SHA-256 written into FluidGallery before it is
   used, so a changed or damaged file is refused.
2. Looks through your photos for faces in the background, newest first, and keeps looking
   at new photos after each folder check. On a typical PC that's roughly ten seconds per
   hundred photos.

Turning it off forgets every face and every name you gave. You can also delete the
downloaded models from the same place.

| Model | For | Size | License | From |
| --- | --- | --- | --- | --- |
| YuNet (2023mar) | Finding faces | 0.2 MB | MIT | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) |
| SFace (2021dec) | Telling faces apart | 38.7 MB | Apache-2.0 | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) |
| U²-Net-p | Finding the subject | 4.6 MB | Apache-2.0 | [U-2-Net](https://github.com/xuebinqin/U-2-Net), ONNX copy on [Hugging Face](https://huggingface.co/BritishWerewolf/U-2-Netp) |

The exact addresses and checksums are in `crates/fg-core/src/ai.rs`.

## People

- Each face becomes a "face print": 128 numbers that are close for the same person. Faces
  whose prints are close enough are grouped. A person shows up once they appear in at
  least two photos.
- Tap a person to see their photos, give them a name, or choose **Same person as…** to
  combine two groups. On the People page, **Select** lets you combine several at once.
- In the viewer, the details panel lists the people in a photo. The **×** next to a name
  takes that face away from that person ("that's not them"); it won't be put back.
- Hidden photos and photos in Recently deleted don't appear in People.
- Faces and names stay on this device. They are not part of linked-device sync yet.
- Very small faces (under about 2.5% of the photo's width) are skipped: they can't be told
  apart reliably.

## Background

In the photo editor, **Background** can remove the background (keep it see-through by
saving a PNG or WebP copy), put the subject on a plain color, or blur what's behind it.
The subject mask is made on the server the first time you choose one of these, from the
untouched original, and the edit is saved with its recipe like every other edit, so it can
be changed or reverted later. It works best on one clear subject such as a person, a pet or
a product.

## How it's built

The models run on [tract](https://github.com/sonos/tract), a pure-Rust inference engine,
on the CPU. That engine is about twice the size of the rest of the server, so it lives in a
separate program, `fluidgallery-ai`, which is shipped next to `fluidgallery-server` (in the
release archives, the Docker image and the desktop apps). The server starts it only while
there's work and only after AI is turned on; it reads and writes the same catalog and never
uses the network.

The server looks for the helper in `FG_AI_HELPER`, then next to its own program, then on the
`PATH`. Without it, the server works as before and the AI settings don't appear.

Build both from source with two separate commands (building them together would put the
engine into the server too, because Cargo merges the features of everything it builds at
once):

```sh
cargo build --release -p fluidgallery-server
cargo build --release -p fluidgallery-ai
```

A server without any AI code at all: `cargo build --release -p fluidgallery-server --no-default-features`.

## Tests

`cargo test -p fg-core --features infer --test ai` checks face finding, matching, grouping
and the subject mask when you point `FG_TEST_MODELS` at a folder with the three models and
`FG_TEST_FACES` at a folder holding OpenCV Zoo's
`models/face_recognition_sface/example_outputs/demo.jpg`. Photos of real people aren't kept
in this repository, so without those the tests are skipped.
