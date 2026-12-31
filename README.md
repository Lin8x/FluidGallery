<div align="center">

<img src="docs/images/logo.png" width="112" height="112" alt="FluidGallery logo">

# FluidGallery

**Your photos, kept by you.**

A free gallery for your photos and videos that works on your phone, your computer and your own server.<br>No account, no ads, no tracking.

<a href="https://github.com/Lin8x/FluidGallery/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Lin8x/FluidGallery?label=release&color=3bb85f&style=for-the-badge"></a> <a href="LICENSE"><img alt="Free and open source" src="https://img.shields.io/badge/free-open%20source-7b4fe0?style=for-the-badge"></a> <img alt="no account, no tracking" src="https://img.shields.io/badge/no%20account-no%20tracking-ff2d55?style=for-the-badge"><br><a href="https://github.com/Lin8x/FluidGallery/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Lin8x/FluidGallery/total?label=downloads&style=flat-square"></a> <a href="https://github.com/Lin8x/FluidGallery/actions/workflows/ci.yml"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/Lin8x/FluidGallery/ci.yml?branch=main&label=tests&style=flat-square"></a> <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/github/license/Lin8x/FluidGallery?style=flat-square"></a>

<br>

<a href="#android"><img src="docs/images/get-android.svg" height="56" alt="Get it for Android"></a> <a href="#windows"><img src="docs/images/get-windows.svg" height="56" alt="Get it for Windows"></a> <a href="#linux"><img src="docs/images/get-linux.svg" height="56" alt="Get it for Linux"></a><br><a href="#docker-and-self-hosting"><img src="docs/images/get-docker.svg" height="56" alt="Run it with Docker"></a><br><a href="https://github.com/Lin8x/FluidGallery/releases"><img src="docs/images/get-releases.svg" height="56" alt="All releases and downloads"></a>

</div>

<br>

<p align="center">
  <img src="docs/images/card-1.webp" width="32%" alt="Your photos, where you left them. It reads the folders you already have and sorts them by date.">
  <img src="docs/images/card-2.webp" width="32%" alt="Edit now, undo next year. Filters, crop, text and layers. The original is always kept.">
  <img src="docs/images/card-3.webp" width="32%" alt="Big screens welcome. The same library on your computer, or from your own server.">
  <br><sub>FluidGallery with made-up photos.</sub>
</p>

