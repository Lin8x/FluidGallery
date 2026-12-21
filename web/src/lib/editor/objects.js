// Objects that sit on top of the photo and can be moved, resized and turned: text, photos,
// stickers and shapes. Each is plain JSON in the recipe's layer list, positioned by its
// center (x, y as fractions of the picture) with a rotation in degrees. Sizes are in
// thousandths of the picture's short side, so they look the same at any resolution.

export const FONTS = {
  sans: 'Inter, system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
  hand: '"Comic Sans MS", "Segoe Print", "Bradley Hand", cursive',
  display: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Franklin Gothic Bold", sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", Nunito, "Varela Round", system-ui, sans-serif',
  typewriter: '"American Typewriter", "Courier New", Courier, monospace',
  script: '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive',
  condensed: '"Arial Narrow", "Roboto Condensed", "Helvetica Neue Condensed", sans-serif',
  elegant: 'Didot, "Bodoni 72", "Playfair Display", Georgia, serif',
};
export const FONT_NAMES = [
  ['sans', 'Modern'], ['serif', 'Classic'], ['display', 'Strong'], ['rounded', 'Rounded'], ['typewriter', 'Typewriter'],
  ['script', 'Script'], ['hand', 'Handwriting'], ['condensed', 'Condensed'], ['elegant', 'Elegant'], ['mono', 'Mono'],
];
export const TEXT_FX = [['none', 'None'], ['shadow', 'Shadow'], ['outline', 'Outline'], ['neon', 'Neon'], ['hollow', 'Hollow'], ['echo', 'Echo'], ['lift', 'Lift']];

/** Object layers: the kinds that can be picked up, resized and turned. */
export const OBJECT_TYPES = new Set(['text', 'image', 'sticker', 'shape']);

// ---------- stickers ----------

export const STICKERS = [
  // kind, label, emoji shown on the button
  ['location', 'Location', '📍'],
  ['music', 'Music', '🎵'],
  ['weather', 'Weather', '⛅'],
  ['time', 'Time', '🕘'],
  ['date', 'Date', '📅'],
  ['mention', 'Mention', '@'],
  ['hashtag', 'Hashtag', '#'],
  ['link', 'Link', '🔗'],
  ['poll', 'Poll', '📊'],
  ['countdown', 'Countdown', '⏳'],
  ['quote', 'Quote', '❝'],
];
/** How many looks each sticker has. Tapping a selected sticker moves to the next one. */
export const STYLES = { location: 4, mention: 4, hashtag: 4, link: 4, music: 4, weather: 4, time: 4, date: 3, poll: 2, countdown: 2, quote: 3, emoji: 1 };

export const WEATHER = [
  ['sun', '☀️', 'Sunny'], ['partly', '⛅', 'Partly cloudy'], ['cloud', '☁️', 'Cloudy'], ['rain', '🌧️', 'Rain'],
  ['storm', '⛈️', 'Storm'], ['snow', '❄️', 'Snow'], ['fog', '🌫️', 'Fog'], ['wind', '💨', 'Windy'], ['night', '🌙', 'Clear night'],
];

export const EMOJI = [
  '😀', '😂', '🥹', '😍', '🥰', '😎', '🤩', '😜', '🤔', '😴', '😭', '😱', '🥳', '😇', '🙌', '👏',
  '👍', '✌️', '🤞', '💪', '🙏', '👀', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '✨',
  '⭐', '🌟', '🔥', '💯', '🎉', '🎂', '🎁', '🎈', '🌈', '☀️', '🌙', '⚡', '❄️', '🌊', '🌸', '🌻',
  '🍀', '🌴', '🍕', '🍔', '🍦', '☕', '🍹', '🍾', '⚽', '🏀', '🎮', '🎧', '📸', '✈️', '🚗', '🏖️',
  '🏔️', '🐶', '🐱', '🦋', '🐾', '👑', '💎', '💋', '👻', '💀', '🤖', '👽', '🎄', '🎃', '💤', '💥',
];

