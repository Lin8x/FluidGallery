<script>
  import { onDestroy, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, ask, confirm, errToast, refresh, toast } from './store.svelte.js';
  import * as R from './editor/render.js';
  import * as X from './editor/extra.js';
  import * as O from './editor/objects.js';
  import * as F from './editor/format.js';
  import * as W from './editor/remove.js';
  import SaveDialog from './editor/SaveDialog.svelte';

  const it = app.editor.item;
  const TOOLS = [
    ['adjust', 'Adjust', 'sliders'],
    ['filters', 'Filters', 'palette'],
    ['crop', 'Crop', 'crop'],
    ['format', 'Format', 'aspect'],
    ['text', 'Text', 'text'],
    ['elements', 'Stickers', 'smile'],
    ['draw', 'Draw', 'brush'],
    ['layers', 'Layers', 'layers'],
    ['effects', 'Effects', 'sparkle'],
    ['select', 'Select', 'wand'],
    ['redact', 'Hide parts', 'eyeoff'],
    ['remove', 'Remove', 'eraser'],
    ...(app.status?.aiOn ? [['background', 'Background', 'scissors']] : []),
  ];
  const BG_COLORS = ['#ffffff', '#f2f2f7', '#111111', '#0b62f5', '#34c759', '#ffd60a', '#ff9500', '#af52de'];
  const COLORS = ['#ffffff', '#111111', '#8e8e93', '#ff3b30', '#ff2d92', '#ff9500', '#ffd60a', '#34c759', '#30d5c8', '#0b62f5', '#af52de', '#a2845e'];
  const TONES = ['#ff9a3c', '#ffc45c', '#ff7eb3', '#e0457b', '#af52de', '#4f5bd5', '#0b7f8c', '#34c759'];
  const ASPECTS = [['Free', 0], ['Original', -1], ['Square', 1], ['4:5', 4 / 5], ['9:16', 9 / 16], ['16:9', 16 / 9], ['4:3', 4 / 3], ['3:4', 3 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3]];
  const TEXT_STYLES = [
    ['Classic', { font: 'sans', bold: true, shadow: true }],
    ['Strong', { font: 'display', bold: false, upper: true, size: 90, fx: 'outline', fxColor: '#111111', shadow: false }],
    ['Neon', { font: 'rounded', bold: true, fx: 'neon', color: '#ff4fd8', shadow: false }],
    ['Typewriter', { font: 'typewriter', bold: false, bg: '#ffffff', color: '#111111', shadow: false, size: 56 }],
    ['Caption', { font: 'sans', bold: true, bg: 'rgba(0,0,0,.6)', shadow: false, size: 56 }],
    ['Script', { font: 'script', bold: false, size: 100, shadow: true }],
    ['Elegant', { font: 'elegant', bold: false, italic: true, spacing: 4, shadow: true }],
    ['Echo', { font: 'display', bold: false, upper: true, fx: 'echo', fxColor: '#ff3b30', size: 90, shadow: false }],
  ];
  const FRAMES = [['none', 'None'], ['round', 'Rounded'], ['circle', 'Circle'], ['polaroid', 'Polaroid'], ['border', 'Border']];

  // Simple (story) mode first: a big photo, a few buttons, type right on the photo. All tools are one tap away.
  let mode = $state(localStorage.getItem('fg-editor-mode') === 'full' ? 'full' : 'story');
  const story = $derived(mode === 'story');
  let tool = $state(localStorage.getItem('fg-editor-mode') === 'full' ? 'adjust' : 'story');
  let sheet = $state(null); // story mode's bottom sheets: 'stickers', 'adjust', 'sticker'
  let editing = $state(-1); // the text layer being typed on the photo
  let storyBox = $state();
  let flashText = $state(''); // the filter's name, shown big for a moment after a swipe
  let trash = $state(null); // {near} while something is dragged: drop it on the bin to delete it
  let recipe = $state(R.blankRecipe());
  let hist = $state([]);
  let fut = $state([]);
  let last = JSON.stringify(recipe);
  let src = $state(null); // ImageBitmap of the original
  let mask = $state(null); // subject mask from the server, loaded when first needed
  let maskBusy = $state(false);
  let composed = null, composedKey = '';
  let cleaned = $state.raw(null); // the original with the marked parts removed
  let cleanedKey = $state('[]'); // the marks that `cleaned` was made from
  let cleaning = $state(false);
  let finding = $state(false);
  let markMode = $state('box'); // how to mark something to remove: 'box' or 'brush'
  let markSize = $state(30);
  let marking = $state(null); // the mark being drawn, in fractions of the original
  let loadErr = $state('');
  let stage = $state();
  let view = $state();
  let textBox = $state();
  let stageSize = $state({ w: 800, h: 600 });
  let comparing = $state(false);
  let sel = $state(-1); // selected layer
  let selPhoto = $state(false); // the photo itself is selected (Format, to move it on its canvas)
  let pen = $state({ tool: 'pen', color: '#ff3b30', size: 8 });
  let redactMode = $state('pixelate');
  let aspect = $state(0);
  let busy = $state(false);
  let edited = $state(false); // saved edit exists on the server
  let boxes = $state.raw([]); // object boxes in preview pixels, for picking them up
  let photoB = $state.raw(null); // where the photo sits on its canvas, in preview pixels
  let disp = $state({ w: 1, h: 1 }); // display canvas css size
  let assets = $state({}); // pictures for photo layers and backgrounds (by id or data URL) and selection masks
  let selection = $state(null); // the live selection: {k:'rect'|'ellipse'|'poly'|'mask'|'subject', ...}
  let selMode = $state('rect');
  let selAmount = $state(50);
  let selColor = $state('#ffffff');
  let wandTol = $state(32);
  let shapeFill = $state(false);
  let saving = $state(null); // null, or 'save' / 'copy' while the save dialog is open
  let guides = $state({ v: false, h: false }); // center lines while moving something
  let elTab = $state('stickers');
  let cropFrozen = $state(null); // crop view held still while an edge is dragged
  let cropAnim = $state(true);
  let cropEntry = null, prevTool = 'adjust';
  let filterThumbs = $state({});
  let gesturing = false;
  let gestures = 0; // counts two-finger gestures, so a pinch isn't also taken as a tap

  // ---------- loading ----------
  (async () => {
    try {
      const d = await api.item(it.id);
      let url = api.fileUrl(it.id);
      if (d.edit?.recipe?.v === 1) {
        edited = true;
        url = api.fileUrl(it.id, { original: 1 });
        recipe = { ...R.blankRecipe(), ...d.edit.recipe };
        last = JSON.stringify(recipe);
      }
      const blob = await (await fetch(url, { credentials: 'same-origin' })).blob();
      src = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch (e) {
      loadErr = 'This photo couldn’t be opened for editing.';
      return;
    }
    if (recipe.bg) loadMask();
  })();

  // ---------- background ----------
  async function loadMask() {
    if (mask || maskBusy) return !!mask;
    maskBusy = true;
    try {
      const r = await fetch(api.maskUrl(it.id, it.hash), { credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Couldn’t find the subject');
      mask = await createImageBitmap(await r.blob());
    } catch (e) { errToast(e); }
    maskBusy = false;
    return !!mask;
  }
  async function setBg(mode) {
    if (!mode) {
      recipe.bg = null;
      commit();
      return;
    }
    if (!(await loadMask())) return;
    recipe.bg = { mode, color: recipe.bg?.color || '#ffffff', blur: recipe.bg?.blur ?? 50 };
    commit();
  }
  // ---------- removing a watermark ----------
  onDestroy(W.stop);
  const wantKey = $derived(JSON.stringify(recipe.remove || []));
  let cleanJob = null;
  /** Fills in the marked parts, once at a time; the last marks win. */
  function clean() {
    cleanJob = cleanJob || (async () => {
      cleaning = true;
      try {
        while (src && cleanedKey !== wantKey) {
          const k = wantKey, marks = JSON.parse(k);
          const c = marks.length ? await W.remove(src, marks) : null;
          cleaned = c;
          cleanedKey = k;
        }
      } finally {
        cleaning = false;
        cleanJob = null;
      }
    })();
    return cleanJob;
  }
  let failedKey = '';
  $effect(() => {
    if (!src || wantKey === cleanedKey || wantKey === failedKey) return;
    const k = wantKey;
    clean().catch((e) => { failedKey = k; errToast(e); });
  });
  async function findMark() {
    if (finding || !src) return;
    finding = true;
    try {
      const have = new Set((recipe.remove || []).map((m) => JSON.stringify(m.pts)));
      const found = (await W.find(src)).filter((m) => !have.has(JSON.stringify(m.pts)));
      if (found.length) {
        recipe.remove = [...(recipe.remove || []), ...found];
        commit();
        toast(found.length > 1 ? `Found ${found.length} marks and removed them` : 'Found one and removed it');
      } else toast(have.size ? 'Nothing else found. Draw a box around anything that’s left.' : 'No watermark found by itself. Draw a box around it.');
    } catch (e) { errToast(e); }
    finding = false;
  }
  function markDown(e, p) {
    e.preventDefault();
    if (pinch || !src) return;
    view.setPointerCapture(e.pointerId);
    const r = $state.snapshot(recipe), g0 = gestures;
    const at = (q) => W.toOriginal([Math.max(0, Math.min(1, q[0])), Math.max(0, Math.min(1, q[1]))], r, src.width, src.height);
    let q = p;
    const mk = () => markMode === 'brush'
      ? { k: 'brush', size: (markSize / 1000) * Math.min(r.crop?.w || 1, r.crop?.h || 1), pts: marking ? [...marking.pts, at(q)] : [at(q)] }
      : { k: 'area', whole: false, pts: [[p[0], p[1]], [q[0], p[1]], [q[0], q[1]], [p[0], q[1]]].map(at) };
    if (markMode === 'brush') marking = mk();
    const mv = (ev) => {
      if (gesturing) return (marking = null);
      q = rel(ev);
      marking = mk();
    };
    const up = () => {
      view.removeEventListener('pointermove', mv);
      view.removeEventListener('pointerup', up);
      view.removeEventListener('pointercancel', up);
      const m = marking;
      marking = null;
      if (!m || gestures !== g0) return;
      if (m.k === 'area' && (Math.abs(q[0] - p[0]) * disp.w < 6 || Math.abs(q[1] - p[1]) * disp.h < 6)) return;
      recipe.remove = [...(recipe.remove || []), $state.snapshot(m)];
      commit();
    };
    view.addEventListener('pointermove', mv);
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
  }
  const markHint = $derived(
    finding ? 'Looking for a watermark…'
    : cleaning ? 'Removing…'
    : lastBox >= 0 && !recipe.remove[lastBox].whole ? 'Traces left? Turn on Fill the whole box, or brush over them.'
    : markMode === 'brush' ? 'Paint over what should go.' : 'Drag a box around the watermark.'
  );
  const lastBox = $derived((recipe.remove || []).findLastIndex((m) => m.k === 'area'));

  /** The photo with marked parts removed and its background replaced, if the recipe asks for it. */
  function source() {
    const from = cleaned || src;
    if (!recipe.bg || !mask) return from;
    const k = JSON.stringify([recipe.bg, cleanedKey]);
    if (k !== composedKey) {
      composed = R.withBackground(from, mask, recipe.bg);
      composedKey = k;
    }
    return composed;
  }

  // ---------- history ----------
  function commit() {
    const now = JSON.stringify(recipe);
    if (now === last) return;
    hist = [...hist.slice(-99), last];
    fut = [];
    last = now;
  }
  function undo() {
    if (!hist.length) return;
    fut = [...fut, last];
    last = hist[hist.length - 1];
    hist = hist.slice(0, -1);
    recipe = JSON.parse(last);
    sel = -1;
    selPhoto = false;
  }
  function redo() {
    if (!fut.length) return;
    hist = [...hist, last];
    last = fut[fut.length - 1];
    fut = fut.slice(0, -1);
    recipe = JSON.parse(last);
    sel = -1;
    selPhoto = false;
  }
  const dirty = $derived(hist.length > 0);
  let commitTimer = 0;
  /** Commit once a run of small changes (wheel turns, arrow keys) stops. */
  function commitSoon() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 350);
  }

  // ---------- tools ----------
  function setTool(k) {
    if (k === tool) return;
    if (k === 'crop') {
      cropEntry = $state.snapshot({ crop: recipe.crop, rotate: recipe.rotate, flipH: recipe.flipH, flipV: recipe.flipV, straighten: recipe.straighten });
      prevTool = tool;
      cropFrozen = null;
      cropAnim = true;
    }
    tool = k;
    selPhoto = false;
    if (!['text', 'elements', 'layers'].includes(k)) sel = -1;
    else if (k === 'text' && recipe.layers[sel]?.t !== 'text') sel = -1;
    else if (k === 'elements' && !['sticker', 'shape', 'image'].includes(recipe.layers[sel]?.t)) sel = -1;
  }
  /** Leaves crop, keeping the new crop. The picture zooms to the result. */
  function cropDone() {
    commit();
    setTool(prevTool && prevTool !== 'crop' ? prevTool : 'adjust');
  }
  function cropCancel() {
    if (cropEntry) Object.assign(recipe, cropEntry);
    commit();
    setTool(prevTool && prevTool !== 'crop' ? prevTool : 'adjust');
  }
  function setMode(m) {
    mode = m;
    try { localStorage.setItem('fg-editor-mode', m); } catch { /* private mode */ }
    sheet = null;
    editing = -1;
    sel = -1;
    selPhoto = false;
    tool = m === 'story' ? 'story' : 'adjust';
  }
  /** Story mode's buttons: open a tool, or close it when it's already open. */
  function storyTool(k) {
    sheet = null;
    if (tool === k) return storyDone();
    setTool(k);
  }
  function storyDone() {
    commit();
    sheet = null;
    setTool('story');
  }
  function openSheet(k) {
    if (tool !== 'story') setTool('story');
    sheet = sheet === k ? null : k;
  }
  let flashTimer = 0;
  function flash(t) {
    flashText = t;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (flashText = ''), 900);
  }
  /** Next or previous filter, like swiping a story. */
  function stepFilter(d) {
    const i = R.FILTERS.findIndex((x) => x[0] === recipe.filter);
    const n = R.FILTERS[(i + d + R.FILTERS.length) % R.FILTERS.length];
    recipe.filter = n[0];
    recipe.strength = 100;
    commit();
    flash(n[1]);
  }
  function autoToggle() {
    const on = recipe.adj.exposure || recipe.adj.contrast || recipe.adj.vibrance;
    if (on) {
      for (const k of ['exposure', 'contrast', 'shadows', 'highlights', 'vibrance', 'clarity']) recipe.adj[k] = 0;
      commit();
      flash('Original');
    } else {
      auto();
      flash('Enhanced');
    }
  }
  // Text typed right on the photo.
  async function typeOn(i) {
    editing = i;
    sel = i;
    await tick();
    storyBox?.focus();
    const n = storyBox?.value.length || 0;
    storyBox?.setSelectionRange(n, n);
  }
  function finishText() {
    const l = recipe.layers[editing];
    if (l && !String(l.text).trim()) {
      recipe.layers.splice(editing, 1);
      sel = -1;
    }
    editing = -1;
    commit();
  }
  const light = (c) => {
    const m = /^#([0-9a-f]{6})$/i.exec(c || '');
    if (!m) return false;
    const v = parseInt(m[1], 16);
    return 0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255) > 160;
  };
  /** Story text background: none, then the color behind the text, then a see-through dark box. */
  function cycleTextBg(l) {
    const m = ((l.bgMode || 0) + 1) % 3;
    l.bgMode = m;
    l.bgLines = true;
    if (m === 1) {
      const c = l.color || '#ffffff';
      l.bg = c;
      l.color = light(c) ? '#111111' : '#ffffff';
      l.shadow = false;
    } else if (m === 2) {
      l.color = l.bg && l.bg.startsWith('#') ? l.bg : l.color;
      l.bg = 'rgba(0,0,0,.55)';
    } else {
      l.bg = '';
      l.shadow = true;
    }
  }
  function setTextColor(l, c) {
    if ((l.bgMode || 0) === 1) {
      l.bg = c;
      l.color = light(c) ? '#111111' : '#ffffff';
    } else l.color = c;
  }
  const NEEDS_FIELDS = new Set(['location', 'mention', 'hashtag', 'link', 'music', 'poll', 'countdown', 'quote', 'weather']);

  // ---------- preview ----------
  let oriented = null, orientKey = '';
  let base = null, baseKey = '';
  let photoDims = [1, 1];
  let raf = 0;

  $effect(() => {
    if (!stage) return;
    const ro = new ResizeObserver(([e]) => (stageSize = { w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(stage);
    return () => ro.disconnect();
  });

  /** The photo's size after rotation and crop, in pixels of the original. */
  const photoNatural = $derived.by(() => {
    if (!src) return { w: 1, h: 1 };
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const c = recipe.crop || { w: 1, h: 1 };
    return { w: Math.max(1, Math.round(ow * c.w)), h: Math.max(1, Math.round(oh * c.h)) };
  });

  /** Crop view: the frame always sits in the middle, and the photo moves and zooms behind it. */
  const cropGeom = $derived.by(() => {
    if (tool !== 'crop' || !src) return null;
    if (cropFrozen) return cropFrozen;
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const c = recipe.crop || { x: 0, y: 0, w: 1, h: 1 };
    const P = stageSize.w < 500 ? 20 : 44, bar = 56; // room for the Cancel and Done bar
    const k = Math.max(0.0001, Math.min((stageSize.w - 2 * P) / (c.w * ow), (stageSize.h - 2 * P - bar) / (c.h * oh)));
    const w = ow * k, h = oh * k;
    return { k, w, h, left: stageSize.w / 2 - (c.x + c.w / 2) * w, top: (stageSize.h - bar) / 2 - (c.y + c.h / 2) * h };
  });

  function previewScale() {
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (tool === 'crop') {
      const k = (cropGeom?.k || 0.1) * dpr;
      return Math.max(0.05, Math.min(1, Math.ceil(k * 10) / 10, 2560 / Math.max(ow, oh)));
    }
    const c = recipe.crop || { w: 1, h: 1 };
    const [W, H] = F.canvasSize(ow * c.w, oh * c.h, comparing || tool === 'remove' ? null : recipe.canvas);
    const fit = Math.min((stageSize.w - 32) / W, (stageSize.h - 32) / H) * dpr;
    // Rounded so small window changes don't redraw everything.
    return Math.max(0.02, Math.min(1, Math.ceil(fit * 20) / 20, 4096 / Math.max(ow, oh)));
  }

  function draw() {
    if (!src || !view) return;
    const cropping = tool === 'crop';
    const scale = previewScale();
    const ok = JSON.stringify([recipe.rotate, recipe.flipH, recipe.flipV, recipe.straighten, scale, comparing ? null : recipe.bg, !!mask, comparing ? '' : cleanedKey]);
    if (ok !== orientKey) {
      oriented = R.orient(comparing ? src : source(), recipe, scale);
      orientKey = ok;
      baseKey = '';
    }
    const cv = cropping || comparing || tool === 'remove' ? null : recipe.canvas;
    const bgKey = cv?.bg?.mode === 'photo' ? cv.bg.src || cv.bg.id : null;
    const bk = JSON.stringify([ok, cropping ? null : recipe.crop, R.effective(recipe), recipe.fx, comparing, cv, bgKey ? !!assets[bgKey] : 0]);
    if (bk !== baseKey) {
      if (comparing) {
        base = R.cropTo(oriented, cropping ? null : recipe.crop);
      } else {
        const copy = R.canvas(oriented.width, oriented.height);
        copy.getContext('2d').drawImage(oriented, 0, 0);
        const b = R.renderBaseFrom(copy, cropping ? { ...recipe, crop: null } : recipe);
        photoDims = [b.width, b.height];
        base = F.compose(b, cv, assets);
      }
      baseKey = bk;
    }
    view.width = base.width;
    view.height = base.height;
    const x = view.getContext('2d');
    x.drawImage(base, 0, 0);
    const layers = editing >= 0 ? recipe.layers.map((l, i) => (i === editing ? { ...l, hidden: true } : l)) : recipe.layers;
    // While removing, only the photo shows: what you added may sit on top of the mark.
    boxes = !comparing && !cropping && tool !== 'remove' ? R.drawLayers(view, layers, assets, subjectView()) : [];
    photoB = cv ? F.photoBox(photoDims[0], photoDims[1], base.width, base.height, cv) : null;
    if (selection && tool === 'select' && !comparing) outline(x, selection);
    if (tool === 'remove' && marking) showMark(x);
    if (!cropping) {
      const fit = Math.min((stageSize.w - 32) / base.width, (stageSize.h - 32) / base.height);
      disp = { w: Math.max(1, Math.round(base.width * fit)), h: Math.max(1, Math.round(base.height * fit)) };
    }
  }
  /** The mark being drawn, laid over the picture the same way the photo is. */
  function showMark(x) {
    const k = Math.min(1, 1600 / Math.max(src.width, src.height));
    const m = R.canvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
    const mx = m.getContext('2d');
    mx.fillStyle = mx.strokeStyle = '#ff2d55';
    W.drawMark(mx, marking, m.width, m.height);
    const o = R.cropTo(R.orient(m, recipe, 1), recipe.crop);
    x.save();
    x.globalAlpha = 0.45;
    x.drawImage(o, 0, 0, view.width, view.height);
    x.restore();
  }
  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }
  $effect(() => {
    // Track everything that changes the picture.
    void JSON.stringify(recipe);
    void stageSize.w, stageSize.h, tool, comparing, src, mask, assets, JSON.stringify(selection), cropGeom?.k, editing, cleaned, cleanedKey, marking;
    schedule();
  });
  // Load what the layers need: photos added as layers, backgrounds, covers and saved selection masks.
  $effect(() => {
    for (const l of recipe.layers) {
      if (l.t === 'image' && l.src && !assets[l.src]) loadAsset(l.src, l.src);
      else if (l.t === 'image' && l.id && !assets[l.id]) loadAsset(l.id, api.thumbUrl(l.id, 1440));
      if (l.t === 'sticker' && l.cover && !assets[l.cover]) loadAsset(l.cover, api.thumbUrl(l.cover, 320));
      if (l.t === 'sel' && l.shape.k === 'mask' && !assets[l.shape.src]) loadAsset(l.shape.src, l.shape.src);
      if (l.t === 'sel' && l.shape.k === 'subject' && !mask) loadMask();
    }
    const bg = recipe.canvas?.bg;
    if (bg?.mode === 'photo') {
      if (bg.src && !assets[bg.src]) loadAsset(bg.src, bg.src);
      else if (bg.id && !assets[bg.id]) loadAsset(bg.id, api.thumbUrl(bg.id, 1440));
    }
  });
  const loading = new Set();
  async function loadAsset(key, url) {
    if (loading.has(key)) return;
    loading.add(key);
    try {
      const b = await (await fetch(url, { credentials: 'same-origin' })).blob();
      assets = { ...assets, [key]: await createImageBitmap(b) };
    } catch { /* drawn without it */ }
  }
  let subjCache = null, subjKey = '';
  function subjectView() {
    if (!mask) return null;
    const k = JSON.stringify([recipe.rotate, recipe.flipH, recipe.flipV, recipe.straighten, recipe.crop, recipe.canvas]);
    if (k !== subjKey) {
      subjCache = R.subjectFor(mask, recipe);
      subjKey = k;
    }
    return subjCache;
  }

  // ---------- adjust and filters ----------
  function setAdj(k, v) {
    recipe.adj[k] = +v;
  }
  function auto() {
    // A gentle, content-aware lift: brighten dark photos, add contrast to flat ones.
    const c = R.canvas(64, 64);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    let sum = 0, mn = 255, mx = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += l;
      mn = Math.min(mn, l);
      mx = Math.max(mx, l);
    }
    const mean = sum / (d.length / 4);
    recipe.adj.exposure = Math.round(Math.max(-40, Math.min(40, (118 - mean) / 2)));
    recipe.adj.contrast = Math.round(Math.max(0, Math.min(30, (200 - (mx - mn)) / 4)));
    recipe.adj.shadows = mean < 100 ? 20 : 8;
    recipe.adj.highlights = mean > 150 ? -20 : -8;
    recipe.adj.vibrance = 15;
    recipe.adj.clarity = 10;
    commit();
    toast('Auto enhance applied');
  }
  function setTone(k, v) {
    recipe.tone = { sh: '#0b7f8c', shK: 0, hi: '#ff9a3c', hiK: 0, ...(recipe.tone || {}), [k]: v };
  }
  // Little previews of each filter on this photo.
  let thumbKey = '';
  $effect(() => {
    if ((tool !== 'filters' && tool !== 'story') || !src) return;
    const k = JSON.stringify([recipe.rotate, recipe.flipH, recipe.flipV, recipe.crop, recipe.adj, recipe.tone]);
    if (k === thumbKey) return;
    thumbKey = k;
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const small = R.cropTo(R.orient(src, recipe, 160 / Math.min(ow, oh)), recipe.crop);
    const s = Math.min(small.width, small.height);
    const sq = R.canvas(96, 96);
    sq.getContext('2d').drawImage(small, (small.width - s) / 2, (small.height - s) / 2, s, s, 0, 0, 96, 96);
    const out = {};
    for (const [f] of R.FILTERS) {
      const c = R.canvas(96, 96);
      c.getContext('2d').drawImage(sq, 0, 0);
      R.adjust(c, R.effective({ ...$state.snapshot(recipe), filter: f, strength: 100 }));
      out[f] = c.toDataURL('image/jpeg', 0.8);
    }
    filterThumbs = out;
  });

  // ---------- crop ----------
  const cropBox = $derived(recipe.crop || { x: 0, y: 0, w: 1, h: 1 });
  function setAspect(a) {
    aspect = a;
    if (!a || !src) return;
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const want = a === -1 ? ow / oh : a; // pixels w/h
    let w = 1, h = (ow / want) / oh;
    if (h > 1) {
      w = 1 / h;
      h = 1;
    }
    recipe.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    commit();
  }
  /** Drags a frame edge or corner. The photo holds still; on letting go it zooms to fit the new frame. */
  function cropDrag(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    if (mode === 'move') return cropPan(e);
    cropFrozen = { ...cropGeom };
    cropAnim = false;
    const g = cropFrozen;
    const start = { ...cropBox };
    const sx = e.clientX, sy = e.clientY;
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const want = aspect ? (aspect === -1 ? ow / oh : aspect) : 0;
    const mv = (ev) => {
      if (gesturing) return;
      const dx = (ev.clientX - sx) / g.w, dy = (ev.clientY - sy) / g.h;
      let { x, y, w, h } = start;
      if (mode.includes('l')) { x = Math.min(start.x + start.w - 0.05, Math.max(0, x + dx)); w = start.x + start.w - x; }
      if (mode.includes('r')) w = Math.max(0.05, Math.min(1 - x, w + dx));
      if (mode.includes('t')) { y = Math.min(start.y + start.h - 0.05, Math.max(0, y + dy)); h = start.y + start.h - y; }
      if (mode.includes('b')) h = Math.max(0.05, Math.min(1 - y, h + dy));
      if (want) {
        // keep the shape: height follows width (or width follows height on the top and bottom edges)
        if (mode === 't' || mode === 'b') {
          const nw = (h * oh * want) / ow;
          x = start.x + (start.w - nw) / 2;
          w = nw;
          if (x < 0 || x + w > 1) return;
        } else {
          const nh = (w * ow) / want / oh;
          if (mode.includes('t')) y = start.y + start.h - nh;
          else if (!mode.includes('b')) y = start.y + (start.h - nh) / 2;
          h = nh;
          if (y < 0 || y + h > 1) return;
        }
      }
      recipe.crop = { x, y, w, h };
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (recipe.crop && recipe.crop.w > 0.999 && recipe.crop.h > 0.999) recipe.crop = null;
      commit();
      cropAnim = true;
      cropFrozen = null;
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  /** Drags the photo behind the frame. */
  function cropPan(e) {
    cropAnim = false;
    const start = { ...cropBox };
    const g = cropGeom;
    const sx = e.clientX, sy = e.clientY;
    const mv = (ev) => {
      if (gesturing) return;
      const x = Math.max(0, Math.min(1 - start.w, start.x - (ev.clientX - sx) / g.w));
      const y = Math.max(0, Math.min(1 - start.h, start.y - (ev.clientY - sy) / g.h));
      recipe.crop = { ...start, x, y };
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (recipe.crop && recipe.crop.w > 0.999 && recipe.crop.h > 0.999) recipe.crop = null;
      commit();
      cropAnim = true;
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  /** Zooms in (k < 1) or out (k > 1) around the middle of the frame, keeping its shape. */
  function zoomCrop(start, k) {
    let w = start.w * k, h = start.h * k;
    const big = Math.max(w, h);
    if (big > 1) { w /= big; h /= big; }
    if (w < 0.05 || h < 0.05) {
      const m = Math.max(0.05 / w, 0.05 / h);
      w *= m; h *= m;
    }
    const cx = start.x + start.w / 2, cy = start.y + start.h / 2;
    const x = Math.max(0, Math.min(1 - w, cx - w / 2)), y = Math.max(0, Math.min(1 - h, cy - h / 2));
    recipe.crop = w > 0.999 && h > 0.999 ? null : { x, y, w, h };
  }
  function turn(d) {
    recipe.rotate = (recipe.rotate + d + 4) % 4;
    if (recipe.crop) {
      const c = recipe.crop;
      recipe.crop = d > 0 ? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w };
    }
    commit();
  }
  function flip(k) {
    recipe[k] = !recipe[k];
    if (recipe.crop) {
      const c = recipe.crop;
      recipe.crop = k === 'flipH' ? { ...c, x: 1 - c.x - c.w } : { ...c, y: 1 - c.y - c.h };
    }
    commit();
  }

  // ---------- format (canvas shape) and pixel size ----------
  const natural = $derived.by(() => {
    if (!src) return { w: 0, h: 0 };
    const [W, H] = F.canvasSize(photoNatural.w, photoNatural.h, recipe.canvas);
    return { w: W, h: H };
  });
  let customW = $state(9), customH = $state(16);
  function setRatio(r) {
    recipe.canvas = r ? F.newCanvas(r, recipe.canvas) : null;
    if (!r) selPhoto = false;
    commit();
  }
  function setCanvasBg(patch) {
    recipe.canvas.bg = { ...recipe.canvas.bg, ...patch };
  }
  function fitPhoto(mode) {
    const f = recipe.canvas.fit;
    f.x = 0.5;
    f.y = 0.5;
    f.rot = 0;
    f.s = mode === 'fill' ? F.coverScale(photoNatural.w, photoNatural.h, recipe.canvas) : 1;
    commit();
  }
  async function pickBgPhoto(device) {
    const p = await pickPicture(device);
    if (!p) return;
    setCanvasBg({ mode: 'photo', id: p.id, src: p.src, blur: recipe.canvas.bg.blur ?? 0 });
    commit();
  }

  let rw = $state(0), rh = $state(0), keep = $state(true);
  $effect(() => {
    if (tool === 'format') {
      rw = recipe.size?.w || natural.w;
      rh = recipe.size?.h || natural.h;
    }
  });
  function setW(v) {
    rw = Math.max(1, Math.min(20000, Math.round(+v || 1)));
    if (keep) rh = Math.max(1, Math.round((rw * natural.h) / natural.w));
  }
  function setH(v) {
    rh = Math.max(1, Math.min(20000, Math.round(+v || 1)));
    if (keep) rw = Math.max(1, Math.round((rh * natural.w) / natural.h));
  }
  function applySize() {
    recipe.size = rw === natural.w && rh === natural.h ? null : { w: rw, h: rh };
    commit();
    toast(recipe.size ? `The saved photo will be ${rw} × ${rh}` : 'Back to the full size');
  }

  // ---------- pictures from the library or this device ----------
  async function pickPicture(device) {
    if (device) {
      const file = await new Promise((res) => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.onchange = () => res(inp.files?.[0] || null);
        inp.click();
      });
      if (!file) return null;
      try {
        const bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
        // Kept small, since it's stored with the edit.
        const k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
        const c = R.canvas(Math.round(bm.width * k), Math.round(bm.height * k));
        c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
        const keepAlpha = /png|webp|gif/.test(file.type);
        return { src: c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.88) };
      } catch (e) {
        errToast(new Error('That picture couldn’t be opened'));
        return null;
      }
    }
    let list = [];
    try { list = (await api.items({ view: 'photos', limit: 60 })).items.filter((x) => x.id !== it.id); } catch (e) { errToast(e); return null; }
    const id = await ask({
      title: 'Choose a photo',
      choices: list.map((x) => ({ label: x.name, value: x.id, thumb: api.thumbUrl(x.id) })),
      buttons: [{ label: 'Cancel', value: null }],
    });
    return id == null ? null : { id };
  }

  // ---------- objects: text, stickers, shapes, photos ----------
  function addLayer(l) {
    recipe.layers.push(l);
    sel = recipe.layers.length - 1;
    selPhoto = false;
    commit();
  }
  function addText(style = {}) {
    if (story) {
      sheet = null;
      if (tool !== 'story') setTool('story');
      addLayer(O.newText({ text: '', ...style }));
      typeOn(sel);
      return;
    }
    addLayer(O.newText(style));
    setTool('text');
    editText();
  }
  async function editText() {
    if (story) return typeOn(sel);
    if (tool !== 'text') tool = 'text';
    await tick();
    textBox?.focus();
    textBox?.select();
  }
  function addSticker(kind, extra) {
    addLayer(O.newSticker(kind, it, extra));
    if (story) sheet = NEEDS_FIELDS.has(kind) ? 'sticker' : null;
  }
  async function addPhotoLayer(device) {
    const p = await pickPicture(device);
    if (!p) return;
    addLayer({ t: 'image', ...(p.id ? { id: p.id } : { src: p.src }), x: 0.5, y: 0.5, w: 0.4, rot: 0, o: 1, frame: 'none' });
    if (story) sheet = null;
    else setTool('elements');
  }
  async function pickCover() {
    const p = await pickPicture(false);
    if (p && selLayer) {
      selLayer.cover = p.id;
      commit();
    }
  }
  const selText = $derived(sel >= 0 && recipe.layers[sel]?.t === 'text' ? recipe.layers[sel] : null);
  const selLayer = $derived(sel >= 0 ? recipe.layers[sel] : null);
  const selObj = $derived(selLayer && O.OBJECT_TYPES.has(selLayer.t) ? selLayer : null);
  function delLayer(i) {
    recipe.layers.splice(i, 1);
    sel = -1;
    commit();
  }
  function duplicate() {
    if (!selObj) return;
    const c = $state.snapshot(selObj);
    c.x = Math.min(0.97, c.x + 0.04);
    c.y = Math.min(0.97, c.y + 0.04);
    c.lock = false;
    recipe.layers.splice(sel + 1, 0, c);
    sel = sel + 1;
    commit();
  }
  function arrange(to) {
    const a = recipe.layers, i = sel;
    if (i < 0) return;
    const j = to === 'front' ? a.length - 1 : to === 'back' ? 0 : i + to;
    if (j < 0 || j >= a.length || j === i) return;
    const [l] = a.splice(i, 1);
    a.splice(j, 0, l);
    sel = j;
    commit();
  }
  function moveLayer(i, d) {
    sel = i;
    arrange(d);
  }
  /** Lines the selected object up with an edge or the middle of the picture. */
  function align(where) {
    const b = obox;
    if (!b || !view) return;
    const W = view.width, H = view.height;
    const a = (b.rot * Math.PI) / 180;
    const hw = (Math.abs(b.w * Math.cos(a)) + Math.abs(b.h * Math.sin(a))) / 2;
    const hh = (Math.abs(b.w * Math.sin(a)) + Math.abs(b.h * Math.cos(a))) / 2;
    const t = selPhoto ? recipe.canvas.fit : selObj;
    // The box's center can sit off the object's own center (a polaroid's caption space).
    const ox = b.cx / W - t.x, oy = b.cy / H - t.y;
    if (where === 'left') t.x = hw / W - ox;
    if (where === 'right') t.x = 1 - hw / W - ox;
    if (where === 'center') t.x = 0.5 - ox;
    if (where === 'top') t.y = hh / H - oy;
    if (where === 'bottom') t.y = 1 - hh / H - oy;
    if (where === 'middle') t.y = 0.5 - oy;
    commit();
  }
  function nextStyle(l) {
    l.style = ((l.style || 0) + 1) % (O.STYLES[l.kind] || 1);
    commit();
  }

  // The selected thing's box on screen: an object, or the photo itself on its canvas.
  const obox = $derived.by(() => {
    if (comparing || tool === 'crop' || editing >= 0) return null;
    if (selPhoto && photoB) return { ...photoB, photo: true };
    if (sel < 0 || !selObj) return null;
    return boxes.find((b) => b.i === sel) || null;
  });
  const f = $derived(view && view.width ? disp.w / view.width : 1); // css pixels per preview pixel
  const otools = $derived.by(() => {
    if (!obox) return null;
    const a = (obox.rot * Math.PI) / 180;
    const hh = ((Math.abs(obox.w * Math.sin(a)) + Math.abs(obox.h * Math.cos(a))) / 2) * f;
    const top = obox.cy * f - hh - 52;
    return { left: Math.max(60, Math.min(disp.w - 60, obox.cx * f)), top: top < -10 ? obox.cy * f + hh + 46 : top };
  });

  function rel(e) {
    const r = view.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  }
  function canvasDown(e) {
    if (!src || comparing) return;
    const p = rel(e);
    if (tool === 'draw' && pen.tool === 'picker') {
      const d = view.getContext('2d').getImageData(Math.floor(p[0] * (view.width - 1)), Math.floor(p[1] * (view.height - 1)), 1, 1).data;
      pen.color = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      pen.tool = 'pen';
      toast(`Picked ${pen.color}`);
      return;
    }
    if (tool === 'draw' && pen.tool === 'bucket') {
      recipe.layers.push({ t: 'fill', x: p[0], y: p[1], color: pen.color, tol: wandTol });
      commit();
      return;
    }
    if (tool === 'select') return selectDown(e, p);
    if (tool === 'remove') return markDown(e, p);
    if (tool === 'draw') {
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      const l = { t: 'draw', tool: pen.tool, color: pen.color, size: pen.size * (pen.tool === 'highlighter' ? 3 : 1), points: [p], ...(shapeFill && ['rect', 'ellipse'].includes(pen.tool) ? { fill: true } : {}) };
      recipe.layers.push(l);
      const idx = recipe.layers.length - 1;
      const shape = ['arrow', 'line', 'rect', 'ellipse'].includes(pen.tool);
      const mv = (ev) => {
        if (gesturing) return;
        const q = rel(ev);
        const pts = recipe.layers[idx].points;
        if (shape) recipe.layers[idx].points = [pts[0], q];
        else pts.push(q);
      };
      const up = () => {
        view.removeEventListener('pointermove', mv);
        view.removeEventListener('pointerup', up);
        commit();
      };
      view.addEventListener('pointermove', mv);
      view.addEventListener('pointerup', up);
      return;
    }
    if (tool === 'redact') {
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      const l = { t: 'redact', mode: redactMode, x: p[0], y: p[1], w: 0, h: 0 };
      recipe.layers.push(l);
      const idx = recipe.layers.length - 1;
      const mv = (ev) => {
        const q = rel(ev);
        Object.assign(recipe.layers[idx], { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]) });
      };
      const up = () => {
        view.removeEventListener('pointermove', mv);
        view.removeEventListener('pointerup', up);
        const l2 = recipe.layers[idx];
        if (l2.w < 0.01 || l2.h < 0.01) recipe.layers.splice(idx, 1);
        commit();
      };
      view.addEventListener('pointermove', mv);
      view.addEventListener('pointerup', up);
      return;
    }
    objectDown(e, p);
  }

  /** Picks up the object under the pointer (topmost first) and moves it, snapping to the middle. */
  function objectDown(e, p) {
    if (pinch) return; // a second finger joins the pinch, it isn't a tap of its own
    const px = p[0] * view.width, py = p[1] * view.height;
    const slop = 6 / f;
    // The selected object first, so a small one under a big one can still be dragged.
    const cur = selObj && !selObj.lock ? boxes.find((b) => b.i === sel) : null;
    const hitB = cur && O.hit(cur, px, py, slop) ? cur : [...boxes].reverse().find((b) => !recipe.layers[b.i]?.lock && O.hit(b, px, py, slop));
    let target, wasSel;
    if (hitB) {
      wasSel = sel === hitB.i && !selPhoto;
      sel = hitB.i;
      selPhoto = false;
      target = recipe.layers[hitB.i];
      if (story) sheet = null;
      else if (target.t === 'text' && tool !== 'text' && tool !== 'layers') setTool('text');
      else if (target.t !== 'text' && tool !== 'elements' && tool !== 'layers') setTool('elements');
      sel = hitB.i;
    } else if (tool === 'format' && photoB && O.hit(photoB, px, py)) {
      wasSel = selPhoto;
      selPhoto = true;
      sel = -1;
      target = recipe.canvas.fit;
    } else {
      sel = -1;
      selPhoto = false;
      if (story && tool === 'story') swipe(e);
      return;
    }
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    const o = [target.x ?? 0.5, target.y ?? 0.5];
    const isLayer = !!hitB;
    const idx = hitB?.i;
    const sr = stage.getBoundingClientRect();
    const g0 = gestures;
    let moved = false;
    const mv = (ev) => {
      if (gesturing) return;
      const q = rel(ev);
      if (!moved && Math.hypot((q[0] - p[0]) * disp.w, (q[1] - p[1]) * disp.h) < 4) return;
      moved = true;
      let nx = o[0] + q[0] - p[0], ny = o[1] + q[1] - p[1];
      const snapX = Math.abs(nx - 0.5) * disp.w < 7, snapY = Math.abs(ny - 0.5) * disp.h < 7;
      if (snapX) nx = 0.5;
      if (snapY) ny = 0.5;
      guides = { v: snapX, h: snapY };
      target.x = Math.max(-0.2, Math.min(1.2, nx));
      target.y = Math.max(-0.2, Math.min(1.2, ny));
      if (isLayer) trash = { near: Math.hypot(ev.clientX - (sr.left + sr.width / 2), ev.clientY - (sr.bottom - 48)) < 52 };
    };
    const up = () => {
      view.removeEventListener('pointermove', mv);
      view.removeEventListener('pointerup', up);
      view.removeEventListener('pointercancel', up);
      guides = { v: false, h: false };
      const drop = trash?.near;
      trash = null;
      if (moved && drop) return delLayer(idx);
      if (moved || gestures !== g0) return commit();
      // A tap on what's already selected: the next look for a sticker, typing for text.
      if (wasSel && story && target.t === 'sticker' && (O.STYLES[target.kind] || 1) <= 1) return;
      if (wasSel && target.t === 'sticker' && (O.STYLES[target.kind] || 1) > 1) nextStyle(target);
      else if (wasSel && target.t === 'text') editText();
    };
    view.addEventListener('pointermove', mv);
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
  }
  function canvasDbl() {
    if (selText) editText();
    else if (story && selObj?.t === 'sticker' && NEEDS_FIELDS.has(selObj.kind)) sheet = 'sticker';
  }
  /** Story mode: a sideways swipe on the photo changes the filter. */
  function swipe(e) {
    const sx = e.clientX, sy = e.clientY, g0 = gestures;
    const up = (ev) => {
      removeEventListener('pointerup', up);
      if (gestures !== g0) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) stepFilter(dx < 0 ? 1 : -1);
      else if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && sheet) sheet = null;
    };
    addEventListener('pointerup', up);
  }

  /** The thing the handles change: the selected object, or the photo's place on its canvas. */
  function target() {
    return selPhoto ? recipe.canvas?.fit : selObj;
  }
  function scaleTarget(t, start, k) {
    if (selPhoto) t.s = Math.max(0.1, Math.min(8, (start.s ?? 1) * k));
    else O.scaleObject(t, start, k);
  }
  function boxCenter() {
    const r = view.getBoundingClientRect();
    return [r.left + obox.cx * f, r.top + obox.cy * f];
  }
  /** Corner handles: bigger or smaller, keeping the shape. */
  function scaleDrag(e) {
    e.preventDefault();
    e.stopPropagation();
    const t = target();
    if (!t) return;
    const [cx, cy] = boxCenter();
    const d0 = Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy));
    const start = $state.snapshot(t);
    const mv = (ev) => {
      if (gesturing) return;
      scaleTarget(t, start, Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0);
    };
    drag(mv);
  }
  /** Side handles on shapes: stretch one way. */
  function stretchDrag(e, side) {
    e.preventDefault();
    e.stopPropagation();
    const t = selObj;
    if (!t) return;
    const [cx, cy] = boxCenter();
    const a = (-(t.rot || 0) * Math.PI) / 180;
    const unit = Math.min(view.width, view.height) / 1000;
    const mv = (ev) => {
      const dx = ev.clientX - cx, dy = ev.clientY - cy;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      if (side === 'x') t.w = Math.max(6, (2 * Math.abs(lx)) / f / unit);
      else t.h = Math.max(4, (2 * Math.abs(ly)) / f / unit);
    };
    drag(mv);
  }
  /** The round handle: turn, snapping to straight and to 45°. */
  function rotateDrag(e) {
    e.preventDefault();
    e.stopPropagation();
    const t = target();
    if (!t) return;
    const [cx, cy] = boxCenter();
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    const r0 = t.rot || 0;
    const mv = (ev) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      t.rot = snapAngle(r0 + ((a - a0) * 180) / Math.PI);
    };
    drag(mv);
  }
  function snapAngle(r) {
    r = ((((r + 180) % 360) + 360) % 360) - 180;
    for (const s of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) if (Math.abs(r - s) < 4) return s === -180 ? 180 : s;
    return Math.round(r * 10) / 10;
  }
  function drag(mv) {
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      commit();
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  // ---------- two fingers and the mouse wheel ----------
  const ptrs = new Map();
  let pinch = null;
  function gDown(e) {
    if (e.pointerType !== 'touch') return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) startPinch();
  }
  function gMove(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) doPinch();
  }
  function gUp(e) {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2 && pinch) {
      pinch = null;
      gesturing = false;
      cropAnim = true;
      commit();
    }
  }
  function pinchState() {
    const [a, b] = [...ptrs.values()];
    return { d: Math.max(10, Math.hypot(b[0] - a[0], b[1] - a[1])), ang: Math.atan2(b[1] - a[1], b[0] - a[0]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  }
  function startPinch() {
    const s = pinchState();
    if (tool === 'crop') pinch = { ...s, crop: { ...cropBox } };
    else if (target() && tool !== 'draw' && tool !== 'redact' && tool !== 'select') pinch = { ...s, start: $state.snapshot(target()) };
    else return;
    gesturing = true;
    gestures++;
    cropAnim = false;
  }
  function doPinch() {
    const s = pinchState();
    const k = s.d / pinch.d;
    if (pinch.crop) return zoomCrop(pinch.crop, 1 / k);
    const t = target();
    if (!t) return;
    scaleTarget(t, pinch.start, k);
    t.rot = snapAngle((pinch.start.rot || 0) + ((s.ang - pinch.ang) * 180) / Math.PI);
    t.x = (pinch.start.x ?? 0.5) + (s.mid[0] - pinch.mid[0]) / disp.w;
    t.y = (pinch.start.y ?? 0.5) + (s.mid[1] - pinch.mid[1]) / disp.h;
  }
  function wheel(e) {
    if (!src) return;
    if (tool === 'crop') {
      e.preventDefault();
      cropAnim = false;
      zoomCrop({ ...cropBox }, Math.exp(e.deltaY * 0.0015));
      commitSoon();
      clearTimeout(animTimer);
      animTimer = setTimeout(() => (cropAnim = true), 200);
      return;
    }
    const t = target();
    if (!t || tool === 'remove' || tool === 'draw' || tool === 'redact' || tool === 'select') return;
    e.preventDefault();
    scaleTarget(t, $state.snapshot(t), Math.exp(-e.deltaY * 0.0015));
    commitSoon();
  }
  let animTimer = 0;

  // ---------- select ----------
  function selectDown(e, p) {
    e.preventDefault();
    if (selMode === 'wand' || selMode === 'sky') {
      const m = selMode === 'sky' ? X.skyMask(base) : X.floodMask(base, p[0], p[1], wandTol);
      const small = R.canvas(Math.min(m.width, 1024), Math.round(Math.min(m.width, 1024) * m.height / m.width));
      small.getContext('2d').drawImage(m, 0, 0, small.width, small.height);
      const src = small.toDataURL('image/png');
      selection = { k: 'mask', src };
      loadAsset(src, src);
      return;
    }
    view.setPointerCapture(e.pointerId);
    if (selMode === 'lasso') selection = { k: 'poly', pts: [p] };
    else selection = { k: selMode, x: p[0], y: p[1], w: 0, h: 0 };
    const mv = (ev) => {
      const q = rel(ev);
      if (selMode === 'lasso') selection.pts = [...selection.pts, q];
      else selection = { ...selection, x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]) };
    };
    const up = () => {
      view.removeEventListener('pointermove', mv);
      view.removeEventListener('pointerup', up);
      if (selection && ((selection.k === 'poly' && selection.pts.length < 3) || (selection.k !== 'poly' && (selection.w < 0.005 || selection.h < 0.005)))) selection = null;
    };
    view.addEventListener('pointermove', mv);
    view.addEventListener('pointerup', up);
  }
  async function selectSubject() {
    if (!(await loadMask())) return;
    selection = { k: 'subject' };
  }
  function selectAll() {
    selection = { k: 'rect', x: 0, y: 0, w: 1, h: 1 };
  }
  function applySel(op) {
    if (!selection) return toast('Select something first');
    recipe.layers.push({ t: 'sel', shape: $state.snapshot(selection), op, color: selColor, amount: selAmount });
    commit();
    toast({ erase: 'Erased. Save as PNG or WebP to keep it see-through.', fill: 'Filled', blur: 'Blurred', pixelate: 'Pixelated', mono: 'Made black and white', brighten: 'Brightened', darken: 'Darkened' }[op]);
  }
  function outline(x, s) {
    const W = view.width, H = view.height;
    x.save();
    x.lineWidth = Math.max(1, W / 500);
    if (s.k === 'mask' || s.k === 'subject') {
      const m = X.selectionMask(s, W, H, assets, subjectView());
      const t = R.canvas(W, H);
      const tx = t.getContext('2d');
      tx.fillStyle = 'rgba(11,98,245,.35)';
      tx.fillRect(0, 0, W, H);
      tx.globalCompositeOperation = 'destination-in';
      tx.drawImage(m, 0, 0);
      x.drawImage(t, 0, 0);
    } else {
      x.beginPath();
      if (s.k === 'rect') x.rect(s.x * W, s.y * H, s.w * W, s.h * H);
      else if (s.k === 'ellipse') x.ellipse((s.x + s.w / 2) * W, (s.y + s.h / 2) * H, (s.w / 2) * W, (s.h / 2) * H, 0, 0, Math.PI * 2);
      else if (s.k === 'poly') { s.pts.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H))); x.closePath(); }
      for (const [col, off] of [['#fff', 0], ['#000', 6]]) {
        x.setLineDash([6 * x.lineWidth, 6 * x.lineWidth]);
        x.lineDashOffset = off * x.lineWidth;
        x.strokeStyle = col;
        x.stroke();
      }
    }
    x.restore();
  }

  // ---------- layer list: drag to reorder ----------
  let dragFrom = -1;
  function dropOn(i) {
    if (dragFrom < 0 || dragFrom === i) return;
    const [l] = recipe.layers.splice(dragFrom, 1);
    recipe.layers.splice(i, 0, l);
    sel = i;
    dragFrom = -1;
    commit();
  }

  // ---------- saving ----------
  async function revertAll() {
    if (edited) {
      if (!(await confirm('Go back to the original?', 'Every saved edit to this photo is removed and the original file is put back.', 'Revert'))) return;
      busy = true;
      try {
        await api.revertEdit(it.id);
        toast('Back to the original');
        refresh();
        done();
      } catch (e) { errToast(e); }
      busy = false;
      return;
    }
    recipe = R.blankRecipe();
    commit();
  }
  function save(copy) {
    if (!src) return;
    saving = copy ? 'copy' : 'save';
  }
  async function saveWith(o) {
    saving = null;
    busy = true;
    try {
      if (recipe.bg && !(await loadMask())) throw new Error('Couldn’t find the subject to change the background');
      const needsSubject = recipe.layers.some((l) => l.t === 'sel' && l.shape.k === 'subject');
      if (needsSubject) await loadMask();
      await clean();
      // TIFF and AVIF are made on the server from an exact PNG.
      const enc = o.type === 'image/tiff' || o.type === 'image/avif' ? 'image/png' : o.type;
      const blob = await R.renderFull(source(), recipe, enc, o.quality / 100, { assets, subject: needsSubject ? mask : null, size: o.size, watermark: o.watermark });
      const res = await api.saveEdit(it.id, { mode: o.copy ? 'copy' : 'save', type: o.type, details: o.details, recipe, blob, name: o.name });
      toast(o.copy ? 'Saved as a copy. The original is unchanged.' : 'Saved. You can revert to the original any time.');
      refresh();
      done(res.id, o.copy);
    } catch (e) { errToast(e); }
    busy = false;
  }
  function done(id, copy) {
    const cb = app.editor?.onDone;
    app.editor = null;
    cb?.(id, copy);
  }
  async function cancel() {
    if (dirty && !(await confirm('Leave without saving?', 'Your changes to this photo will be lost.', 'Leave', true))) return;
    done();
  }
  function key(e) {
    if (app.dialog || saving) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (mod && k === 'y') {
      e.preventDefault();
      redo();
    } else if (e.target.closest('input,textarea,select')) {
      if (e.key === 'Escape') {
        if (editing >= 0) finishText();
        e.target.blur();
      }
      return;
    } else if (story && sheet && e.key === 'Escape') {
      e.preventDefault();
      sheet = null;
    } else if (story && tool === 'story' && sel < 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      stepFilter(e.key === 'ArrowRight' ? 1 : -1);
    } else if (mod && k === 'd' && selObj) {
      e.preventDefault();
      duplicate();
    } else if (mod && (e.key === ']' || e.key === '[') && sel >= 0) {
      e.preventDefault();
      arrange(e.key === ']' ? (e.shiftKey ? 'front' : 1) : e.shiftKey ? 'back' : -1);
    } else if (e.key.startsWith('Arrow') && target() && tool !== 'crop') {
      e.preventDefault();
      const t = target();
      const step = (e.shiftKey ? 10 : 1) / Math.max(disp.w, disp.h);
      if (e.key === 'ArrowLeft') t.x -= step;
      if (e.key === 'ArrowRight') t.x += step;
      if (e.key === 'ArrowUp') t.y -= step;
      if (e.key === 'ArrowDown') t.y += step;
      commitSoon();
    } else if (e.key === '\\' && !e.repeat) {
      comparing = true;
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) {
      e.preventDefault();
      delLayer(sel);
    } else if (e.key === 'Enter' && tool === 'crop') {
      e.preventDefault();
      cropDone();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (tool === 'crop') cropCancel();
      else if (sel >= 0 || selPhoto) { sel = -1; selPhoto = false; }
      else if (story && tool !== 'story') storyDone();
      else cancel();
    }
  }
  function keyUp(e) {
    if (e.key === '\\') comparing = false;
  }
  const dateValue = (ts) => {
    const d = new Date((ts || 0) * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
</script>

<svelte:window onkeydown={key} onkeyup={keyUp} />
{#if saving}<SaveDialog item={it} {natural} copy={saving === 'copy'} onsave={saveWith} oncancel={() => (saving = null)} />{/if}

{#snippet swatches(value, set, label, none = false)}
  <div class="sw-row" role="group" aria-label={label}>
    {#if none}<button class="swatch none" class:on={!value} aria-label="None" onclick={() => set('')}></button>{/if}
    {#each COLORS as c}<button class="swatch" class:on={value === c} style="background:{c}" aria-label="{label} {c}" onclick={() => set(c)}></button>{/each}
    <input type="color" value={value && value.startsWith('#') ? value : '#ffffff'} aria-label="Any {label.toLowerCase()}" oninput={(e) => set(e.target.value, true)} onchange={commit} />
  </div>
{/snippet}

{#snippet stickerFields(l)}
    {#if ['location', 'mention', 'hashtag', 'link'].includes(l.kind)}
      <label class="fld">{{ location: 'Place', mention: 'Who', hashtag: 'Hashtag', link: 'Link' }[l.kind]}<input class="inp" value={l.text} oninput={(e) => (l.text = e.target.value)} onchange={commit} /></label>
      {#if l.kind === 'location' && it.lat != null}<p class="hint">Taken at {it.lat.toFixed(4)}, {it.lon.toFixed(4)}.</p>{/if}
    {:else if l.kind === 'music'}
      <label class="fld">Song<input class="inp" value={l.title} oninput={(e) => (l.title = e.target.value)} onchange={commit} /></label>
      <label class="fld">Artist<input class="inp" value={l.artist} oninput={(e) => (l.artist = e.target.value)} onchange={commit} /></label>
      <div class="brow"><button class="btn sm" onclick={pickCover}>Choose a cover</button>{#if l.cover}<button class="btn sm ghost" onclick={() => { l.cover = null; commit(); }}>No cover</button>{/if}</div>
    {:else if l.kind === 'weather'}
      <div class="two">
        <label class="fld">Temperature<input class="inp" type="number" value={l.temp} oninput={(e) => (l.temp = +e.target.value)} onchange={commit} /></label>
        <div class="fld">Unit<div class="brow tseg"><button class="btn sm" class:on={l.unit !== 'F'} onclick={() => { if (l.unit === 'F') l.temp = Math.round(((l.temp - 32) * 5) / 9); l.unit = 'C'; commit(); }}>°C</button><button class="btn sm" class:on={l.unit === 'F'} onclick={() => { if (l.unit !== 'F') l.temp = Math.round((l.temp * 9) / 5 + 32); l.unit = 'F'; commit(); }}>°F</button></div></div>
      </div>
      <div class="emo sm">
        {#each O.WEATHER as [k, e, l]}<button class:on={l.icon === k} title={l} onclick={() => { l.icon = k; commit(); }}>{e}</button>{/each}
      </div>
      <label class="fld">Place (shown on the card look)<input class="inp" value={l.place} oninput={(e) => (l.place = e.target.value)} onchange={commit} /></label>
    {:else if l.kind === 'time'}
      <div class="two">
        <label class="fld">Time<input class="inp" value={l.text} oninput={(e) => (l.text = e.target.value)} onchange={commit} /></label>
        <label class="fld">AM / PM<input class="inp" value={l.ampm} oninput={(e) => (l.ampm = e.target.value)} onchange={commit} /></label>
      </div>
      <p class="hint">Starts at the time the photo was taken.</p>
    {:else if l.kind === 'date'}
      <label class="fld">Date<input class="inp" type="date" value={dateValue(l.ts)} onchange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) { l.ts = Math.floor(new Date(y, m - 1, d, 12).getTime() / 1000); commit(); } }} /></label>
      <p class="hint">Starts at the day the photo was taken.</p>
    {:else if l.kind === 'poll'}
      <label class="fld">Question<input class="inp" value={l.q} oninput={(e) => (l.q = e.target.value)} onchange={commit} /></label>
      <div class="two">
        <label class="fld">Answer 1<input class="inp" value={l.a} oninput={(e) => (l.a = e.target.value)} onchange={commit} /></label>
        <label class="fld">Answer 2<input class="inp" value={l.b} oninput={(e) => (l.b = e.target.value)} onchange={commit} /></label>
      </div>
    {:else if l.kind === 'countdown'}
      <label class="fld">Title<input class="inp" value={l.title} oninput={(e) => (l.title = e.target.value)} onchange={commit} /></label>
      <label class="fld">When<input class="inp" placeholder="Fri 8 PM" value={l.when} oninput={(e) => (l.when = e.target.value)} onchange={commit} /></label>
    {:else if l.kind === 'quote'}
      <label class="fld">Quote<textarea class="inp" rows="2" value={l.text} oninput={(e) => (l.text = e.target.value)} onchange={commit}></textarea></label>
      <label class="fld">By<input class="inp" value={l.by} oninput={(e) => (l.by = e.target.value)} onchange={commit} /></label>
    {:else if l.kind === 'emoji'}
      <div class="emo">
        {#each O.EMOJI as e}<button class:on={l.ch === e} onclick={() => { l.ch = e; commit(); }}>{e}</button>{/each}
      </div>
    {/if}
{/snippet}

{#snippet markButtons(cls)}
  <div class={cls}>
    <button onclick={findMark} disabled={finding || !src}>{finding ? 'Looking…' : 'Find it for me'}</button>
    <button class:on={markMode === 'box'} onclick={() => (markMode = 'box')}>Box</button>
    <button class:on={markMode === 'brush'} onclick={() => (markMode = 'brush')}>Brush</button>
    {#if lastBox >= 0}<button class:on={recipe.remove[lastBox].whole} onclick={() => { recipe.remove[lastBox].whole = !recipe.remove[lastBox].whole; commit(); }} title="Fill everything in the last box, not only the lettering">Fill the whole box</button>{/if}
  </div>
  {#if markMode === 'brush'}
    <label class="sl"><span>Brush size</span><output>{markSize}</output><input type="range" min="6" max="150" bind:value={markSize} /></label>
  {/if}
{/snippet}

{#snippet arrangeBlock()}
  <div class="sect">
    <p class="hint">Position</p>
    <div class="brow icons">
      <button class="btn sm" title="Align left" onclick={() => align('left')}>⇤</button>
      <button class="btn sm" title="Center across" onclick={() => align('center')}>↔</button>
      <button class="btn sm" title="Align right" onclick={() => align('right')}>⇥</button>
      <button class="btn sm" title="Align top" onclick={() => align('top')}>⤒</button>
      <button class="btn sm" title="Center up and down" onclick={() => align('middle')}>↕</button>
      <button class="btn sm" title="Align bottom" onclick={() => align('bottom')}>⤓</button>
    </div>
    {#if selObj}
      <label class="sl"><span>Turn</span><output>{Math.round(selObj.rot || 0)}°</output>
        <input type="range" min="-180" max="180" value={selObj.rot || 0} oninput={(e) => (selObj.rot = snapAngle(+e.target.value))} onchange={commit} ondblclick={() => { selObj.rot = 0; commit(); }} /></label>
      <label class="sl"><span>Opacity</span><output>{Math.round((selObj.o ?? 1) * 100)}</output>
        <input type="range" min="5" max="100" value={Math.round((selObj.o ?? 1) * 100)} oninput={(e) => (selObj.o = +e.target.value / 100)} onchange={commit} /></label>
      <div class="brow">
        <button class="btn sm" onclick={duplicate}><Icon name="copy" size={16} />Duplicate</button>
        <button class="btn sm" onclick={() => arrange('front')} disabled={sel === recipe.layers.length - 1}><Icon name="front" size={16} />To front</button>
        <button class="btn sm" onclick={() => arrange('back')} disabled={sel === 0}><Icon name="back" size={16} />To back</button>
        <button class="btn sm" onclick={() => { selObj.lock = !selObj.lock; commit(); }}><Icon name={selObj.lock ? 'unlock' : 'lock'} size={16} />{selObj.lock ? 'Unlock' : 'Lock'}</button>
        <button class="btn sm ghost" onclick={() => delLayer(sel)}><Icon name="trash" size={16} />Delete</button>
      </div>
    {/if}
  </div>
{/snippet}

<div class="editor" class:story role="dialog" aria-modal="true" aria-label="Edit {it.name}">
  {#if story}
  <div class="vbar sbar">
    <button class="ib" onclick={cancel} aria-label="Close without saving"><Icon name="x" /></button>
    <button class="ib" onclick={undo} disabled={!hist.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
    <button class="ib" onclick={redo} disabled={!fut.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
    <button class="ib" onpointerdown={() => (comparing = true)} onpointerup={() => (comparing = false)} onpointerleave={() => (comparing = false)} title="Hold to see the original (\ key)" aria-label="Hold to see the original"><Icon name="eye" /></button>
    <span class="grow"></span>
    <button class="btn sm ghost" onclick={() => setMode('full')} title="Every tool: adjust, layers, select, effects and more"><Icon name="sliders" size={16} />All tools</button>
    <button class="btn sm pri" onclick={() => save(false)} disabled={busy || !src}>{busy ? 'Saving…' : 'Save'}</button>
  </div>
  {:else}
  <div class="vbar">
    <button class="ib" onclick={cancel} aria-label="Close without saving"><Icon name="x" /></button>
    <div class="vt"><b>Edit</b><small>The original is always kept</small></div>
    <span class="grow"></span>
    <button class="ib" onclick={undo} disabled={!hist.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
    <button class="ib" onclick={redo} disabled={!fut.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
    <button class="btn sm hide-sm" onpointerdown={() => (comparing = true)} onpointerup={() => (comparing = false)} onpointerleave={() => (comparing = false)} title="Hold to see the original (\)">Compare</button>
    <button class="btn sm hide-sm" onclick={revertAll} disabled={busy || (!edited && R.isBlank(recipe))}>Revert</button>
    <button class="btn sm" onclick={() => save(true)} disabled={busy || !src}>Save as copy</button>
    <button class="btn sm" onclick={() => setMode('story')} title="Back to the simple editor">Simple</button>
    <button class="btn sm pri" onclick={() => save(false)} disabled={busy || !src || (!dirty && !edited) || app.status?.readOnly}>{busy ? 'Saving…' : 'Save'}</button>
  </div>
  {/if}

  <div class="ewrap">
    {#if !story}
    <nav class="etools" aria-label="Tools">
      {#each TOOLS as [k, l, i]}
        <button class:on={tool === k} onclick={() => setTool(k)} aria-pressed={tool === k}><Icon name={i} /><span>{l}</span></button>
      {/each}
    </nav>
    {/if}

    <div class="ecanvas" bind:this={stage} class:drawing={tool === 'draw' || tool === 'redact' || tool === 'select' || tool === 'remove'} class:cropping={tool === 'crop'}
      onpointerdowncapture={gDown} onpointermovecapture={gMove} onpointerupcapture={gUp} onpointercancelcapture={gUp} onwheel={wheel}>
      {#if loadErr}
        <div class="empty"><p>{loadErr}</p></div>
      {:else if !src}
        <span class="spin"></span>
      {:else if tool === 'crop' && cropGeom}
        <div class="docwrap crop" class:anim={cropAnim} style="left:{cropGeom.left}px;top:{cropGeom.top}px;width:{cropGeom.w}px;height:{cropGeom.h}px">
          <canvas bind:this={view} style="width:100%;height:100%"></canvas>
          <div class="cropbox" style="left:{cropBox.x * 100}%;top:{cropBox.y * 100}%;width:{cropBox.w * 100}%;height:{cropBox.h * 100}%" role="presentation" onpointerdown={(e) => cropDrag(e, 'move')}>
            <i class="g1"></i><i class="g2"></i>
            {#each ['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'] as h}
              <span class="h h-{h}" role="presentation" onpointerdown={(e) => cropDrag(e, h)}></span>
            {/each}
          </div>
        </div>
        <div class="cropbar">
          <button class="btn sm" onclick={cropCancel}>Cancel</button>
          <span class="hint hide-sm">Drag the photo to move it · scroll or pinch to zoom</span>
          <button class="btn sm pri" onclick={cropDone}><Icon name="check" size={16} />Done</button>
        </div>
      {:else}
        <div class="docwrap" style="width:{disp.w}px;height:{disp.h}px">
          <canvas bind:this={view} style="width:{disp.w}px;height:{disp.h}px" onpointerdown={canvasDown} ondblclick={canvasDbl}></canvas>
          {#if guides.v}<i class="guide v"></i>{/if}
          {#if guides.h}<i class="guide h"></i>{/if}
          {#if obox}
            <div class="obox" class:locked={selObj?.lock} style="left:{obox.cx * f}px;top:{obox.cy * f}px;width:{obox.w * f}px;height:{obox.h * f}px;transform:translate(-50%,-50%) rotate({obox.rot}deg)">
              {#if !selObj?.lock}
                {#each ['tl', 'tr', 'bl', 'br'] as h}<span class="oh h-{h}" role="presentation" onpointerdown={scaleDrag}></span>{/each}
                {#if selObj?.t === 'shape'}
                  <span class="os l" role="presentation" onpointerdown={(e) => stretchDrag(e, 'x')}></span>
                  <span class="os r" role="presentation" onpointerdown={(e) => stretchDrag(e, 'x')}></span>
                  {#if selObj.kind !== 'line' && selObj.kind !== 'arrow'}
                    <span class="os t" role="presentation" onpointerdown={(e) => stretchDrag(e, 'y')}></span>
                    <span class="os b" role="presentation" onpointerdown={(e) => stretchDrag(e, 'y')}></span>
                  {/if}
                {/if}
                <span class="orot" role="presentation" title="Turn" onpointerdown={rotateDrag}><Icon name="rotate" size={14} /></span>
              {/if}
            </div>
            {#if otools}
              <div class="otools" style="left:{otools.left}px;top:{otools.top}px">
                {#if selText}<button onclick={editText} title="Edit text"><Icon name="edit" size={16} /></button>{/if}
                {#if story && selObj?.t === 'sticker' && NEEDS_FIELDS.has(selObj.kind)}<button onclick={() => (sheet = 'sticker')} title="Change what it says"><Icon name="edit" size={16} /></button>{/if}
                {#if selObj?.t === 'sticker' && (O.STYLES[selObj.kind] || 1) > 1}<button onclick={() => nextStyle(selObj)} title="Next look"><Icon name="palette" size={16} /></button>{/if}
                {#if selObj}
                  <button onclick={duplicate} title="Duplicate (Ctrl+D)"><Icon name="copy" size={16} /></button>
                  {#if !story}
                  <button onclick={() => arrange(1)} title="Forward (Ctrl+])" disabled={sel === recipe.layers.length - 1}><Icon name="front" size={16} /></button>
                  <button onclick={() => arrange(-1)} title="Backward (Ctrl+[)" disabled={sel === 0}><Icon name="back" size={16} /></button>
                  <button onclick={() => { selObj.lock = !selObj.lock; commit(); }} title={selObj.lock ? 'Unlock' : 'Lock'}><Icon name={selObj.lock ? 'unlock' : 'lock'} size={16} /></button>
                  {/if}
                  <button onclick={() => delLayer(sel)} title="Delete"><Icon name="trash" size={16} /></button>
                {:else}
                  <button onclick={() => fitPhoto('fit')} title="Fit inside">Fit</button>
                  <button onclick={() => fitPhoto('fill')} title="Fill the canvas">Fill</button>
                {/if}
              </div>
            {/if}
          {/if}
        </div>
        {#if !story}<button class="cmpfab show-sm" onpointerdown={() => (comparing = true)} onpointerup={() => (comparing = false)} onpointerleave={() => (comparing = false)}>Hold to compare</button>{/if}
      {/if}
      {#if story && src && editing < 0}
        {#if tool === 'story'}
          <div class="srail" aria-label="Add to the photo">
            <button onclick={() => addText()} title="Text"><i class="ri"><b class="aa">Aa</b></i><span>Text</span></button>
            <button class:on={sheet === 'stickers'} onclick={() => openSheet('stickers')} title="Stickers"><i class="ri"><Icon name="smile" /></i><span>Stickers</span></button>
            <button onclick={() => storyTool('draw')} title="Draw"><i class="ri"><Icon name="brush" /></i><span>Draw</span></button>
            <button onclick={() => storyTool('crop')} title="Crop and rotate"><i class="ri"><Icon name="crop" /></i><span>Crop</span></button>
            <button onclick={() => storyTool('format')} title="Change the shape, like a story"><i class="ri"><Icon name="aspect" /></i><span>Resize</span></button>
            <button class:on={sheet === 'adjust'} onclick={() => openSheet('adjust')} title="Brightness, contrast and color"><i class="ri"><Icon name="sliders" /></i><span>Adjust</span></button>
            <button class:on={!!(recipe.adj.exposure || recipe.adj.contrast || recipe.adj.vibrance)} onclick={autoToggle} title="Auto enhance"><i class="ri"><Icon name="wand" /></i><span>Auto</span></button>
            <button class:on={!!recipe.remove?.length} onclick={() => storyTool('remove')} title="Remove a watermark, logo or date stamp"><i class="ri"><Icon name="eraser" /></i><span>Remove</span></button>
            <button class:on={sheet === 'more'} onclick={() => openSheet('more')} title="Every other tool"><i class="ri"><Icon name="menu" /></i><span>More</span></button>
          </div>
        {:else if tool === 'draw'}
          <div class="sdraw">
            <div class="srow">
              {#each [['pen', 'Pen'], ['marker', 'Marker'], ['neon', 'Neon'], ['highlighter', 'Highlight'], ['eraser', 'Eraser']] as [k, l]}<button class="spill" class:on={pen.tool === k} onclick={() => (pen.tool = k)}>{l}</button>{/each}
              <span class="grow"></span>
              <button class="spill done" onclick={storyDone}>Done</button>
            </div>
            <input class="vsize" type="range" min="2" max="60" bind:value={pen.size} aria-label="Brush size" />
          </div>
        {/if}
        {#if trash}<div class="strash" class:near={trash.near} aria-hidden="true"><Icon name="trash" /></div>{/if}
      {/if}
      {#if flashText}<div class="sflash">{flashText}</div>{/if}
    </div>
    {#if story}
      <div class="sbottom">
        {#if tool === 'story'}
          <div class="sfilters" role="group" aria-label="Filters">
            {#each R.FILTERS as [k, l]}
              <button class:on={recipe.filter === k} onclick={() => { recipe.filter = k; recipe.strength = 100; commit(); }}>
                {#if filterThumbs[k]}<img src={filterThumbs[k]} alt="" />{:else}<i></i>{/if}<span>{l}</span>
              </button>
            {/each}
          </div>
          <p class="shint">Swipe the photo for filters · tap anything you add to move it · drag it to the bin to remove it</p>
        {:else if tool === 'draw'}
          <div class="scolors">
            {#each COLORS as c}<button class="swatch" class:on={pen.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => (pen.color = c)}></button>{/each}
            <input type="color" bind:value={pen.color} aria-label="Any color" />
          </div>
        {:else if tool === 'remove'}
          {@render markButtons('schips')}
          <div class="srow end"><span class="shint">{markHint}</span><button class="spill done" onclick={storyDone}>Done</button></div>
        {:else if tool === 'crop'}
          <div class="schips">
            {#each ASPECTS.slice(0, 7) as [l, a]}<button class:on={aspect === a} onclick={() => setAspect(a)}>{l}</button>{/each}
            <button onclick={() => turn(1)} title="Rotate"><Icon name="rotate" size={16} /></button>
            <button onclick={() => flip('flipH')} title="Flip">⇋</button>
          </div>
        {:else if tool === 'format'}
          <div class="schips">
            <button class:on={!recipe.canvas} onclick={() => setRatio(0)}>Original</button>
            {#each F.RATIOS.slice(0, 5) as [l, r]}<button class:on={recipe.canvas && Math.abs(recipe.canvas.ratio - r) < 0.001} onclick={() => setRatio(r)}>{l}</button>{/each}
          </div>
          {#if recipe.canvas}
            <div class="schips">
              {#each [['blur', 'Blur'], ['color', 'Color'], ['gradient', 'Gradient'], ['photo', 'Photo']] as [k, l]}
                <button class:on={recipe.canvas.bg.mode === k} onclick={() => { if (k === 'photo') pickBgPhoto(false); else { setCanvasBg({ mode: k }); commit(); } }}>{l}</button>
              {/each}
              <span class="sep"></span>
              <button onclick={() => fitPhoto('fit')}>Fit</button>
              <button onclick={() => fitPhoto('fill')}>Fill</button>
            </div>
            {#if recipe.canvas.bg.mode === 'color'}
              <div class="scolors">{#each COLORS as c}<button class="swatch" class:on={recipe.canvas.bg.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => { setCanvasBg({ color: c }); commit(); }}></button>{/each}</div>
            {:else if recipe.canvas.bg.mode === 'gradient'}
              <div class="scolors">{#each F.GRADIENTS as [a, b]}<button class="swatch" class:on={recipe.canvas.bg.color === a && recipe.canvas.bg.c2 === b} style="background:linear-gradient(160deg,{a},{b})" aria-label="Gradient" onclick={() => { setCanvasBg({ color: a, c2: b }); commit(); }}></button>{/each}</div>
            {/if}
          {/if}
          <div class="srow end"><span class="shint">{recipe.canvas ? 'Drag or pinch the photo to place it.' : 'Pick a shape. The space around the photo fills in by itself.'}</span><button class="spill done" onclick={storyDone}>Done</button></div>
        {/if}
      </div>
    {/if}

    {#if !story}
    <aside class="eside" aria-label="Tool settings">
      {#if tool === 'adjust'}
        <div class="ehead"><h4>Adjust</h4><button class="btn sm" onclick={auto} disabled={!src}><Icon name="wand" size={16} />Auto</button></div>
        {#each R.ADJ as [k, l, mn, mx]}
          <label class="sl"><span>{l}</span><output>{recipe.adj[k] || 0}</output>
            <input type="range" min={mn} max={mx} value={recipe.adj[k] || 0} oninput={(e) => setAdj(k, e.target.value)} onchange={commit} ondblclick={() => { setAdj(k, 0); commit(); }} />
          </label>
        {/each}
        <div class="sect">
          <h4>Color</h4>
          <p class="hint">Tint the shadows and the highlights.</p>
          {#each [['sh', 'shK', 'Shadows'], ['hi', 'hiK', 'Highlights']] as [ck, kk, label]}
            <div class="sw-row" role="group" aria-label="{label} color">
              <span class="lbl">{label}</span>
              {#each TONES as c}<button class="swatch sm" class:on={recipe.tone?.[ck] === c && recipe.tone?.[kk]} style="background:{c}" aria-label="{label} {c}" onclick={() => { setTone(ck, c); if (!recipe.tone[kk]) recipe.tone[kk] = 40; commit(); }}></button>{/each}
            </div>
            <label class="sl"><span>{label} amount</span><output>{recipe.tone?.[kk] || 0}</output>
              <input type="range" min="0" max="100" value={recipe.tone?.[kk] || 0} oninput={(e) => setTone(kk, +e.target.value)} onchange={commit} ondblclick={() => { setTone(kk, 0); commit(); }} /></label>
          {/each}
        </div>
        <p class="hint">Double-click a slider to reset it.</p>
      {:else if tool === 'filters'}
        <h4>Filters</h4>
        <div class="fgrid">
          {#each R.FILTERS as [k, l]}
            <button class:on={recipe.filter === k} onclick={() => { recipe.filter = k; commit(); }}>
              {#if filterThumbs[k]}<img src={filterThumbs[k]} alt="" />{:else}<i></i>{/if}
              <span>{l}</span>
            </button>
          {/each}
        </div>
        {#if recipe.filter !== 'none'}
          <label class="sl"><span>Strength</span><output>{recipe.strength}</output>
            <input type="range" min="0" max="100" value={recipe.strength} oninput={(e) => (recipe.strength = +e.target.value)} onchange={commit} /></label>
        {/if}
        <p class="hint">Filters add to your own adjustments.</p>
      {:else if tool === 'crop'}
        <h4>Crop and rotate</h4>
        <div class="chips">
          {#each ASPECTS as [l, a]}<button class:on={aspect === a} onclick={() => setAspect(a)}>{l}</button>{/each}
        </div>
        <label class="sl"><span>Straighten</span><output>{recipe.straighten}°</output>
          <input type="range" min="-45" max="45" step="0.5" value={recipe.straighten} oninput={(e) => (recipe.straighten = +e.target.value)} onchange={commit} ondblclick={() => { recipe.straighten = 0; commit(); }} /></label>
        <label class="sl"><span>Zoom</span><output>{Math.round(100 / Math.max(cropBox.w, cropBox.h))}%</output>
          <input type="range" min="100" max="800" value={Math.round(100 / Math.max(cropBox.w, cropBox.h))} oninput={(e) => { cropAnim = false; zoomCrop({ ...cropBox }, 100 / +e.target.value / Math.max(cropBox.w, cropBox.h)); }} onchange={() => { cropAnim = true; commit(); }} /></label>
        <div class="brow">
          <button class="btn sm" onclick={() => turn(-1)}>Rotate left</button>
          <button class="btn sm" onclick={() => turn(1)}>Rotate right</button>
          <button class="btn sm" onclick={() => flip('flipH')}>Flip ↔</button>
          <button class="btn sm" onclick={() => flip('flipV')}>Flip ↕</button>
        </div>
        {#if recipe.crop || recipe.straighten}<button class="btn sm ghost" onclick={() => { recipe.crop = null; recipe.straighten = 0; aspect = 0; commit(); }}>Reset</button>{/if}
        <p class="hint">Drag the corners to crop: the picture zooms in to the frame when you let go. Drag inside the frame to move the photo, and scroll or pinch to zoom. Nothing is cut until you save, so you can come back and change it.</p>
      {:else if tool === 'format'}
        <h4>Format</h4>
        <p class="hint">Change the shape without cutting the photo. The space around it is filled for you.</p>
        <div class="chips">
          <button class:on={!recipe.canvas} onclick={() => setRatio(0)}>Original</button>
          {#each F.RATIOS as [l, r]}<button class:on={recipe.canvas && Math.abs(recipe.canvas.ratio - r) < 0.001} onclick={() => setRatio(r)}>{l}</button>{/each}
        </div>
        <div class="two ratio">
          <label class="fld">Width<input class="inp" type="number" min="1" max="100" bind:value={customW} /></label>
          <label class="fld">Height<input class="inp" type="number" min="1" max="100" bind:value={customH} /></label>
          <button class="btn sm" onclick={() => setRatio(Math.max(0.1, Math.min(10, (+customW || 1) / (+customH || 1))))}>Use {customW}:{customH}</button>
        </div>
        {#if recipe.canvas}
          <div class="sect">
            <h4>Background</h4>
            <div class="chips">
              {#each [['blur', 'Blurred photo'], ['color', 'Color'], ['gradient', 'Gradient'], ['photo', 'Another picture']] as [k, l]}
                <button class:on={recipe.canvas.bg.mode === k} onclick={() => { if (k === 'photo' && !recipe.canvas.bg.id && !recipe.canvas.bg.src) pickBgPhoto(false); else { setCanvasBg({ mode: k }); commit(); } }}>{l}</button>
              {/each}
            </div>
            {#if recipe.canvas.bg.mode === 'blur' || recipe.canvas.bg.mode === 'photo'}
              {#if recipe.canvas.bg.mode === 'photo'}
                <div class="brow">
                  <button class="btn sm" onclick={() => pickBgPhoto(false)}>From the library</button>
                  <button class="btn sm" onclick={() => pickBgPhoto(true)}><Icon name="upload" size={16} />From this device</button>
                </div>
              {/if}
              <label class="sl"><span>Blur</span><output>{recipe.canvas.bg.blur ?? 0}</output>
                <input type="range" min="0" max="100" value={recipe.canvas.bg.blur ?? 0} oninput={(e) => setCanvasBg({ blur: +e.target.value })} onchange={commit} /></label>
              <label class="sl"><span>Darken</span><output>{recipe.canvas.bg.dim || 0}</output>
                <input type="range" min="0" max="100" value={recipe.canvas.bg.dim || 0} oninput={(e) => setCanvasBg({ dim: +e.target.value })} onchange={commit} /></label>
            {:else if recipe.canvas.bg.mode === 'color'}
              {@render swatches(recipe.canvas.bg.color, (c, live) => { setCanvasBg({ color: c }); if (!live) commit(); }, 'Background color')}
            {:else if recipe.canvas.bg.mode === 'gradient'}
              <div class="grads">
                {#each F.GRADIENTS as [a, b]}<button class:on={recipe.canvas.bg.color === a && recipe.canvas.bg.c2 === b} style="background:linear-gradient(160deg,{a},{b})" aria-label="Gradient" onclick={() => { setCanvasBg({ color: a, c2: b }); commit(); }}></button>{/each}
              </div>
              <div class="sw-row"><span class="lbl">Colors</span>
                <input type="color" value={recipe.canvas.bg.color} aria-label="First color" oninput={(e) => setCanvasBg({ color: e.target.value })} onchange={commit} />
                <input type="color" value={recipe.canvas.bg.c2} aria-label="Second color" oninput={(e) => setCanvasBg({ c2: e.target.value })} onchange={commit} />
              </div>
            {/if}
          </div>
          <div class="sect">
            <h4>Photo</h4>
            <div class="brow">
              <button class="btn sm" onclick={() => fitPhoto('fit')}>Fit</button>
              <button class="btn sm" onclick={() => fitPhoto('fill')}>Fill</button>
              <button class="btn sm" onclick={() => { selPhoto = true; sel = -1; }}>Select to move</button>
            </div>
            <label class="sl"><span>Size</span><output>{Math.round((recipe.canvas.fit.s ?? 1) * 100)}%</output>
              <input type="range" min="20" max="300" value={Math.round((recipe.canvas.fit.s ?? 1) * 100)} oninput={(e) => (recipe.canvas.fit.s = +e.target.value / 100)} onchange={commit} /></label>
            <label class="sl"><span>Turn</span><output>{Math.round(recipe.canvas.fit.rot || 0)}°</output>
              <input type="range" min="-180" max="180" value={recipe.canvas.fit.rot || 0} oninput={(e) => (recipe.canvas.fit.rot = snapAngle(+e.target.value))} onchange={commit} ondblclick={() => { recipe.canvas.fit.rot = 0; commit(); }} /></label>
            <label class="sl"><span>Rounded corners</span><output>{recipe.canvas.fit.radius || 0}</output>
              <input type="range" min="0" max="100" value={recipe.canvas.fit.radius || 0} oninput={(e) => (recipe.canvas.fit.radius = +e.target.value)} onchange={commit} /></label>
            <label class="ck"><input type="checkbox" checked={!!recipe.canvas.fit.shadow} onchange={(e) => { recipe.canvas.fit.shadow = e.target.checked; commit(); }} /> Shadow</label>
            <p class="hint">Drag the photo to move it. Use the corners, the wheel or two fingers to resize it.</p>
          </div>
        {/if}
        <div class="sect">
          <h4>Pixel size</h4>
          <p class="hint">Now {natural.w} × {natural.h}</p>
          <div class="two">
            <label class="fld">Width<input class="inp" type="number" min="1" max="20000" value={rw} onchange={(e) => setW(e.target.value)} /></label>
            <label class="fld">Height<input class="inp" type="number" min="1" max="20000" value={rh} onchange={(e) => setH(e.target.value)} /></label>
          </div>
          <label class="ck"><input type="checkbox" bind:checked={keep} /> Keep proportions (off stretches the photo)</label>
          <div class="chips">
            {#each [100, 75, 50, 25] as pc}<button onclick={() => { setW(Math.round((natural.w * pc) / 100)); if (!keep) setH(Math.round((natural.h * pc) / 100)); }}>{pc}%</button>{/each}
            {#each [3840, 1920, 1080] as px}<button onclick={() => (natural.w >= natural.h ? setW(px) : setH(px))}>{px} px</button>{/each}
          </div>
          <button class="btn sm pri" onclick={applySize}>Apply size</button>
        </div>
      {:else if tool === 'text'}
        <div class="ehead"><h4>Text</h4><button class="btn sm pri" onclick={() => addText()}><Icon name="plus" size={16} />Add text</button></div>
        {#if selText}
          <textarea class="inp tedit" rows="2" bind:this={textBox} value={selText.text} oninput={(e) => (selText.text = e.target.value)} onchange={commit} aria-label="Text"></textarea>
          <div class="fonts">
            {#each O.FONT_NAMES as [k, l]}<button class:on={selText.font === k} style="font-family:{O.FONTS[k]}" onclick={() => { selText.font = k; commit(); }}>{l}</button>{/each}
          </div>
          {@render swatches(selText.color, (c, live) => { selText.color = c; if (!live) commit(); }, 'Text color')}
          <label class="sl"><span>Size</span><output>{Math.round(selText.size)}</output>
            <input type="range" min="10" max="400" value={selText.size} oninput={(e) => (selText.size = +e.target.value)} onchange={commit} /></label>
          <div class="brow tseg">
            {#each [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] as [k, l]}<button class="btn sm" class:on={(selText.align || 'center') === k} onclick={() => { selText.align = k; commit(); }}>{l}</button>{/each}
          </div>
          <div class="brow tseg">
            <button class="btn sm" class:on={selText.bold} onclick={() => { selText.bold = !selText.bold; commit(); }}><b>B</b></button>
            <button class="btn sm" class:on={selText.italic} onclick={() => { selText.italic = !selText.italic; commit(); }}><i>I</i></button>
            <button class="btn sm" class:on={selText.upper} onclick={() => { selText.upper = !selText.upper; commit(); }}>AA</button>
            <button class="btn sm" class:on={selText.shadow} onclick={() => { selText.shadow = !selText.shadow; commit(); }}>Shadow</button>
          </div>
          <p class="hint">Background</p>
          <div class="chips">
            <button class:on={!selText.bg} onclick={() => { selText.bg = ''; commit(); }}>None</button>
            <button class:on={selText.bg && selText.bgLines} onclick={() => { selText.bg = selText.bg || 'rgba(0,0,0,.6)'; selText.bgLines = true; commit(); }}>Behind each line</button>
            <button class:on={selText.bg && !selText.bgLines} onclick={() => { selText.bg = selText.bg || 'rgba(0,0,0,.6)'; selText.bgLines = false; commit(); }}>Box</button>
          </div>
          {#if selText.bg}{@render swatches(selText.bg, (c, live) => { selText.bg = c; if (!live) commit(); }, 'Background color')}{/if}
          <p class="hint">Effect</p>
          <div class="chips">
            {#each O.TEXT_FX as [k, l]}<button class:on={(selText.fx || 'none') === k} onclick={() => { selText.fx = k; if (k === 'shadow') { selText.fx = 'none'; selText.shadow = true; } commit(); }}>{l}</button>{/each}
          </div>
          {#if selText.fx === 'outline' || selText.fx === 'echo'}{@render swatches(selText.fxColor, (c, live) => { selText.fxColor = c; if (!live) commit(); }, 'Effect color')}{/if}
          <label class="sl"><span>Letter spacing</span><output>{selText.spacing || 0}</output>
            <input type="range" min="-10" max="60" value={selText.spacing || 0} oninput={(e) => (selText.spacing = +e.target.value)} onchange={commit} ondblclick={() => { selText.spacing = 0; commit(); }} /></label>
          <label class="sl"><span>Line height</span><output>{(selText.lh || 1.2).toFixed(1)}</output>
            <input type="range" min="0.8" max="2.5" step="0.1" value={selText.lh || 1.2} oninput={(e) => (selText.lh = +e.target.value)} onchange={commit} /></label>
          {@render arrangeBlock()}
        {:else}
          <p class="hint">Pick a style to start, or tap text on the photo to change it.</p>
          <div class="tstyles">
            {#each TEXT_STYLES as [l, s]}
              <button onclick={() => addText(s)} style="font-family:{O.FONTS[s.font]};font-weight:{s.bold ? 700 : 500};font-style:{s.italic ? 'italic' : 'normal'};{s.fx === 'neon' ? `color:#fff;text-shadow:0 0 8px ${s.color}, 0 0 16px ${s.color}` : ''};{s.bg ? `background:${s.bg};color:${s.color || '#fff'}` : ''};{s.fx === 'outline' ? '-webkit-text-stroke:1px #000' : ''}">{s.upper ? l.toUpperCase() : l}</button>
            {/each}
          </div>
        {/if}
      {:else if tool === 'elements'}
        {#if selObj && selObj.t !== 'text'}
          <div class="ehead"><h4>{O.layerName(selObj)}</h4><button class="btn sm" onclick={() => (sel = -1)}>Done</button></div>
          {#if selObj.t === 'sticker'}
            {#if (O.STYLES[selObj.kind] || 1) > 1}
              <button class="btn sm" onclick={() => nextStyle(selObj)}><Icon name="palette" size={16} />Next look ({(selObj.style || 0) + 1} of {O.STYLES[selObj.kind]})</button>
            {/if}
            {@render stickerFields(selObj)}
            <label class="sl"><span>Size</span><output>{Math.round((selObj.s || 1) * 100)}%</output>
              <input type="range" min="15" max="600" value={Math.round((selObj.s || 1) * 100)} oninput={(e) => (selObj.s = +e.target.value / 100)} onchange={commit} /></label>
          {:else if selObj.t === 'shape'}
            <p class="hint">Fill</p>
            {@render swatches(selObj.fill, (c, live) => { selObj.fill = c; if (!live) commit(); }, 'Fill color', true)}
            <p class="hint">Outline</p>
            {@render swatches(selObj.stroke, (c, live) => { selObj.stroke = c; if (!live) commit(); }, 'Outline color', true)}
            <label class="sl"><span>Outline width</span><output>{Math.round(selObj.sw ?? 8)}</output>
              <input type="range" min="1" max="80" value={selObj.sw ?? 8} oninput={(e) => (selObj.sw = +e.target.value)} onchange={commit} /></label>
            {#if selObj.kind === 'rect' || selObj.kind === 'rounded'}
              <label class="sl"><span>Rounded corners</span><output>{Math.round(selObj.r || 0)}</output>
                <input type="range" min="0" max="300" value={selObj.r || 0} oninput={(e) => (selObj.r = +e.target.value)} onchange={commit} /></label>
            {/if}
            <label class="sl"><span>Width</span><output>{Math.round(selObj.w)}</output>
              <input type="range" min="10" max="2000" value={selObj.w} oninput={(e) => (selObj.w = +e.target.value)} onchange={commit} /></label>
            {#if selObj.kind !== 'line' && selObj.kind !== 'arrow'}
              <label class="sl"><span>Height</span><output>{Math.round(selObj.h)}</output>
                <input type="range" min="10" max="2000" value={selObj.h} oninput={(e) => (selObj.h = +e.target.value)} onchange={commit} /></label>
            {/if}
            <label class="ck"><input type="checkbox" checked={!!selObj.shadow} onchange={(e) => { selObj.shadow = e.target.checked; commit(); }} /> Shadow</label>
          {:else if selObj.t === 'image'}
            <label class="sl"><span>Size</span><output>{Math.round(selObj.w * 100)}%</output>
              <input type="range" min="5" max="150" value={Math.round(selObj.w * 100)} oninput={(e) => (selObj.w = +e.target.value / 100)} onchange={commit} /></label>
            <p class="hint">Frame</p>
            <div class="chips">
              {#each FRAMES as [k, l]}<button class:on={(selObj.frame || 'none') === k} onclick={() => { selObj.frame = k; commit(); }}>{l}</button>{/each}
            </div>
            <div class="brow">
              <button class="btn sm" class:on={selObj.flipH} onclick={() => { selObj.flipH = !selObj.flipH; commit(); }}>Flip ↔</button>
              <button class="btn sm" class:on={selObj.flipV} onclick={() => { selObj.flipV = !selObj.flipV; commit(); }}>Flip ↕</button>
            </div>
            <label class="ck"><input type="checkbox" checked={!!selObj.shadow} onchange={(e) => { selObj.shadow = e.target.checked; commit(); }} /> Shadow</label>
          {/if}
          {@render arrangeBlock()}
        {:else}
          <div class="tabs2">
            {#each [['stickers', 'Stickers'], ['emoji', 'Emoji'], ['shapes', 'Shapes'], ['photos', 'Photos']] as [k, l]}<button class:on={elTab === k} onclick={() => (elTab = k)}>{l}</button>{/each}
          </div>
          {#if elTab === 'stickers'}
            <div class="stk">
              {#each O.STICKERS as [k, l, e]}<button onclick={() => addSticker(k)}><span>{e}</span>{l}</button>{/each}
            </div>
            <p class="hint">Tap a sticker on the photo again to change its look, like in stories.</p>
          {:else if elTab === 'emoji'}
            <div class="emo">
              {#each O.EMOJI as e}<button onclick={() => addSticker('emoji', { ch: e })}>{e}</button>{/each}
            </div>
          {:else if elTab === 'shapes'}
            <div class="shp">
              {#each O.SHAPE_KINDS as [k, l]}<button onclick={() => addLayer(O.newShape(k))} title={l}><svg viewBox="-50 -50 100 100" aria-hidden="true">{@html shapeIcon(k)}</svg><span>{l}</span></button>{/each}
            </div>
          {:else}
            <div class="brow">
              <button class="btn sm" onclick={() => addPhotoLayer(false)}><Icon name="plus" size={16} />From the library</button>
              <button class="btn sm" onclick={() => addPhotoLayer(true)}><Icon name="upload" size={16} />From this device</button>
            </div>
            <p class="hint">Photos go on top. Give them a frame like a polaroid or a circle.</p>
          {/if}
        {/if}
      {:else if tool === 'draw'}
        <h4>Draw</h4>
        <p class="hint">Brushes</p>
        <div class="chips">
          {#each X.BRUSHES as [k, l]}<button class:on={pen.tool === k} onclick={() => (pen.tool = k)}>{l}</button>{/each}
        </div>
        <p class="hint">Shapes</p>
        <div class="chips">
          {#each X.SHAPES as [k, l]}<button class:on={pen.tool === k} onclick={() => (pen.tool = k)}>{l}</button>{/each}
          <button class:on={pen.tool === 'bucket'} onclick={() => (pen.tool = 'bucket')}>Fill</button>
          <button class:on={pen.tool === 'picker'} onclick={() => (pen.tool = 'picker')}>Eyedropper</button>
        </div>
        {#if pen.tool === 'rect' || pen.tool === 'ellipse'}<label class="ck"><input type="checkbox" bind:checked={shapeFill} /> Filled</label>{/if}
        {#if pen.tool === 'bucket'}
          <label class="sl"><span>How similar</span><output>{wandTol}</output><input type="range" min="4" max="120" bind:value={wandTol} /></label>
        {:else if pen.tool !== 'picker'}
          <label class="sl"><span>Size</span><output>{pen.size}</output><input type="range" min="1" max="80" bind:value={pen.size} /></label>
        {/if}
        {#if pen.tool !== 'eraser'}
          {@render swatches(pen.color, (c) => (pen.color = c), 'Color')}
        {/if}
        <p class="hint">{pen.tool === 'bucket' ? 'Tap an area to fill it and everything like it that touches it.' : pen.tool === 'picker' ? 'Tap the photo to take its color.' : 'Draw on the photo. The eraser only removes drawing.'}</p>
        {#if recipe.layers.some((l) => l.t === 'draw')}<button class="btn sm ghost" onclick={() => { recipe.layers = recipe.layers.filter((l) => l.t !== 'draw'); commit(); }}>Clear drawing</button>{/if}
      {:else if tool === 'select'}
        <h4>Select</h4>
        <div class="chips">
          {#each [['rect', 'Box'], ['ellipse', 'Ellipse'], ['lasso', 'Lasso'], ['wand', 'Magic wand']] as [k, l]}<button class:on={selMode === k} onclick={() => (selMode = k)}>{l}</button>{/each}
        </div>
        <div class="brow">
          {#if app.status?.aiOn}<button class="btn sm" onclick={selectSubject} disabled={maskBusy}><Icon name="wand" size={16} />Subject</button>{/if}
          <button class="btn sm" onclick={() => { selMode = 'sky'; selectDown({ preventDefault() {} }, [0.5, 0]); selMode = 'wand'; }}>Sky</button>
          <button class="btn sm" onclick={selectAll}>Everything</button>
          {#if selection}<button class="btn sm ghost" onclick={() => (selection = { ...selection, invert: !selection.invert })}>Invert</button><button class="btn sm ghost" onclick={() => (selection = null)}>Deselect</button>{/if}
        </div>
        {#if selMode === 'wand'}<label class="sl"><span>How similar</span><output>{wandTol}</output><input type="range" min="4" max="120" bind:value={wandTol} /></label>{/if}
        <p class="hint">{selection ? 'Now choose what to do with it.' : selMode === 'wand' ? 'Tap an area: everything like it that touches it is selected.' : 'Drag on the photo.'}</p>
        <div class="brow">
          <button class="btn sm" disabled={!selection} onclick={() => applySel('erase')}>Erase</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('fill')}>Fill</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('blur')}>Blur</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('pixelate')}>Pixelate</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('mono')}>Black and white</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('brighten')}>Brighten</button>
          <button class="btn sm" disabled={!selection} onclick={() => applySel('darken')}>Darken</button>
        </div>
        <label class="sl"><span>Strength</span><output>{selAmount}</output><input type="range" min="5" max="100" bind:value={selAmount} /></label>
        {@render swatches(selColor, (c) => (selColor = c), 'Fill color')}
      {:else if tool === 'effects'}
        <h4>Effects</h4>
        {#each X.EFFECTS as [k, l, d]}
          <label class="sl"><span title={d}>{l}</span><output>{recipe.fx?.[k] || 0}</output>
            <input type="range" min="0" max="100" value={recipe.fx?.[k] || 0} oninput={(e) => (recipe.fx = { ...(recipe.fx || {}), [k]: +e.target.value })} onchange={commit} ondblclick={() => { recipe.fx = { ...(recipe.fx || {}), [k]: 0 }; commit(); }} /></label>
        {/each}
        {#if recipe.fx?.duotone}
          <div class="sw-row"><span class="hint">Duotone colors</span>
            <input type="color" value={recipe.fx.duoA || '#1b2a6b'} aria-label="Dark color" onchange={(e) => { recipe.fx = { ...recipe.fx, duoA: e.target.value }; commit(); }} />
            <input type="color" value={recipe.fx.duoB || '#ffcf6b'} aria-label="Light color" onchange={(e) => { recipe.fx = { ...recipe.fx, duoB: e.target.value }; commit(); }} /></div>
        {/if}
        {#if app.status?.aiOn}<p class="hint">Portrait and background blur are in Background.</p>{/if}
        <p class="hint">Double-click a slider to reset it.</p>
      {:else if tool === 'layers'}
        <div class="ehead"><h4>Layers</h4></div>
        <div class="brow">
          <button class="btn sm" onclick={() => addText()}><Icon name="text" size={16} />Text</button>
          <button class="btn sm" onclick={() => { setTool('elements'); elTab = 'stickers'; }}><Icon name="smile" size={16} />Sticker</button>
          <button class="btn sm" onclick={() => { setTool('elements'); elTab = 'shapes'; }}><Icon name="shapes" size={16} />Shape</button>
          <button class="btn sm" onclick={() => addPhotoLayer(false)}><Icon name="plus" size={16} />Photo</button>
        </div>
        <div class="llist">
          {#each [...recipe.layers.keys()].reverse() as i (i)}
            {@const l = recipe.layers[i]}
            <div class="lrow" class:on={sel === i} role="button" tabindex="0" draggable="true"
              ondragstart={() => (dragFrom = i)} ondragover={(e) => e.preventDefault()} ondrop={() => dropOn(i)}
              onclick={() => { sel = i; selPhoto = false; }} onkeydown={(e) => e.key === 'Enter' && (sel = i)}>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); l.hidden = !l.hidden; commit(); }} aria-label={l.hidden ? 'Show' : 'Hide'}><Icon name={l.hidden ? 'eyeoff' : 'eye'} size={16} /></button>
              <span class="grow">{O.layerName(l)}{l.t === 'draw' ? ` (${l.tool})` : l.t === 'sel' ? ` (${l.op})` : ''}</span>
              {#if O.OBJECT_TYPES.has(l.t)}<button class="ib sm" onclick={(e) => { e.stopPropagation(); l.lock = !l.lock; commit(); }} aria-label={l.lock ? 'Unlock' : 'Lock'}><Icon name={l.lock ? 'lock' : 'unlock'} size={16} /></button>{/if}
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); moveLayer(i, 1); }} disabled={i === recipe.layers.length - 1} aria-label="Move up"><Icon name="up" size={16} /></button>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); moveLayer(i, -1); }} disabled={i === 0} aria-label="Move down"><Icon name="down" size={16} /></button>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); delLayer(i); }} aria-label="Delete"><Icon name="trash" size={16} /></button>
            </div>
          {/each}
          {#if recipe.canvas}<div class="lrow base" role="button" tabindex="0" onclick={() => { setTool('format'); selPhoto = true; }} onkeydown={(e) => e.key === 'Enter' && setTool('format')}><span class="grow">Photo on its canvas</span></div>{/if}
          {#if !recipe.layers.length}<p class="hint">No layers yet. The photo is always the bottom layer and is never changed.</p>{/if}
        </div>
        {#if selLayer && !selObj}
          <label class="sl"><span>Opacity</span><output>{Math.round((selLayer.o ?? 1) * 100)}</output>
            <input type="range" min="0" max="100" value={Math.round((selLayer.o ?? 1) * 100)} oninput={(e) => (selLayer.o = +e.target.value / 100)} onchange={commit} /></label>
        {/if}
        {#if selObj}{@render arrangeBlock()}{/if}
        <p class="hint">Drag layers to reorder them. Tap an item on the photo to select it; drag its corners to resize and the round handle to turn it.</p>
      {:else if tool === 'redact'}
        <h4>Hide parts</h4>
        <div class="chips">
          {#each [['pixelate', 'Pixelate'], ['blur', 'Blur'], ['black', 'Black box']] as [k, l]}<button class:on={redactMode === k} onclick={() => (redactMode = k)}>{l}</button>{/each}
        </div>
        <p class="hint">Drag over faces, number plates, addresses or screens. The saved file only has the hidden version; the original stays as it was.</p>
        {#if recipe.layers.some((l) => l.t === 'redact')}<button class="btn sm ghost" onclick={() => { recipe.layers = recipe.layers.filter((l) => l.t !== 'redact'); commit(); }}>Remove all</button>{/if}
      {:else if tool === 'remove'}
        <h4>Remove a watermark</h4>
        <p class="hint">Or a logo, a date stamp, a person far away, or anything else you mark. What was behind it is made up from the photo around it.</p>
        {@render markButtons('chips')}
        <p class="hint" aria-live="polite">{#if cleaning || finding}<span class="spin sm"></span> {/if}{markHint}</p>
        {#if recipe.remove?.length}<button class="btn sm ghost" onclick={() => { recipe.remove = []; commit(); }}>Put everything back</button>{/if}
      {:else if tool === 'background'}
        <h4>Background</h4>
        <div class="chips">
          {#each [[null, 'Keep'], ['remove', 'Remove'], ['color', 'Color'], ['blur', 'Blur']] as [k, l]}
            <button class:on={(recipe.bg?.mode || null) === k} disabled={maskBusy} onclick={() => setBg(k)}>{l}</button>
          {/each}
        </div>
        {#if maskBusy}<p class="hint"><span class="spin sm"></span> Finding the subject…</p>{/if}
        {#if recipe.bg?.mode === 'color'}
          <div class="sw-row" role="group" aria-label="Background color">
            {#each BG_COLORS as c}<button class="swatch" class:on={recipe.bg.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => { recipe.bg.color = c; commit(); }}></button>{/each}
            <input type="color" value={recipe.bg.color} onchange={(e) => { recipe.bg.color = e.target.value; commit(); }} aria-label="Pick a color" />
          </div>
        {:else if recipe.bg?.mode === 'blur'}
          <label class="sl"><span>Amount</span><output>{recipe.bg.blur}</output><input type="range" min="5" max="100" value={recipe.bg.blur} oninput={(e) => (recipe.bg.blur = +e.target.value)} onchange={commit} /></label>
        {:else if recipe.bg?.mode === 'remove'}
          <p class="hint">Save as a copy in PNG or WebP to keep the background see-through. JPEG puts it on white.</p>
        {/if}
        <p class="hint">The subject is found on this device. Works best on one clear subject, like a person, pet or product.</p>
      {/if}
    </aside>
    {/if}
  </div>

  {#if story && editing >= 0 && recipe.layers[editing]}
    {@const L = recipe.layers[editing]}
    <div class="stext" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) finishText(); }}>
      <div class="srow">
        <button class="sbtn" onclick={() => { L.align = { center: 'left', left: 'right', right: 'center' }[L.align || 'center']; }} title="Alignment" aria-label="Alignment">{({ left: '⫷', center: '☰', right: '⫸' })[L.align || 'center']}</button>
        <button class="sbtn" class:on={(L.bgMode || 0) > 0} onclick={() => cycleTextBg(L)} title="Background" aria-label="Background"><b class="abox" class:solid={L.bgMode === 1}>A</b></button>
        <button class="sbtn" onclick={() => { L.fx = { none: 'neon', neon: 'outline', outline: 'none' }[L.fx || 'none'] || 'none'; if (L.fx === 'outline') L.fxColor = '#111111'; }} title="Effect" aria-label="Effect">✦</button>
        <span class="grow"></span>
        <button class="spill done" onclick={finishText}>Done</button>
      </div>
      <textarea bind:this={storyBox} class="sinput" rows="2" placeholder="Type something" value={L.text} oninput={(e) => (L.text = e.target.value)}
        style="font-family:{O.FONTS[L.font] || O.FONTS.sans};font-weight:{L.bold ? 700 : 500};font-style:{L.italic ? 'italic' : 'normal'};text-transform:{L.upper ? 'uppercase' : 'none'};text-align:{L.align || 'center'};color:{L.color};background:{L.bg || 'transparent'};{L.fx === 'neon' ? `text-shadow:0 0 10px ${L.color},0 0 22px ${L.color}` : L.fx === 'outline' ? '-webkit-text-stroke:1.5px #111' : L.shadow ? 'text-shadow:0 2px 8px rgba(0,0,0,.6)' : ''}"></textarea>
      <input class="vsize" type="range" min="24" max="260" value={L.size} oninput={(e) => (L.size = +e.target.value)} aria-label="Text size" />
      <div class="sbot">
        <div class="sfonts">
          {#each [['sans', 'Modern'], ['serif', 'Classic'], ['display', 'Strong'], ['typewriter', 'Typewriter'], ['script', 'Script'], ['rounded', 'Rounded'], ['elegant', 'Elegant'], ['hand', 'Hand']] as [k, l]}
            <button class:on={L.font === k} style="font-family:{O.FONTS[k]}" onclick={() => { L.font = k; if (k === 'display') L.upper = true; else L.upper = false; storyBox?.focus(); }}>{l}</button>
          {/each}
        </div>
        <div class="scolors">
          {#each COLORS as c}<button class="swatch" class:on={((L.bgMode || 0) === 1 ? L.bg : L.color) === c} style="background:{c}" aria-label="Color {c}" onclick={() => { setTextColor(L, c); storyBox?.focus(); }}></button>{/each}
        </div>
      </div>
    </div>
  {/if}

  {#if story && sheet}
    <div class="ssheet" role="dialog" aria-label={{ adjust: 'Adjust', more: 'Every tool' }[sheet] || 'Stickers'}>
      <div class="sgrab"><span></span></div>
      {#if sheet === 'stickers'}
        <div class="stk">
          {#each O.STICKERS as [k, l, e]}<button onclick={() => addSticker(k)}><span>{e}</span>{l}</button>{/each}
          <button onclick={() => addPhotoLayer(false)}><span>🖼️</span>Photo</button>
          <button onclick={() => { sheet = null; setMode('full'); setTool('elements'); elTab = 'shapes'; }}><span>⬟</span>Shapes</button>
        </div>
        <div class="emo">
          {#each O.EMOJI as e}<button onclick={() => addSticker('emoji', { ch: e })}>{e}</button>{/each}
        </div>
      {:else if sheet === 'more'}
        <div class="ehead"><h4>Every tool</h4><button class="spill done" onclick={() => (sheet = null)}>Close</button></div>
        <div class="stk">
          {#each TOOLS as [k, l, i]}<button onclick={() => { setMode('full'); setTool(k); }}><span><Icon name={i} /></span>{l}</button>{/each}
          <button onclick={() => { setMode('full'); setTool('elements'); elTab = 'shapes'; }}><span><Icon name="shapes" /></span>Shapes</button>
        </div>
        <p class="hint">These open the full editor. Tap Simple at the top to come back.</p>
      {:else if sheet === 'adjust'}
        <div class="ehead"><button class="btn sm" onclick={autoToggle}><Icon name="wand" size={16} />Auto</button><button class="spill done" onclick={() => { commit(); sheet = null; }}>Done</button></div>
        {#each [['exposure', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100], ['saturation', 'Saturation', -100, 100], ['warmth', 'Warmth', -100, 100], ['clarity', 'Structure', -100, 100], ['vignette', 'Vignette', -100, 100]] as [k, l, mn, mx]}
          <label class="sl"><span>{l}</span><output>{recipe.adj[k] || 0}</output>
            <input type="range" min={mn} max={mx} value={recipe.adj[k] || 0} oninput={(e) => setAdj(k, e.target.value)} onchange={commit} ondblclick={() => { setAdj(k, 0); commit(); }} /></label>
        {/each}
        {#if recipe.filter !== 'none'}
          <label class="sl"><span>Filter strength</span><output>{recipe.strength}</output>
            <input type="range" min="0" max="100" value={recipe.strength} oninput={(e) => (recipe.strength = +e.target.value)} onchange={commit} /></label>
        {/if}
      {:else if sheet === 'sticker' && selObj?.t === 'sticker'}
        <div class="ehead"><h4>{O.layerName(selObj)}</h4><button class="spill done" onclick={() => { commit(); sheet = null; }}>Done</button></div>
        {@render stickerFields(selObj)}
        {#if (O.STYLES[selObj.kind] || 1) > 1}<p class="hint">Tap the sticker on the photo to change its look.</p>{/if}
      {/if}
    </div>
  {/if}
</div>

<script module>
  // Small drawings of each shape for the Shapes list.
  const SHAPE_SVG = {
    rect: '<rect x="-34" y="-34" width="68" height="68"/>',
    rounded: '<rect x="-34" y="-34" width="68" height="68" rx="16"/>',
    circle: '<circle r="36"/>',
    triangle: '<path d="M0-36 38 32H-38Z"/>',
    star: '<path d="M0-38 10-13 37-12 16 5 23 32 0 17-23 32-16 5-37-12-10-13Z"/>',
    heart: '<path d="M0 34C-40 8-38-30-14-30-5-30 0-22 0-18 0-22 5-30 14-30 38-30 40 8 0 34Z"/>',
    diamond: '<path d="M0-38 32 0 0 38-32 0Z"/>',
    hexagon: '<path d="M36 0 18 31H-18L-36 0-18-31H18Z"/>',
    arrow: '<path d="M-36 0H24M8-16 30 0 8 16" fill="none" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>',
    line: '<path d="M-36 0H36" stroke-width="8" stroke-linecap="round"/>',
    bubble: '<path d="M-36-30H36V18H-10L-26 34-22 18H-36Z"/>',
    burst: '<path d="M0-38 8-24 24-31 22-15 37-8 26 3 33 19 16 19 10 35 0 24-10 35-16 19-33 19-26 3-37-8-22-15-24-31-8-24Z"/>',
  };
  function shapeIcon(k) {
    return SHAPE_SVG[k] || SHAPE_SVG.rect;
  }
</script>
