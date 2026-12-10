// Makes a preview in the browser for items the server can't decode, two at a time.
import { api } from './api.js';

let running = 0;
const queue = [];
const tried = new Map();

/** Resolves true once the server has a preview for this item. One attempt per item. */
export function clientThumb(item) {
  if (!tried.has(item.id)) {
    tried.set(item.id, new Promise((resolve) => {
      queue.push({ item, resolve });
      pump();
    }));
  }
  return tried.get(item.id);
}

function pump() {
  while (running < 2 && queue.length) {
    const { item, resolve } = queue.shift();
    running++;
    make(item)
      .then((b) => (b ? api.putThumb(item.id, b).then(() => true) : false))
      .catch(() => false)
      .then((ok) => {
        running--;
        resolve(ok);
        pump();
      });
  }
}

function toJpeg(src, w, h) {
  const k = Math.min(1, 1440 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.84));
}

function make(item) {
  const url = api.fileUrl(item.id);
  if (item.kind === 'video') {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.playsInline = true;
      const fail = () => resolve(null);
      const t = setTimeout(fail, 15000);
      v.onerror = () => { clearTimeout(t); fail(); };
      v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 3); };
      v.onseeked = async () => {
        clearTimeout(t);
        resolve(await toJpeg(v, v.videoWidth, v.videoHeight));
        v.removeAttribute('src');
        v.load();
      };
      v.src = url;
    });
  }
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = async () => resolve(await toJpeg(im, im.naturalWidth, im.naturalHeight));
    im.onerror = () => resolve(null);
    im.src = url;
  });
}