**Contents:** [Overview](#what-is-fluidgallery) · [Features](#features) · [Installation](#installation) ([Android](#android) · [Windows](#windows) · [Linux](#linux) · [Docker](#docker-and-self-hosting)) · [Updating](#updating-and-uninstalling) · [Verifying downloads](#verifying-downloads) · [Privacy](#privacy) · [Why I made this](#why-i-made-this) · [Building from source](#building-from-source) · [Documentation](#documentation) · [License](#license)

<br>

# What is FluidGallery?

At some point your phone fills up and offers to put your photos in the cloud. You say yes, because what else are you going to do, and it works well until the free space runs out. Then there's a monthly fee, and you pay it, because by now ten years of your life is in there and getting it all back out would take a weekend.

FluidGallery leaves your photos where they are. It reads the folders you already have, sorts them by date, and lets you search, edit and share them without sending them to anyone. A photo you take shows up in it within about a second. If you stop using it one day, your photos are still sitting in the same folders.

What the cloud was good for was having a second copy, and you can still have one. FluidGallery makes encrypted backups to a drive, to your own storage, or to a cloud account you already pay for, which then holds files it can't read. If you have several devices, you can link them so your albums and favorites match everywhere.

<p align="center">
  <img src="docs/images/screenshot-library.png" width="860" alt="The FluidGallery library in a wide window and on a phone-sized one, with photos grouped by month">
  <br><sub>The same library on a computer and at phone size. The photos are made up.</sub>
</p>

<br>

# Features


<p align="center">
  <img src="docs/images/how-it-works.svg" width="600" alt="Photos fly out of a folder on your phone and line up by month. A green label says they are still on your device.">
</p>

<table>
<tr>
<td width="50%" valign="top"><h3>🖼️ See every photo</h3>Sorted by date, all in one place.</td>
<td width="50%" valign="top"><h3>🔎 Find one fast</h3>Search by name, folder or camera.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>✏️ Fix a photo</h3>Crop it, add text, or undo it a year later.</td>
<td width="50%" valign="top"><h3>🎬 Cut a video</h3>Trim it, speed it up, add music.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔒 Hide the private ones</h3>Lock them with a PIN.</td>
<td width="50%" valign="top"><h3>💾 Keep a second copy</h3>Your backups are locked, so only you can open them.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔗 Use all your devices</h3>Albums and favorites match on each one.</td>
<td width="50%" valign="top"><h3>🧹 Free up space</h3>Find doubles, screenshots and big videos.</td>
</tr>
</table>

<details>
<summary><b>See every feature</b></summary>
<br>

| | |
|---|---|
| 🖼️ **Library** | Browse by years, months or days, or by folder. Search by file name, camera, lens or folder. Drag to select, pinch to resize the grid, and hide any folder you don't want to see. |
| 📚 **Albums** | Make them, combine them, or split one up by month, camera or folder. Deleting an album keeps its photos. |
| ✏️ **Photo editor** | Filters, crop, resize, text, brushes, layers, and select tools like a magic wand. It can take out watermarks and date stamps. Every edit can be changed or undone later. [More](docs/editors.md) |
| 🎬 **Video editor** | Trim, cut and split without losing quality, change the speed, stabilize, add captions and music, and save as MP4, MOV, WebM or GIF (needs FFmpeg). |
| 🔒 **Hidden photos** | Encrypted, so other gallery apps can't see them. Lock them with a PIN or a password. [How it works](docs/hidden.md) |
| 🎭 **App lock** | A decoy PIN opens only the photos you choose, and a panic PIN erases the library on the device. Guest view shows a friend just what you picked. |
| 💾 **Backups** | Encrypted, on a schedule, and only what changed. To a folder or drive, S3, Nextcloud or WebDAV, and through rclone to Google Drive, OneDrive, Dropbox, SFTP and SMB. [More](docs/backups.md) |
| 🔗 **Linked devices** | Favorites, albums and hidden items stay the same on each one, and photos can be copied between them, encrypted end to end. [More](docs/sync.md) |
| 📤 **Sharing** | Remove the location, camera and dates before you share. From a server you can also send a link that expires, with a password if you like. |
| 🧹 **Clean up** | Finds exact duplicates, screenshots and large videos. Deleted items can be restored for 7 to 90 days, or for as long as you like. |
| 📍 **Places** | A map of where your photos were taken, drawn offline. Nothing is looked up online. |
| 🙂 **People** | Off until you turn it on. It groups faces and can remove or blur a background, all on your device after one 42 MB download. [More](docs/ai.md) |

There are light and dark themes, text sizes, keyboard shortcuts and a command palette (Ctrl+K). Android TV comes next.

</details>

<br>

# Installation

Free. No account. No ads. Pick your device to see how to install it.

<p align="center">
  <a href="#android"><img src="docs/images/get-android.svg" height="60" alt="Get it for Android"></a> <a href="#windows"><img src="docs/images/get-windows.svg" height="60" alt="Get it for Windows"></a> <a href="#linux"><img src="docs/images/get-linux.svg" height="60" alt="Get it for Linux"></a><br><a href="#docker-and-self-hosting"><img src="docs/images/get-docker.svg" height="60" alt="Run it with Docker"></a>
</p>

<p align="center">
  <a href="https://github.com/Lin8x/FluidGallery/releases"><img src="docs/images/get-releases.svg" height="60" alt="All releases and downloads"></a>
</p>

## Android

For Android 7 or newer.

<p align="center">
  <a href="https://github.com/Lin8x/FluidGallery/releases/latest"><img src="docs/images/get-github.svg" height="60" alt="Download the APK from GitHub"></a>
</p>

1. On your phone, open the [latest release](https://github.com/Lin8x/FluidGallery/releases/latest) and download the file ending in `_android.apk`.
2. Open it and tap **Install**. If your phone asks, allow installs from your browser.
3. FluidGallery asks for access to your photos and shows every folder that has some in it. Tick the ones you want. If it asks for **All files access**, that's so it can read all the folders you chose and encrypt hidden photos.

It also shows up in other apps under "Open with", "Edit with" and Share.

## Windows

<p align="center">
  <a href="https://github.com/Lin8x/FluidGallery/releases/latest"><img src="docs/images/get-github.svg" height="60" alt="Download the installer from GitHub"></a>
</p>

Get the file ending in `_x64-setup.exe` from the [latest release](https://github.com/Lin8x/FluidGallery/releases/latest) and open it. Windows may say the publisher is unknown, because the app isn't signed with a paid certificate yet. [Check the download](#verifying-downloads), then choose **More info** and **Run anyway**.

The first time it opens, it includes your Pictures and Videos folders. Closing the window quits the app.

To open photos and videos with it, go to **Settings › Apps › Default apps › FluidGallery**. Right-click a file and choose **Edit with FluidGallery** to go straight to the editor (on Windows 11 it's under **Show more options**).

## Linux

For 64-bit PCs (x86_64).

<p align="center">
  <a href="https://github.com/Lin8x/FluidGallery/releases/latest"><img src="docs/images/get-github.svg" height="60" alt="Download the .deb or AppImage from GitHub"></a>
</p>

From the [latest release](https://github.com/Lin8x/FluidGallery/releases/latest):

- **Debian or Ubuntu:** the file ending in `_amd64.deb`. Install it with `sudo apt install ./FluidGallery_*_amd64.deb`.
- **Any other Linux:** the file ending in `_amd64.AppImage`. Allow it to run (`chmod +x`), then open it.

With the `.deb`, you can make it your default photo viewer and video player in your desktop's settings, and open files from the file manager with it. An AppImage needs a tool like AppImageLauncher to show up there.

## Docker and self-hosting

Run it on a home server and open your photos from any browser. The whole server, web app included, is about 6 MB and uses about 14 MB of memory when idle.

```sh
git clone https://github.com/Lin8x/FluidGallery && cd FluidGallery
echo 'a long password' > fg-password.txt
# in docker-compose.yml, change /path/to/your/photos to your photo folder
docker compose up -d
```

Then open `http://<this machine>:8787`. The image (`ghcr.io/lin8x/fluidgallery`, for amd64 and arm64) runs as a non-root user and can't change your photos unless you allow it.

**Without Docker:** the [latest release](https://github.com/Lin8x/FluidGallery/releases/latest) also has `fluidgallery-server` for Linux (x86_64 and ARM64) and Windows. Unpack it and run `./fluidgallery-server --library ~/Pictures`. Keep `fluidgallery-ai` next to it if you want People and background removal. All the options are in [docs/server.md](docs/server.md).

## Updating and uninstalling

FluidGallery looks for a new version once a day and asks before it installs one, after checking its signature. You can turn that off in **About and updates**. [How each kind of install updates](docs/updates.md)

Uninstall it like any other app. Your photos stay in their folders. If you've hidden photos with encryption, **unhide them first or save your recovery key**, because nothing else can open them.

<br>

# Verifying downloads

Every release comes with `SHA256SUMS`, signed with the key in [docs/release-signing-key.asc](docs/release-signing-key.asc) (fingerprint `FB52 0696 4858 A542 32B9  A85B 303A 3798 8B14 FB2E`). From a copy of this repository, with the downloads next to it:

```sh
gpg --import docs/release-signing-key.asc
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

# Privacy

There's no account and no tracking. FluidGallery goes online to check for updates, and for the things you set up yourself, like backups and linked devices. **Offline mode** stops all of it with one switch. To report a security problem, see [SECURITY.md](SECURITY.md).

<br>

# Why I made this

Photos are the one thing on a phone you can't replace, and the easy way to keep them is to hand them to a company and pay rent. I wanted a gallery that was just as nice to use and left them with you.

In 2022 a man told Tim Cook that he couldn't send his mum certain videos, because he had an iPhone and she didn't, and asked if Apple would fix it. Cook's answer was ["Buy your mom an iPhone."](https://www.npr.org/2022/09/08/1121756012/iphone-android-text-message-green-blue-tim-cook) Apple had already talked about this in private. Years before, one of its executives [wrote in an email](https://www.theverge.com/2021/4/9/22375128/apple-imessage-android-eddy-cue-emails-epic-deposition) that putting iMessage on Android would make it easier for iPhone families to give their kids Android phones. The green bubble was a decision, and it sells iPhones.

Samsung does its own version of this. It ran ads making fun of Apple for taking away the headphone jack, and when it took away its own, it [quietly took the ads down](https://appleinsider.com/articles/19/08/08/samsung-removes-ads-mocking-apple-after-removing-headphone-jack).

After a while you see it everywhere. Your phone or your app won't do some ordinary thing, and you assume it must be hard. Usually it isn't. Somebody worked out that they'd make more money if you couldn't. That bothers me, because tech is the one place where a person with an idea can make almost anything, and most people only ever get to see the fences. You should have some of that freedom too.

So I want there to be free, open source versions of the apps we use every day. They should be safe, with all the code out in the open so anyone can check it. You should be able to back them up, and they should feel good enough that you'd put them on your mum's phone. I build them with AI because that's the quickest way for me to get an app to that point, keep it free, and still add the things people ask for. If something is missing or broken, [tell me](https://github.com/Lin8x/FluidGallery/issues).

If you'd like to help me keep going, you can [support me on PayPal](https://paypal.me/parprogrammer) (@parprogrammer). The apps stay free either way.

<br>

# Building from source

```sh
cd web && npm ci && npm run build && cd ..
cargo build --release -p fluidgallery-server
cargo build --release -p fluidgallery-ai      # optional: People and background removal
./target/release/fluidgallery-server --library ~/Pictures
```

Then open <http://127.0.0.1:8787>. Build the two with separate commands, as above ([why](docs/ai.md)). Opening it to other devices needs `--password-file`.

The desktop app on Linux:

```sh
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libxdo-dev
cd web && npm ci && npm run build && cd ..
cd crates/fg-desktop && npx @tauri-apps/cli@2 build --bundles deb
```

While you work on it, `npm run dev` in `web/` reloads as you type, and `cargo test && bash scripts/smoke-server.sh` runs the tests. The Android app is covered in [docs/releasing.md](docs/releasing.md#the-android-app).

# Documentation

[Architecture](docs/architecture.md) · [Server](docs/server.md) · [Backups](docs/backups.md) · [Linked devices](docs/sync.md) · [Hidden photos](docs/hidden.md) · [Editors](docs/editors.md) · [On-device AI](docs/ai.md) · [Updates](docs/updates.md) · [Releasing](docs/releasing.md) · [Mockups](mockups/README.md) · [Changelog](CHANGELOG.md)

# License

[Apache-2.0](LICENSE)
