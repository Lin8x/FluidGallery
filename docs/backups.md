# Encrypted backups

FluidGallery backs up your library to a folder (a USB drive, a second disk, a network share mounted on the computer, or a volume mounted into the Docker container) or to a storage service: S3 and S3-compatible storage, Nextcloud and other WebDAV servers, and through rclone Google Drive, OneDrive, Dropbox, SFTP, SMB, FTP and more. Everything is encrypted before it is sent, so the backup place only holds scrambled data.

The encryption uses well-known libraries (RustCrypto's XChaCha20-Poly1305 and Argon2id, and BLAKE3), but FluidGallery's backup format has **not been reviewed by an outside security auditor yet**.

## Using it

1. Open **Backups**, choose where to keep the backup (see below) and pick a passphrase (8 characters or more). Write the passphrase down: without it nobody, including you, can open the backup.
2. Choose a schedule and how many backup points to keep. The first backup starts right away.
3. **Check backup** reads every piece back and makes sure it decrypts and matches.
4. **Backup points and restore** lists past backups. Restore writes the files into a folder you choose (one subfolder per original library folder), adds them to the library, and brings back albums, favorites, hidden items and, if you want, settings. Files that are already there are never replaced.

To use a backup on another computer, choose the same place under **Set up a backup** and type its passphrase. FluidGallery connects to the existing backup instead of starting a new one.

## Where backups can go

| Place | What you need |
|---|---|
| A folder or drive | Its full path, for example `/mnt/usb/photos-backup` or `/backups` in Docker |
| S3: Amazon S3, Backblaze B2, Cloudflare R2, Wasabi, MinIO and other S3-compatible storage | Bucket, access key ID and secret key; the region; the endpoint for anything but Amazon (R2: `https://<account id>.r2.cloudflarestorage.com`) |
| Nextcloud, ownCloud or another WebDAV server | The folder's address, user name and password. For Nextcloud use `https://<server>/remote.php/dav/files/<user>/<folder>` and an app password (Settings › Security) |
| Google Drive, OneDrive, Dropbox, Box, pCloud, iCloud Drive, Proton Drive, MEGA and others | rclone, with the account set up once in `rclone config` (below) |
| SFTP, a Windows or NAS share (SMB), FTP | Server, user name, password and folder (for SMB: the share and folder, like `photos/backup`). Uses rclone, but nothing needs setting up in it |

S3 and WebDAV are built in, so they work everywhere, including the Android app. The others use [rclone](https://rclone.org) on the computer running FluidGallery: the Docker image includes it, and on Windows, macOS and Linux install it from [rclone.org/install](https://rclone.org/install/) (FluidGallery looks for `rclone` next to its own program, then on the `PATH`, or where `FG_RCLONE` points). While a backup task runs, FluidGallery starts `rclone serve webdav` on a private local port with a one-time password, and stops it afterwards.

### Signing in to Google Drive, OneDrive, Dropbox and others

These services need you to sign in through their own page, which rclone handles:

1. On the computer running FluidGallery, run `rclone config` (in Docker: `docker compose exec -it fluidgallery /rclone config`; its settings are kept in the data volume).
2. Choose `n` for a new remote, give it a name such as `gdrive`, and pick the service.
3. Accept the defaults. When it asks to use a web browser, say yes on a computer with a browser; on a server without one, say no and follow its instructions to run `rclone authorize` on another computer and paste the result.
4. In **Backups**, choose **Google Drive, OneDrive, Dropbox…**, pick the remote and a folder.

If a sign-in expires, run `rclone config reconnect <name>:`.

### Passwords for services

The service's password or secret key is kept in FluidGallery's data folder, like the backup key, and is never sent back to the web app. After changing it on the service, use **Change password** on the backup. Give FluidGallery its own key or app password that can only reach the backup bucket or folder where the service allows that. The backup's contents stay encrypted whatever the service's password is.

### Keeping the key

Scheduled backups need to run without you typing the passphrase, so by default FluidGallery keeps the backup's key in its own data folder. Anyone who can read that data folder can then open the backup. If you'd rather not keep it, turn off **Keep the key on this device**: backups then run only when you start them and type the passphrase.

When a PIN protects Hidden, adding, changing or restoring a backup needs Hidden unlocked first, because backups include hidden items. An encrypted hidden item goes into the backup as the photo itself, protected by the backup's own passphrase. While Hidden is locked, a scheduled backup keeps the copy it already has, or stores the encrypted file, which needs the recovery key of Hidden to open.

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
