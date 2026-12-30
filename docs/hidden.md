# Hidden

Hiding takes photos and videos out of the library, albums, search, people and memories. With
encryption on, it also takes the files away from every other app on the device.

## Turning it on

FluidGallery offers it the first time you hide something, when you open Hidden, and in **Settings ›
Privacy and security › Encrypt hidden items**. You choose a PIN or password, and get a recovery key
to save. Then everything that's hidden, including what you hid before, is encrypted in the
background.

**Keep the recovery key somewhere other than this device.** It's the only way in if you forget the
PIN, erase FluidGallery or remove the app. Nobody can make another one for you. With Hidden
unlocked, **New recovery key** in the same place replaces it.

- **Forgot the PIN?** Tap **Forgot it?** on the lock screen and enter the recovery key.
- **Reinstalled?** Add the same folders again and open Hidden. It offers to bring the items back.

## PIN or password

A PIN has 4 to 256 digits, a password 8 to 256 characters of any kind. No mix of characters is
required, and the first ones anybody would try are refused. This follows
[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html). After three wrong tries each
new one has to wait longer, also after a restart; Settings can change that.

Those waits only work inside FluidGallery. Someone who copies the app's private data off the device
can try PINs on a computer of their own. Each try is made slow, but a PIN of 4 to 6 digits can still
be found that way. Use a long password if that matters to you.

## What's protected

| | |
|---|---|
| Photo or video, previews, the original kept by an edit | Encrypted |
| Name, folder, place, camera | Encrypted |
| Date, size, dimensions, album, favorite, a fingerprint of the content, faces found before | In the catalog, in the app's private data. Not encrypted |
| Copies elsewhere: Google Photos, chats, a camera's own cloud, another device | Not touched. Delete them there |

Deleting a file doesn't wipe the storage it was on, so special recovery tools may find pieces of a
photo from before it was hidden. Phones that encrypt their storage, which is all recent ones, make
that much harder.

While Hidden is open, photos are decrypted in memory and never cached by the browser. Videos being
cut or stripped of details, and photos whose background is being removed, use a readable copy in the
app's private data that's deleted right after.

## Files opened from another app

Opening a photo or video from another app with FluidGallery only shows it. It doesn't join the
library, so FluidCamera's private captures stay private. When you close it, FluidGallery forgets it
and deletes the copy it made to show it. It's kept only if you made it a favorite, hid it, put it in
an album, or saved an edit that the other app couldn't take back. **Share** to FluidGallery does add
the photo to the library.

Up to 0.10.0, opening a file did add it. The first start after the update moves FluidCamera's
private captures that got in that way to Hidden, where you can check and delete them.

## How it works

- Each file is encrypted with XChaCha20-Poly1305 in pieces of 256 KiB, so videos can be played and
  searched through without decrypting all of it. Each has its own key, sealed to a public key
  (X25519). That's why hiding works while Hidden is locked.
- The private key is stored twice: sealed with a key made from the PIN by Argon2id (64 MiB, 3
  passes), and sealed with the 160-bit recovery key.
- The files are in `.fluidgallery-hidden` in the library folder they came from, as `.fgh`, with a
  copy of the private key that only the recovery key opens. Nothing there is made from the PIN. On
  Android that folder stays when the app is removed. **Don't delete it.**
- A photo is only removed from its folder after the encrypted copy was written, read back and
  compared. If the original can't be removed, for example because Android's "All files access" is
  off, the encrypted copy goes and the photo stays as it was.

The panic PIN and erasing after wrong tries also forget the key. Encrypted hidden items then open
only with the recovery key, or are deleted if you chose that.
