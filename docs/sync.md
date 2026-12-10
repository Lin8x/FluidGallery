# Linked devices and sync

Link FluidGallery on two devices, such as a home server and a laptop. They then keep these the same:

- favorites
- hidden items
- Recently deleted (moving to it and restoring from it)
- date fixes
- albums: names, what's in them, and deleting them

Each link can also copy photos and videos. A file goes from device X to device Y when X has **Send my photos and videos to Y** turned on and Y has **Save X's photos and videos here** turned on. Hidden items, Recently deleted and missing originals are never copied. Copied files go into a `from-devices/<device name>` folder that is added to the library. On the server that folder is inside the data folder, unless you set `incoming_folder`.

The design uses well-known libraries, but no outside security auditor has reviewed it yet.

## Linking

1. On the device that's always reachable (usually the server), open **Devices** and choose **Show a code**. The code has 12 characters, works once, and expires after 10 minutes or 5 wrong tries.
2. On the other device, choose **Enter a code**, then type the first device's address and the code.

The desktop app only listens on its own computer, so it always enters a code and never shows one.

While the code is being checked:

- Both sides turn the code into a key with Argon2id (19 MiB, 2 passes).
- Each side seals a random 32-byte value with that key (XChaCha20-Poly1305) and sends it.
- The link key is a BLAKE3-derived key from both random values and both device ids.

The code itself never crosses the network. Someone watching the traffic would have to guess the code against Argon2id before it expires.

## Syncing

The device that entered the code connects to the other one every 2 minutes, and whenever you choose **Sync now**.

Each request and each answer is sealed with the link key. It carries a random request id that the answer must echo, and a timestamp, so the two clocks must be within 10 minutes of each other. Changes are idempotent, so replaying a request does nothing.

Plain HTTP on a home network is fine, because nothing readable crosses it. HTTPS also works, for example behind a reverse proxy.

### What is sent

Changes are kept in a log that SQLite triggers write as you work.

- Each entry is one field of one thing: an item's favorite, hidden, trash or date, or an album's name, deletion or members.
- Items are matched across devices by content hash. Albums are matched by a random id.
- When two devices change the same field, the newer change wins. If both changes have the same time, the higher device id wins, so every device ends up the same.
- The state of files a device doesn't have yet is kept. It applies when the file turns up, for example after a copy or after you add a folder.
- A deleted album stays deleted.

### Copying files

- Files move in 1 MiB sealed pieces and resume where they stopped.
- The receiving side checks each finished file against its content hash before putting it in place.
- A device never asks for a file it already has, even if that file is in its trash.
