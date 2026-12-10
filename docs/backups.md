# Encrypted backups

FluidGallery backs up your library to any folder: a USB drive, a second disk, a network share mounted on the computer, or a volume mounted into the Docker container. Everything is encrypted before it is written, so the backup folder only holds scrambled data.

The encryption uses well-known libraries (RustCrypto's XChaCha20-Poly1305 and Argon2id, and BLAKE3), but FluidGallery's backup format has **not been reviewed by an outside security auditor yet**.

## Using it

1. Open **Backups**, choose a folder and pick a passphrase (8 characters or more). Write the passphrase down: without it nobody, including you, can open the backup.
2. Choose a schedule and how many backup points to keep. The first backup starts right away.
3. **Check backup** reads every piece back and makes sure it decrypts and matches.
4. **Backup points and restore** lists past backups. Restore writes the files into a folder you choose (one subfolder per original library folder), adds them to the library, and brings back albums, favorites, hidden items and, if you want, settings. Files that are already there are never replaced.

To use a backup on another computer, choose its folder under **Set up a backup** and type its passphrase. FluidGallery connects to the existing backup instead of starting a new one.

### Keeping the key

Scheduled backups need to run without you typing the passphrase, so by default FluidGallery keeps the backup's key in its own data folder. Anyone who can read that data folder can then open the backup. If you'd rather not keep it, turn off **Keep the key on this device**: backups then run only when you start them and type the passphrase.

When a PIN protects Hidden, adding, changing or restoring a backup needs Hidden unlocked first, because backups include hidden items.

## Format (version 1)

```
fluidgallery-backup.json      format, Argon2id settings, the sealed master key, a key check
data/ab/abcdef…               chunks, named by a keyed BLAKE3 hash of their contents
snapshots/<time>-<random>     one encrypted list per backup point
```

- A random 256-bit master key is created for each backup. It is sealed with a key derived from the passphrase by Argon2id (64 MiB, 3 passes, 1 lane, 16-byte random salt).
- Separate keys for encryption, chunk names and the key check are derived from the master key with BLAKE3's key derivation.
- Files are cut into 4 MiB pieces, compressed with zstd, and sealed with XChaCha20-Poly1305 using a random 24-byte nonce. Each sealed blob starts with a 4-byte header (`FG`, format version, algorithm) that is also bound into the authentication tag, together with what the blob is (master key, chunk or snapshot).
- Chunk names are keyed hashes of the plain data, so identical pieces are stored once, and the names reveal nothing without the key. Reading a chunk checks the name again after decryption.
- A snapshot records, for each file: which library folder it came from, its path inside that folder, size, times, favorite and hidden flags, and its chunk names. It also records albums and settings (never the PIN hash, the install salt or the backup settings themselves).
- A new backup reuses the previous snapshot's chunks for files whose size and modification time haven't changed, so only new and changed files are read.
- Deleting a backup point removes chunks that no other backup point uses.

What someone holding only the backup folder can learn: roughly how much data there is, how many pieces, and when backups ran. Not file names, folder names, photo contents, locations or album names.
