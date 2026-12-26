# Running the server

`fluidgallery-server` serves the web app, the API and the thumbnail cache from one process.

| Option | Environment | Default | What it does |
| --- | --- | --- | --- |
| `--data DIR` | `FG_DATA` | `~/.local/share/fluidgallery` (`/data` in Docker) | Catalog (`catalog.db`) and thumbnails (`thumbs/`) |
| `--library DIR` (repeatable) | `FG_LIBRARY` (`:`-separated) | none | Photo folders to include. More can be added in Settings. |
| `--bind ADDR` | `FG_BIND` | `127.0.0.1:8787` | Where to listen |
| `--password-file FILE` | `FG_PASSWORD_FILE` | none | Password for signing in (8+ characters). Required unless bound to loopback. |
| `--scan-minutes N` | `FG_SCAN_MINUTES` | `60` | Rescan every N minutes; `0` = only on request. New and changed files in the library folders are picked up at once anyway (the folders are watched); this is for folders that can't be watched, such as network shares |
| `--read-only` | `FG_READ_ONLY=1` | off | Never change or delete files on disk |
| `--healthcheck` | | | Exit 0 if a server on `--bind` answers |

## Security

- Sign-in sessions are random 256-bit tokens in an `HttpOnly`, `SameSite=Strict` cookie, kept in
  memory only; restarting the server signs everyone out. Wrong passwords trigger a growing wait.
- Put the server behind a reverse proxy with HTTPS for access over the internet. When the proxy
  sends `X-Forwarded-Proto: https`, cookies are marked `Secure`.
- Hidden items, including their thumbnails and files, are refused until the PIN is entered. The
  PIN or password is stored stretched with Argon2id. The server makes each wrong try wait
  longer, and remembers the count over a restart.
- With encryption turned on in the app, hidden files are encrypted on disk with a key the server
  only holds in memory while somebody has Hidden open. See [hidden.md](hidden.md).
- Every response carries a strict Content-Security-Policy, `nosniff`, `no-referrer` and
  `frame-ancestors 'none'`.
- The rest of the catalog and library isn't encrypted at rest. Backups and sync are.

## Video

With FFmpeg on the `PATH` (or set `FG_FFMPEG`), the server makes video thumbnails and can
share videos without their details. Without it, the web app makes video thumbnails in your
browser and sends them back. The Docker image ships without FFmpeg to stay small.

## Backups of the server itself

Back up the data folder. `catalog.db` holds albums, favorites, hidden flags and settings; the
thumbnails can be rebuilt (except the saved previews of originals that are gone).
