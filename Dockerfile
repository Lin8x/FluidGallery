# FluidGallery server: static binaries on an empty base image. The server is one small
# program; fluidgallery-ai next to it runs the optional on-device AI (People, background
# removal) and is started only when that is switched on.
# Build:  docker build -t fluidgallery .
# Run:    see docker-compose.yml

FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM rust:1-alpine AS server
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates/ crates/
COPY --from=web /src/web/dist web/dist
# Two separate builds on purpose: building both at once would pull the AI engine into the
# server too (Cargo merges features of everything built together).
RUN cargo build --release --locked -p fluidgallery-server \
 && cargo build --release --locked -p fluidgallery-ai \
 && mkdir -p /out/data && cp target/release/fluidgallery-server target/release/fluidgallery-ai /out/

FROM scratch
COPY --from=server /out/fluidgallery-server /out/fluidgallery-ai /
# rclone, for backups to Google Drive, OneDrive, Dropbox, SFTP, SMB and the other services it
# reaches (S3 and WebDAV don't need it), with the CA certificates it uses.
COPY --from=rclone/rclone:1 /usr/local/bin/rclone /rclone
COPY --from=rclone/rclone:1 /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=server --chown=65532:65532 /out/data /data
USER 65532:65532
ENV FG_DATA=/data FG_BIND=0.0.0.0:8787 FG_LIBRARY=/photos
ENV RCLONE_CONFIG=/data/rclone/rclone.conf RCLONE_CACHE_DIR=/data/rclone/cache
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s CMD ["/fluidgallery-server", "--healthcheck"]
ENTRYPOINT ["/fluidgallery-server"]