export const SHAPE_KINDS = [
  ['rect', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['triangle', 'Triangle'], ['star', 'Star'],
  ['heart', 'Heart'], ['diamond', 'Diamond'], ['hexagon', 'Hexagon'], ['arrow', 'Arrow'], ['line', 'Line'], ['bubble', 'Speech'], ['burst', 'Burst'],
];

const pad2 = (n) => String(n).padStart(2, '0');

/** A new sticker, filled in from the photo where it can be (its date and time). */
export function newSticker(kind, item, extra = {}) {
  const d = new Date((item?.taken || Date.now() / 1000) * 1000);
  const base = { t: 'sticker', kind, x: 0.5, y: 0.5, s: 1, rot: 0, style: 0 };
  switch (kind) {
    case 'location': return { ...base, text: 'Add a place' };
    case 'mention': return { ...base, text: '@someone' };
    case 'hashtag': return { ...base, text: '#hashtag' };
    case 'link': return { ...base, text: 'example.com' };
    case 'music': return { ...base, title: 'Song title', artist: 'Artist' };
    case 'weather': return { ...base, temp: 21, unit: 'C', icon: 'sun', place: '' };
    case 'time': return { ...base, text: `${d.getHours() % 12 || 12}:${pad2(d.getMinutes())}`, ampm: d.getHours() < 12 ? 'AM' : 'PM' };
    case 'date': return { ...base, ts: Math.floor(d.getTime() / 1000) };
    case 'poll': return { ...base, q: 'Ask a question…', a: 'Yes', b: 'No' };
    case 'countdown': return { ...base, title: 'Countdown', when: '' };
    case 'quote': return { ...base, text: 'Something worth remembering', by: '' };
    case 'emoji': return { ...base, ch: extra.ch || '😀', s: 1.6 };
    default: return { ...base, ...extra };
  }
}

export function newShape(kind) {
  const line = kind === 'line' || kind === 'arrow';
  return { t: 'shape', kind, x: 0.5, y: 0.5, w: line ? 420 : 300, h: line ? 40 : kind === 'bubble' ? 240 : 300, rot: 0, fill: line ? '' : '#ffffff', stroke: line ? '#ffffff' : '', sw: line ? 12 : 8, r: kind === 'rounded' ? 40 : 0 };
}

export function newText(extra = {}) {
  return { t: 'text', text: 'Tap to type', x: 0.5, y: 0.5, size: 70, rot: 0, color: '#ffffff', font: 'sans', bold: true, shadow: true, bg: '', bgLines: true, align: 'center', fx: 'none', ...extra };
}

// ---------- drawing ----------

function rr(x, X, Y, w, h, r) {
  x.beginPath();
  if (x.roundRect) x.roundRect(X, Y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else x.rect(X, Y, w, h);
}

function igGradient(x, X, Y, w, h) {
  const g = x.createLinearGradient(X, Y + h, X + w, Y);
  g.addColorStop(0, '#feda75');
  g.addColorStop(0.25, '#fa7e1e');
  g.addColorStop(0.5, '#d62976');
  g.addColorStop(0.75, '#962fbf');
  g.addColorStop(1, '#4f5bd5');
  return g;
}

function font(x, px, weight = 700, family = FONTS.sans) {
  x.font = `${weight} ${px}px ${family}`;
}

function shadowOn(x, F, k = 1) {
  x.shadowColor = `rgba(0,0,0,${0.35 * k})`;
  x.shadowBlur = F * 0.25;
  x.shadowOffsetY = F * 0.05;
}
function shadowOff(x) {
  x.shadowColor = 'transparent';
  x.shadowBlur = 0;
  x.shadowOffsetY = 0;
}

/**
 * A pill or card with an optional icon and text, in one of four looks:
 * 0 white with colorful text, 1 no card with white text, 2 dark, 3 colorful with white text.
 */
function pill(x, F, icon, text, style) {
  font(x, F, 800);
  const tw = x.measureText(text).width;
  const iw = icon ? F * 1.15 : 0;
  const padX = F * 0.55, h = F * 1.75;
  const w = tw + iw + padX * 2;
  const X = -w / 2, Y = -h / 2;
  if (style !== 1) {
    shadowOn(x, F, 0.7);
    rr(x, X, Y, w, h, F * 0.4);
    x.fillStyle = style === 0 ? '#ffffff' : style === 2 ? 'rgba(20,20,22,.88)' : igGradient(x, X, Y, w, h);
    x.fill();
    shadowOff(x);
  } else shadowOn(x, F);
  const tx = X + padX + iw;
  x.textBaseline = 'middle';
  x.textAlign = 'left';
  if (icon) {
    font(x, F * 0.95, 400);
    x.fillStyle = '#fff';
    x.fillText(icon, X + padX - F * 0.05, F * 0.04);
    font(x, F, 800);
  }
  x.fillStyle = style === 0 ? igGradient(x, tx, Y, tw, h) : '#ffffff';
  x.fillText(text, tx, F * 0.04);
  shadowOff(x);
  return [w, h];
}

function musicSticker(x, l, F, assets) {
  const title = l.title || 'Song title', artist = l.artist || '';
  const style = l.style || 0;
  if (style === 2) return pill(x, F * 0.8, '🎵', artist ? `${title} · ${artist}` : title, 2);
  if (style === 3) {
    // Lyrics look: big bold title with the artist under it.
    font(x, F * 1.3, 900);
    const tw = x.measureText(title).width;
    font(x, F * 0.6, 600);
    const aw = x.measureText(`♫ ${artist}`).width;
    const w = Math.max(tw, aw) + F * 0.4, h = F * 2.6;
    shadowOn(x, F);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    font(x, F * 1.3, 900);
    x.fillText(title, 0, -F * 0.4);
    font(x, F * 0.6, 600);
    x.globalAlpha *= 0.85;
    if (artist) x.fillText(`♫ ${artist}`, 0, F * 0.75);
    shadowOff(x);
    return [w, h];
  }
  const dark = style === 1;
  const cs = F * 2.2; // cover size
  const pad = F * 0.45;
  font(x, F * 0.8, 800);
  const tw = x.measureText(title).width;
  font(x, F * 0.65, 500);
  const aw = x.measureText(artist).width;
  const w = pad * 3 + cs + Math.max(tw, aw, F * 3), h = cs + pad * 2;
  const X = -w / 2, Y = -h / 2;
  shadowOn(x, F, 0.7);
  rr(x, X, Y, w, h, F * 0.45);
  x.fillStyle = dark ? 'rgba(20,20,22,.9)' : '#fff';
  x.fill();
  shadowOff(x);
  // The cover: a chosen photo, or a colorful square with a note.
  const cx = X + pad, cy = Y + pad;
  const cover = l.cover && assets[l.cover];
  x.save();
  rr(x, cx, cy, cs, cs, F * 0.25);
  x.clip();
  if (cover) {
    const k = Math.max(cs / cover.width, cs / cover.height);
    x.drawImage(cover, cx + (cs - cover.width * k) / 2, cy + (cs - cover.height * k) / 2, cover.width * k, cover.height * k);
  } else {
    x.fillStyle = igGradient(x, cx, cy, cs, cs);
    x.fillRect(cx, cy, cs, cs);
    font(x, F * 1.1, 700);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.fillText('♫', cx + cs / 2, cy + cs / 2);
  }
  x.restore();
  const tx = cx + cs + pad;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  font(x, F * 0.8, 800);
  x.fillStyle = dark ? '#fff' : '#111';
  x.fillText(title, tx, -F * 0.45);
  font(x, F * 0.65, 500);
  x.fillStyle = dark ? '#b8bcc4' : '#6b7079';
  x.fillText(artist, tx, F * 0.35);
  // A little sound wave.
  x.fillStyle = dark ? '#fff' : '#111';
  for (let i = 0; i < 5; i++) {
    const bh = F * (0.2 + 0.35 * Math.abs(Math.sin(i * 1.7 + 0.6)));
    x.fillRect(tx + i * F * 0.22, F * 0.95 - bh / 2, F * 0.12, bh);
  }
  return [w, h];
}

function weatherSticker(x, l, F) {
  const icon = (WEATHER.find((w) => w[0] === l.icon) || WEATHER[0])[1];
  const temp = `${Math.round(+l.temp || 0)}°${l.unit === 'F' ? 'F' : 'C'}`;
  const style = l.style || 0;
  if (style === 1) return pill(x, F, icon, temp, 0);
  if (style === 3) return pill(x, F, icon, temp, 1);
  x.textBaseline = 'middle';
  if (style === 0) {
    // Big temperature with the icon beside it.
    font(x, F * 2.2, 800);
    const tw = x.measureText(temp).width;
    const iw = F * 2.1;
    const w = tw + iw + F * 0.3, h = F * 2.6;
    shadowOn(x, F);
    x.textAlign = 'left';
    font(x, F * 1.8, 400);
    x.fillText(icon, -w / 2, F * 0.05);
    font(x, F * 2.2, 800);
    x.fillStyle = '#fff';
    x.fillText(temp, -w / 2 + iw + F * 0.3, F * 0.1);
    shadowOff(x);
    return [w, h];
  }
  // 2: a card with the place.
  const place = l.place || (WEATHER.find((w) => w[0] === l.icon) || WEATHER[0])[2];
  font(x, F * 1.6, 800);
  const tw = x.measureText(temp).width;
  font(x, F * 0.6, 600);
  const pw = x.measureText(place).width;
  const w = Math.max(tw + F * 2, pw) + F * 1.2, h = F * 3.4;
  shadowOn(x, F, 0.7);
  rr(x, -w / 2, -h / 2, w, h, F * 0.5);
  const g = x.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#4aa3ff');
  g.addColorStop(1, '#1d5fd6');
  x.fillStyle = g;
  x.fill();
  shadowOff(x);
  x.textAlign = 'center';
  font(x, F * 1.2, 400);
  x.fillText(icon, -tw / 2 - F * 0.3, -F * 0.35);
  font(x, F * 1.6, 800);
  x.fillStyle = '#fff';
  x.fillText(temp, F * 0.7, -F * 0.3);
  font(x, F * 0.6, 600);
  x.fillStyle = 'rgba(255,255,255,.85)';
  x.fillText(place, 0, F * 1.05);
  return [w, h];
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function dateSticker(x, l, F) {
  const d = new Date((l.ts || 0) * 1000);
  const style = l.style || 0;
  if (style === 0) return pill(x, F * 0.9, '', `${DAYS[d.getDay()].slice(0, 3)} · ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`, 0);
  if (style === 2) {
    font(x, F * 1.1, 800);
    const a = DAYS[d.getDay()], b = `${MONTHS[d.getMonth()]} ${d.getDate()} ${d.getFullYear()}`;
    const w = Math.max(x.measureText(a).width, x.measureText(b).width * 0.6) + F * 0.4, h = F * 2.4;
    shadowOn(x, F);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.fillText(a, 0, -F * 0.35);
    font(x, F * 0.65, 600);
    x.fillText(b, 0, F * 0.7);
    shadowOff(x);
    return [w, h];
  }
  // 1: a calendar page.
  const w = F * 3.4, h = F * 3.8, hh = F * 1.1;
  shadowOn(x, F, 0.7);
  rr(x, -w / 2, -h / 2, w, h, F * 0.45);
  x.fillStyle = '#fff';
  x.fill();
  shadowOff(x);
  x.save();
  rr(x, -w / 2, -h / 2, w, h, F * 0.45);
  x.clip();
  x.fillStyle = '#ff3b30';
  x.fillRect(-w / 2, -h / 2, w, hh);
  x.restore();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  font(x, F * 0.6, 800);
  x.fillStyle = '#fff';
  x.fillText(MONTHS[d.getMonth()], 0, -h / 2 + hh / 2);
  font(x, F * 1.9, 800);
  x.fillStyle = '#111';
  x.fillText(String(d.getDate()), 0, F * 0.35);
  font(x, F * 0.4, 600);
  x.fillStyle = '#8a8f98';
  x.fillText(DAYS[d.getDay()], 0, h / 2 - F * 0.4);
  return [w, h];
}

function timeSticker(x, l, F) {
  const t = l.text || '12:00';
  const style = l.style || 0;
  if (style === 3) return pill(x, F, '', `${t} ${l.ampm || ''}`.trim(), 3);
  if (style === 1) return pill(x, F, '🕘', `${t} ${l.ampm || ''}`.trim(), 0);
  x.textBaseline = 'middle';
  x.textAlign = 'center';
  if (style === 2) {
    // Digital clock with a glow.
    font(x, F * 2, 700, FONTS.mono);
    const w = x.measureText(t).width + F, h = F * 2.6;
    rr(x, -w / 2, -h / 2, w, h, F * 0.3);
    x.fillStyle = 'rgba(10,10,12,.85)';
    x.fill();
    x.shadowColor = '#3cff9c';
    x.shadowBlur = F * 0.5;
    x.fillStyle = '#7dffbf';
    x.fillText(t, 0, F * 0.05);
    shadowOff(x);
    return [w, h];
  }
  font(x, F * 2.4, 800);
  const w = x.measureText(t).width + F * 0.3;
  shadowOn(x, F);
  x.fillStyle = '#fff';
  x.fillText(t, 0, 0);
  font(x, F * 0.55, 700);
  if (l.ampm) x.fillText(l.ampm, 0, F * 1.45);
  shadowOff(x);
  return [w, F * 3.4];
}

function wrapLines(x, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (line && x.measureText(t).width > maxW) {
        out.push(line);
        line = word;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

function cardSticker(x, F, w, h, dark) {
  shadowOn(x, F, 0.7);
  rr(x, -w / 2, -h / 2, w, h, F * 0.5);
  x.fillStyle = dark ? 'rgba(20,20,22,.9)' : '#fff';
  x.fill();
  shadowOff(x);
}

function pollSticker(x, l, F) {
  const w = F * 9;
  font(x, F * 0.8, 800);
  const q = wrapLines(x, l.q || '', w - F * 1.2);
  const qh = q.length * F * 1.05;
  const h = qh + F * 3.2;
  const dark = (l.style || 0) === 1;
  cardSticker(x, F, w, h, dark);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = dark ? '#fff' : '#111';
  q.forEach((t, i) => x.fillText(t, 0, -h / 2 + F * 0.9 + i * F * 1.05));
  const by = -h / 2 + qh + F * 1.1, bw = (w - F * 1.5) / 2, bh = F * 1.6;
  [[l.a || 'Yes', -bw / 2 - F * 0.25], [l.b || 'No', bw / 2 + F * 0.25]].forEach(([t, cx]) => {
    rr(x, cx - bw / 2, by, bw, bh, F * 0.4);
    x.fillStyle = dark ? 'rgba(255,255,255,.12)' : '#f1f2f5';
    x.fill();
    font(x, F * 0.85, 800);
    x.fillStyle = igGradient(x, cx - bw / 2, by, bw, bh);
    x.fillText(t, cx, by + bh / 2);
  });
  return [w, h];
}

function countdownSticker(x, l, F) {
  const w = F * 8, h = F * 3.4;
  const dark = (l.style || 0) === 1;
  cardSticker(x, F, w, h, dark);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  font(x, F * 0.75, 800);
  x.fillStyle = dark ? '#fff' : '#111';
  x.fillText((l.title || 'Countdown').toUpperCase(), 0, -F * 0.85);
  font(x, F * 1.1, 800);
  x.fillStyle = igGradient(x, -w / 2, -h / 2, w, h);
  x.fillText(l.when || '00 : 00 : 00', 0, F * 0.5);
  return [w, h];
}

function quoteSticker(x, l, F) {
  const style = l.style || 0;
  const maxW = F * 10;
  font(x, F * 0.9, 600, FONTS.elegant);
  const lines = wrapLines(x, `“${l.text || ''}”`, maxW);
  const lw = Math.max(...lines.map((t) => x.measureText(t).width));
  const w = lw + F * 1.6, h = lines.length * F * 1.25 + (l.by ? F * 1.1 : 0) + F * 1.4;
  if (style === 0) cardSticker(x, F, w, h, false);
  else if (style === 2) {
    shadowOn(x, F, 0.7);
    rr(x, -w / 2, -h / 2, w, h, F * 0.5);
    x.fillStyle = igGradient(x, -w / 2, -h / 2, w, h);
    x.fill();
    shadowOff(x);
  } else shadowOn(x, F);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = style === 0 ? '#111' : '#fff';
  font(x, F * 0.9, 600, FONTS.elegant);
  const top = -h / 2 + F * 0.7 + F * 0.62;
  lines.forEach((t, i) => x.fillText(t, 0, top + i * F * 1.25));
  if (l.by) {
    font(x, F * 0.55, 600);
    x.globalAlpha *= 0.75;
    x.fillText(`— ${l.by}`, 0, top + lines.length * F * 1.25 + F * 0.2);
  }
  shadowOff(x);
  return [w, h];
}

function sticker(x, l, unit, assets) {
  const F = 60 * unit * (l.s || 1);
  const st = l.style || 0;
  switch (l.kind) {
    case 'emoji': {
      font(x, F * 1.6, 400);
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(l.ch || '😀', 0, F * 0.1);
      const w = x.measureText(l.ch || '😀').width;
      return [Math.max(w, F * 1.6), F * 1.9];
    }
    case 'location': return pill(x, F, st === 0 ? '📍' : '📍', (l.text || '').toUpperCase(), st);
    case 'mention': return pill(x, F, '', (l.text || '').toUpperCase(), st);
    case 'hashtag': return pill(x, F, '', (l.text || '').toUpperCase(), st);
    case 'link': return pill(x, F * 0.85, '🔗', (l.text || '').toUpperCase(), st);
    case 'music': return musicSticker(x, l, F, assets);
    case 'weather': return weatherSticker(x, l, F);
    case 'time': return timeSticker(x, l, F);
    case 'date': return dateSticker(x, l, F);
    case 'poll': return pollSticker(x, l, F);
    case 'countdown': return countdownSticker(x, l, F);
    case 'quote': return quoteSticker(x, l, F);
    default: return [F, F];
  }
}

// ---------- shapes ----------

function shapePath(x, kind, w, h, r) {
  const X = -w / 2, Y = -h / 2;
  x.beginPath();
  switch (kind) {
    case 'rounded':
    case 'rect':
      if (r && x.roundRect) x.roundRect(X, Y, w, h, Math.min(r, w / 2, h / 2));
      else x.rect(X, Y, w, h);
      break;
    case 'circle': x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); break;
    case 'triangle': x.moveTo(0, Y); x.lineTo(-X, -Y); x.lineTo(X, -Y); x.closePath(); break;
    case 'diamond': x.moveTo(0, Y); x.lineTo(-X, 0); x.lineTo(0, -Y); x.lineTo(X, 0); x.closePath(); break;
    case 'hexagon':
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = (Math.cos(a) * w) / 2, py = (Math.sin(a) * h) / 2;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath();
      break;
    case 'star':
    case 'burst': {
      const n = kind === 'star' ? 5 : 12, inner = kind === 'star' ? 0.42 : 0.72;
      for (let i = 0; i < n * 2; i++) {
        const a = (Math.PI / n) * i - Math.PI / 2;
        const k = i % 2 ? inner : 1;
        const px = (Math.cos(a) * w * k) / 2, py = (Math.sin(a) * h * k) / 2;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath();
      break;
    }
    case 'heart':
      x.moveTo(0, Y + h * 0.3);
      x.bezierCurveTo(0, Y, X, Y, X, Y + h * 0.32);
      x.bezierCurveTo(X, Y + h * 0.62, -w * 0.05, Y + h * 0.78, 0, -Y);
      x.bezierCurveTo(w * 0.05, Y + h * 0.78, -X, Y + h * 0.62, -X, Y + h * 0.32);
      x.bezierCurveTo(-X, Y, 0, Y, 0, Y + h * 0.3);
      x.closePath();
      break;
    case 'bubble': {
      const bh = h * 0.78, rad = Math.min(w, bh) * 0.25;
      if (x.roundRect) x.roundRect(X, Y, w, bh, rad);
      else x.rect(X, Y, w, bh);
      x.moveTo(X + w * 0.2, Y + bh - 1);
      x.lineTo(X + w * 0.12, -Y);
      x.lineTo(X + w * 0.38, Y + bh - 1);
      x.closePath();
      break;
    }
    case 'line':
      x.moveTo(X, 0);
      x.lineTo(-X, 0);
      break;
    case 'arrow':
      x.moveTo(X, 0);
      x.lineTo(-X - h * 0.1, 0);
      break;
  }
}

function shape(x, l, unit) {
  const w = (l.w || 300) * unit, h = (l.h || 300) * unit;
  const sw = (l.sw ?? 8) * unit;
  shapePath(x, l.kind, w, h, (l.r || 0) * unit);
  if (l.shadow) shadowOn(x, Math.min(w, h) * 0.3);
  const line = l.kind === 'line' || l.kind === 'arrow';
  if (l.fill && !line) {
    x.fillStyle = l.fill;
    x.fill();
    shadowOff(x);
  }
  if (line || l.stroke) {
    x.strokeStyle = l.stroke || l.fill || '#fff';
    x.lineWidth = Math.max(1, sw);
    x.lineJoin = 'round';
    x.lineCap = 'round';
    x.stroke();
  }
  if (l.kind === 'arrow') {
    const hl = Math.max(sw * 3.2, h * 0.5);
    x.beginPath();
    x.moveTo(w / 2, 0);
    x.lineTo(w / 2 - hl, -hl * 0.6);
    x.lineTo(w / 2 - hl, hl * 0.6);
    x.closePath();
    x.fillStyle = l.stroke || '#fff';
    x.fill();
  }
  shadowOff(x);
  return [w, line ? Math.max(h, sw * 4) : h];
}

// ---------- text ----------

function textObj(x, l, unit) {
  const size = l.size * unit;
  const fam = FONTS[l.font] || FONTS.sans;
  x.font = `${l.italic ? 'italic ' : ''}${l.bold ? 700 : 500} ${size}px ${fam}`;
  if ('letterSpacing' in x) x.letterSpacing = `${((l.spacing || 0) * size) / 100}px`;
  const lines = String(l.upper ? l.text.toUpperCase() : l.text).split('\n');
  const lh = size * (l.lh || 1.2);
  const widths = lines.map((t) => x.measureText(t).width);
  const tw = Math.max(1, ...widths), th = lh * lines.length;
  const align = l.align || 'center';
  x.textAlign = align;
  x.textBaseline = 'middle';
  const ax = align === 'left' ? -tw / 2 : align === 'right' ? tw / 2 : 0;
  const top = -th / 2;
  const pad = size * 0.3;
  let bw = tw, bh = th;
  if (l.bg) {
    x.fillStyle = l.bg;
    if (l.bgLines) {
      // A rounded box behind each line, joined up like a story caption.
      x.beginPath();
      widths.forEach((lw, k) => {
        if (!lines[k].trim()) return;
        const lx = align === 'left' ? -tw / 2 : align === 'right' ? tw / 2 - lw : -lw / 2;
        if (x.roundRect) x.roundRect(lx - pad, top + lh * k - pad * 0.15, lw + pad * 2, lh + pad * 0.3, pad * 0.9);
        else x.rect(lx - pad, top + lh * k - pad * 0.15, lw + pad * 2, lh + pad * 0.3);
      });
      x.fill();
    } else {
      rr(x, -tw / 2 - pad, top - pad * 0.6, tw + 2 * pad, th + pad * 1.2, pad);
      x.fill();
    }
    bw = tw + pad * 2;
    bh = th + pad * 1.2;
  }
  const each = (fn) => lines.forEach((t, k) => fn(t, ax, top + lh * (k + 0.5)));
  const fx = l.fx || 'none';
  const col = l.color || '#fff';
  const fxc = l.fxColor || '#000000';
  if (l.shadow && fx !== 'neon' && fx !== 'lift') shadowOn(x, size * 0.6, 1.5);
  if (fx === 'neon') {
    x.shadowColor = col;
    x.fillStyle = col;
    for (const b of [0.6, 0.3]) {
      x.shadowBlur = size * b;
      each((t, X, Y) => x.fillText(t, X, Y));
    }
    shadowOff(x);
    x.fillStyle = 'rgba(255,255,255,.85)';
    each((t, X, Y) => x.fillText(t, X, Y));
    return [bw, bh];
  }
  if (fx === 'lift') {
    x.shadowColor = 'rgba(0,0,0,.55)';
    x.shadowBlur = size * 0.5;
    x.shadowOffsetY = size * 0.12;
  }
  if (fx === 'echo') {
    const o = size * 0.06;
    for (const [k, a] of [[3, 0.25], [2, 0.45], [1, 0.7]]) {
      x.save();
      x.globalAlpha *= a;
      x.fillStyle = l.fxColor || col;
      each((t, X, Y) => x.fillText(t, X + o * k, Y + o * k));
      x.restore();
    }
  }
  if (fx === 'outline' || fx === 'hollow') {
    x.lineWidth = Math.max(1, size * (fx === 'hollow' ? 0.05 : 0.12));
    x.lineJoin = 'round';
    x.strokeStyle = fx === 'hollow' ? col : fxc;
    each((t, X, Y) => x.strokeText(t, X, Y));
    if (fx === 'outline') shadowOff(x);
  }
  if (fx !== 'hollow') {
    x.fillStyle = col;
    each((t, X, Y) => x.fillText(t, X, Y));
  }
  shadowOff(x);
  return [bw, bh];
}

// ---------- photos ----------

function imageObj(x, l, W, assets) {
  const im = assets[l.src || l.id];
  if (!im) return null;
  let w = l.w * W, h = (w * im.height) / im.width;
  const frame = l.frame || 'none';
  if (frame === 'circle') h = w;
  const draw = () => {
    if (frame === 'circle' || frame === 'round' || l.radius) {
      x.save();
      x.beginPath();
      if (frame === 'circle') x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (x.roundRect) x.roundRect(-w / 2, -h / 2, w, h, frame === 'round' ? w * 0.08 : (l.radius / 100) * Math.min(w, h) / 2);
      else x.rect(-w / 2, -h / 2, w, h);
      x.clip();
    }
    // Cover the box (circle crops to the middle).
    const k = Math.max(w / im.width, h / im.height);
    x.drawImage(im, -(im.width * k) / 2, -(im.height * k) / 2, im.width * k, im.height * k);
    if (frame === 'circle' || frame === 'round' || l.radius) x.restore();
  };
  x.save();
  x.scale(l.flipH ? -1 : 1, l.flipV ? -1 : 1);
  if (frame === 'polaroid') {
    const p = w * 0.05, b = w * 0.22;
    shadowOn(x, w * 0.1, 1);
    x.fillStyle = '#fbfaf7';
    x.fillRect(-w / 2 - p, -h / 2 - p, w + p * 2, h + p + b);
    shadowOff(x);
    x.translate(0, 0);
    draw();
    x.restore();
    return [w + p * 2, h + p + b, (b - p) / 2];
  }
  if (frame === 'border') {
    const p = w * 0.03;
    shadowOn(x, w * 0.1, 0.8);
    x.fillStyle = '#ffffff';
    x.fillRect(-w / 2 - p, -h / 2 - p, w + p * 2, h + p * 2);
    shadowOff(x);
    draw();
    x.restore();
    return [w + p * 2, h + p * 2];
  }
  if (l.shadow) {
    // A shadow under the shape of the picture.
    x.save();
    shadowOn(x, w * 0.12, 1.2);
    x.fillStyle = 'rgba(0,0,0,1)';
    x.beginPath();
    if (frame === 'circle') x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else x.rect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    x.fill();
    x.restore();
  }
  draw();
  x.restore();
  return [w, h];
}

/**
 * Draws one object layer at its place and returns its box in picture pixels:
 * {i, cx, cy, w, h, rot}, or null if there's nothing to draw yet.
 */
export function drawObject(x, l, i, W, H, unit, assets = {}) {
  const cx = l.x * W, cy = l.y * H, rot = l.rot || 0;
  x.save();
  x.translate(cx, cy);
  x.rotate((rot * Math.PI) / 180);
  let d = null;
  if (l.t === 'text') d = l.text ? textObj(x, l, unit) : null;
  else if (l.t === 'image') d = imageObj(x, l, W, assets);
  else if (l.t === 'sticker') d = sticker(x, l, unit, assets);
  else if (l.t === 'shape') d = shape(x, l, unit);
  x.restore();
  if (!d) return null;
  // A polaroid's box is lower than its center.
  const off = d[2] || 0;
  const a = (rot * Math.PI) / 180;
  return { i, cx: cx - Math.sin(a) * off, cy: cy + Math.cos(a) * off, w: d[0], h: d[1], rot };
}

/** True if (px, py) in picture pixels is inside a (turned) box, with `slop` pixels to spare. */
export function hit(b, px, py, slop = 0) {
  const a = (-(b.rot || 0) * Math.PI) / 180;
  const dx = px - b.cx, dy = py - b.cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= b.w / 2 + slop && Math.abs(ly) <= b.h / 2 + slop;
}

/** Makes an object bigger or smaller by `k` from its size in `start`. */
export function scaleObject(l, start, k) {
  const c = (v, mn, mx) => Math.max(mn, Math.min(mx, v));
  if (l.t === 'text') l.size = c(start.size * k, 6, 1200);
  else if (l.t === 'image') l.w = c(start.w * k, 0.02, 4);
  else if (l.t === 'sticker') l.s = c((start.s || 1) * k, 0.15, 12);
  else if (l.t === 'shape') {
    l.w = c(start.w * k, 4, 6000);
    l.h = c(start.h * k, 2, 6000);
    if (l.sw != null && (l.kind === 'line' || l.kind === 'arrow')) l.sw = c(start.sw * k, 1, 400);
  }
}

/** A short name for the layer list. */
export function layerName(l) {
  if (l.t === 'text') return `Text: ${String(l.text).split('\n')[0].slice(0, 20)}`;
  if (l.t === 'sticker') return l.kind === 'emoji' ? `Sticker ${l.ch}` : `${(STICKERS.find((s) => s[0] === l.kind) || [0, 'Sticker'])[1]} sticker`;
  if (l.t === 'shape') return (SHAPE_KINDS.find((s) => s[0] === l.kind) || [0, 'Shape'])[1];
  if (l.t === 'image') return 'Photo';
  return { draw: 'Drawing', redact: 'Hidden part', sel: 'Selection edit', fill: 'Fill' }[l.t] || l.t;
}
