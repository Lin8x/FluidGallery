<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, ask, confirm, errToast, refresh, toast } from './store.svelte.js';
  import * as R from './editor/render.js';
  import * as X from './editor/extra.js';
  import SaveDialog from './editor/SaveDialog.svelte';

  const it = app.editor.item;
  const TOOLS = [
    ['adjust', 'Adjust', 'sliders'],
    ['filters', 'Filters', 'palette'],
    ['crop', 'Crop', 'crop'],
    ['resize', 'Resize', 'frame'],
    ['layers', 'Layers', 'layers'],
    ['text', 'Text', 'text'],
    ['select', 'Select', 'wand'],
    ['draw', 'Draw', 'brush'],
    ['effects', 'Effects', 'sparkle'],
    ['redact', 'Hide parts', 'eyeoff'],
    ...(app.status?.aiOn ? [['background', 'Background', 'scissors']] : []),
  ];
  const BG_COLORS = ['#ffffff', '#f2f2f7', '#111111', '#0b62f5', '#34c759', '#ffd60a', '#ff9500', '#af52de'];
  const COLORS = ['#ffffff', '#111111', '#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#0b62f5', '#af52de'];
  const ASPECTS = [['Free', 0], ['Original', -1], ['Square', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9], ['9:16', 9 / 16], ['4:5', 4 / 5]];
  const SAVE_TYPES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };

  let tool = $state('adjust');
  let recipe = $state(R.blankRecipe());
  let hist = $state([]);
  let fut = $state([]);
  let last = JSON.stringify(recipe);
  let src = $state(null); // ImageBitmap of the original
  let mask = $state(null); // subject mask from the server, loaded when first needed
  let maskBusy = $state(false);
  let composed = null, composedKey = '';
  let loadErr = $state('');
  let stage = $state();
  let view = $state();
  let stageSize = $state({ w: 800, h: 600 });
  let comparing = $state(false);
  let sel = $state(-1); // selected layer
  let pen = $state({ tool: 'pen', color: '#ff3b30', size: 8 });
  let redactMode = $state('pixelate');
  let aspect = $state(0);
  let busy = $state(false);
  let edited = $state(false); // saved edit exists on the server
  let boxes = []; // text hit boxes
  let disp = $state({ w: 1, h: 1 }); // display canvas css size
  let assets = $state({}); // pictures for photo layers (by id) and selection masks (by data URL)
  let selection = $state(null); // the live selection: {k:'rect'|'ellipse'|'poly'|'mask'|'subject', ...}
  let selMode = $state('rect');
  let selAmount = $state(50);
  let selColor = $state('#ffffff');
  let wandTol = $state(32);
  let shapeFill = $state(false);
  let saving = $state(null); // null, or 'save' / 'copy' while the save dialog is open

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
  /** The photo with its background replaced, if the recipe asks for it. */
  function source() {
    if (!recipe.bg || !mask) return src;
    const k = JSON.stringify(recipe.bg);
    if (k !== composedKey) {
      composed = R.withBackground(src, mask, recipe.bg);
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
  }
  function redo() {
    if (!fut.length) return;
    hist = [...hist, last];
    last = fut[fut.length - 1];
    fut = fut.slice(0, -1);
    recipe = JSON.parse(last);
    sel = -1;
  }
  const dirty = $derived(hist.length > 0);

  // ---------- preview ----------
  let oriented = null, orientKey = '';
  let base = null, baseKey = '';
  let raf = 0;

  $effect(() => {
    if (!stage) return;
    const ro = new ResizeObserver(([e]) => (stageSize = { w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(stage);
    return () => ro.disconnect();
  });

  function previewScale() {
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const c = tool !== 'crop' && recipe.crop ? recipe.crop : { w: 1, h: 1 };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = Math.min((stageSize.w - 32) / (ow * c.w), (stageSize.h - 32) / (oh * c.h)) * dpr;
    // Rounded so small window changes don't redraw everything.
    return Math.min(1, Math.ceil(fit * 20) / 20, 4096 / Math.max(ow, oh));
  }

  function draw() {
    if (!src || !view) return;
    const scale = previewScale();
    const ok = JSON.stringify([recipe.rotate, recipe.flipH, recipe.flipV, recipe.straighten, scale, comparing ? null : recipe.bg, !!mask]);
    if (ok !== orientKey) {
      oriented = R.orient(comparing ? src : source(), recipe, scale);
      orientKey = ok;
      baseKey = '';
    }
    const cropping = tool === 'crop';
    const bk = JSON.stringify([ok, cropping ? null : recipe.crop, R.effective(recipe), comparing]);
    if (bk !== baseKey) {
      if (comparing) {
        base = R.cropTo(oriented, cropping ? null : recipe.crop);
      } else {
        const c = R.cropTo(oriented, cropping ? null : recipe.crop);
        const copy = R.canvas(c.width, c.height);
        copy.getContext('2d').drawImage(c, 0, 0);
        R.adjust(copy, R.effective(recipe));
        base = copy;
      }
      baseKey = bk;
    }
    view.width = base.width;
    view.height = base.height;
    const x = view.getContext('2d');
    x.drawImage(base, 0, 0);
    boxes = !comparing && !cropping ? R.drawLayers(view, recipe.layers, assets, subjectView()) : [];
    if (selection && tool === 'select' && !comparing) outline(x, selection);
    const fit = Math.min((stageSize.w - 32) / base.width, (stageSize.h - 32) / base.height);
    disp = { w: Math.max(1, Math.round(base.width * fit)), h: Math.max(1, Math.round(base.height * fit)) };
  }
  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }
  $effect(() => {
    // Track everything that changes the picture.
    void JSON.stringify(recipe);
    void stageSize.w, stageSize.h, tool, comparing, src, mask, assets, JSON.stringify(selection);
    schedule();
  });
  // Load what the layers need: photos added as layers and saved selection masks.
  $effect(() => {
    for (const l of recipe.layers) {
      if (l.t === 'image' && !assets[l.id]) loadAsset(l.id, api.thumbUrl(l.id, 1440));
      if (l.t === 'sel' && l.shape.k === 'mask' && !assets[l.shape.src]) loadAsset(l.shape.src, l.shape.src);
      if (l.t === 'sel' && l.shape.k === 'subject' && !mask) loadMask();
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
    const k = JSON.stringify([recipe.rotate, recipe.flipH, recipe.flipV, recipe.straighten, recipe.crop]);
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
    commit();
    toast('Auto enhance applied');
  }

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
  function cropDrag(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    const r = view.getBoundingClientRect();
    const start = { ...cropBox };
    const sx = e.clientX, sy = e.clientY;
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const want = aspect ? (aspect === -1 ? ow / oh : aspect) : 0;
    const mv = (ev) => {
      const dx = (ev.clientX - sx) / r.width, dy = (ev.clientY - sy) / r.height;
      let { x, y, w, h } = start;
      if (mode === 'move') {
        x = Math.max(0, Math.min(1 - w, x + dx));
        y = Math.max(0, Math.min(1 - h, y + dy));
      } else {
        if (mode.includes('l')) { x = Math.min(start.x + start.w - 0.05, Math.max(0, x + dx)); w = start.x + start.w - x; }
        if (mode.includes('r')) w = Math.max(0.05, Math.min(1 - x, w + dx));
        if (mode.includes('t')) { y = Math.min(start.y + start.h - 0.05, Math.max(0, y + dy)); h = start.y + start.h - y; }
        if (mode.includes('b')) h = Math.max(0.05, Math.min(1 - y, h + dy));
        if (want) {
          // keep the shape: height follows width
          const nh = (w * ow) / want / oh;
          if (mode.includes('t')) y = start.y + start.h - nh;
          h = nh;
          if (y < 0 || y + h > 1) return;
        }
      }
      recipe.crop = { x, y, w, h };
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      if (recipe.crop && recipe.crop.w > 0.999 && recipe.crop.h > 0.999) recipe.crop = null;
      commit();
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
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

  // ---------- resize ----------
  const natural = $derived.by(() => {
    if (!src) return { w: 0, h: 0 };
    const [ow, oh] = R.orientedSize(src.width, src.height, recipe);
    const c = recipe.crop || { w: 1, h: 1 };
    return { w: Math.max(1, Math.round(ow * c.w)), h: Math.max(1, Math.round(oh * c.h)) };
  });
  let rw = $state(0), rh = $state(0), keep = $state(true);
  $effect(() => {
    if (tool === 'resize') {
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

  // ---------- layers: text, drawing, redaction ----------
  function addText() {
    recipe.layers.push({ t: 'text', text: 'Your text', x: 0.5, y: 0.5, size: 70, color: '#ffffff', font: 'sans', bold: true, shadow: true, bg: '' });
    sel = recipe.layers.length - 1;
    commit();
  }
  const selText = $derived(sel >= 0 && recipe.layers[sel]?.t === 'text' ? recipe.layers[sel] : null);
  function delLayer(i) {
    recipe.layers.splice(i, 1);
    sel = -1;
    commit();
  }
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
    if (tool === 'draw') {
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      const l = { t: 'draw', tool: pen.tool, color: pen.color, size: pen.size * (pen.tool === 'highlighter' ? 3 : 1), points: [p], ...(shapeFill && ['rect', 'ellipse'].includes(pen.tool) ? { fill: true } : {}) };
      recipe.layers.push(l);
      const idx = recipe.layers.length - 1;
      const shape = ['arrow', 'line', 'rect', 'ellipse'].includes(pen.tool);
      const mv = (ev) => {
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
    // Text: pick up and move.
    const hit = [...boxes].reverse().find((b) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h);
    if (!hit) {
      sel = -1;
      return;
    }
    sel = hit.i;
    if (recipe.layers[hit.i].t === 'image') tool = 'layers';
    else if (tool !== 'text' && tool !== 'layers') tool = 'text';
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    const l = recipe.layers[hit.i];
    const o = [l.x, l.y];
    const mv = (ev) => {
      const q = rel(ev);
      l.x = Math.max(0, Math.min(1, o[0] + q[0] - p[0]));
      l.y = Math.max(0, Math.min(1, o[1] + q[1] - p[1]));
    };
    const up = () => {
      view.removeEventListener('pointermove', mv);
      view.removeEventListener('pointerup', up);
      commit();
    };
    view.addEventListener('pointermove', mv);
    view.addEventListener('pointerup', up);
  }
  const selBox = $derived.by(() => {
    void JSON.stringify(recipe.layers);
    void disp;
    return sel >= 0 && !comparing && tool !== 'crop' ? boxes.find((b) => b.i === sel) : null;
  });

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

  // ---------- layers ----------
  const LNAME = { text: 'Text', draw: 'Drawing', redact: 'Hidden part', sel: 'Selection edit', fill: 'Fill', image: 'Photo' };
  function moveLayer(i, d) {
    const j = i + d;
    if (j < 0 || j >= recipe.layers.length) return;
    const a = recipe.layers;
    [a[i], a[j]] = [a[j], a[i]];
    sel = j;
    commit();
  }
  async function addPhotoLayer() {
    let list = [];
    try { list = (await api.items({ view: 'photos', limit: 60 })).items.filter((x) => x.id !== it.id); } catch (e) { return errToast(e); }
    const id = await ask({
      title: 'Add a photo on top',
      choices: list.map((x) => ({ label: x.name, value: x.id, thumb: api.thumbUrl(x.id) })),
      buttons: [{ label: 'Cancel', value: null }],
    });
    if (id == null) return;
    recipe.layers.push({ t: 'image', id, x: 0.7, y: 0.3, w: 0.35, o: 1 });
    sel = recipe.layers.length - 1;
    commit();
  }
  const selLayer = $derived(sel >= 0 ? recipe.layers[sel] : null);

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
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    } else if (e.target.closest('input,textarea,select')) {
      return;
    } else if (e.key === '\\' && !e.repeat) {
      comparing = true;
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) {
      e.preventDefault();
      delLayer(sel);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  }
  function keyUp(e) {
    if (e.key === '\\') comparing = false;
  }
</script>

<svelte:window onkeydown={key} onkeyup={keyUp} />
{#if saving}<SaveDialog item={it} {natural} copy={saving === 'copy'} onsave={saveWith} oncancel={() => (saving = null)} />{/if}

<div class="editor" role="dialog" aria-modal="true" aria-label="Edit {it.name}">
  <div class="vbar">
    <button class="ib" onclick={cancel} aria-label="Close without saving"><Icon name="x" /></button>
    <div class="vt"><b>Edit</b><small>The original is always kept</small></div>
    <span class="grow"></span>
    <button class="ib" onclick={undo} disabled={!hist.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
    <button class="ib" onclick={redo} disabled={!fut.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
    <button class="btn sm hide-sm" onpointerdown={() => (comparing = true)} onpointerup={() => (comparing = false)} onpointerleave={() => (comparing = false)} title="Hold to see the original (\)">Compare</button>
    <button class="btn sm hide-sm" onclick={revertAll} disabled={busy || (!edited && R.isBlank(recipe))}>Revert</button>
    <button class="btn sm" onclick={() => save(true)} disabled={busy || !src}>Save as copy</button>
    <button class="btn sm pri" onclick={() => save(false)} disabled={busy || !src || (!dirty && !edited) || app.status?.readOnly}>{busy ? 'Saving…' : 'Save'}</button>
  </div>

  <div class="ewrap">
    <nav class="etools" aria-label="Tools">
      {#each TOOLS as [k, l, i]}
        <button class:on={tool === k} onclick={() => { tool = k; if (k !== 'text') sel = -1; }} aria-pressed={tool === k}><Icon name={i} /><span>{l}</span></button>
      {/each}
    </nav>

    <div class="ecanvas" bind:this={stage} class:drawing={tool === 'draw' || tool === 'redact' || tool === 'select'}>
      {#if loadErr}
        <div class="empty"><p>{loadErr}</p></div>
      {:else if !src}
        <span class="spin"></span>
      {:else}
        <div class="docwrap" style="width:{disp.w}px;height:{disp.h}px">
          <canvas bind:this={view} style="width:{disp.w}px;height:{disp.h}px" onpointerdown={canvasDown}></canvas>
          {#if tool === 'crop'}
            <div class="cropbox" style="left:{cropBox.x * 100}%;top:{cropBox.y * 100}%;width:{cropBox.w * 100}%;height:{cropBox.h * 100}%" role="presentation" onpointerdown={(e) => cropDrag(e, 'move')}>
              <i class="g1"></i><i class="g2"></i>
              {#each ['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'] as h}
                <span class="h {h}" role="presentation" onpointerdown={(e) => cropDrag(e, h)}></span>
              {/each}
            </div>
          {/if}
          {#if selBox}
            <div class="selbox" style="left:{selBox.x * 100}%;top:{selBox.y * 100}%;width:{selBox.w * 100}%;height:{selBox.h * 100}%"></div>
          {/if}
        </div>
        <button class="cmpfab show-sm" onpointerdown={() => (comparing = true)} onpointerup={() => (comparing = false)} onpointerleave={() => (comparing = false)}>Hold to compare</button>
      {/if}
    </div>

    <aside class="eside" aria-label="Tool settings">
      {#if tool === 'adjust'}
        <div class="ehead"><h4>Adjust</h4><button class="btn sm" onclick={auto} disabled={!src}><Icon name="wand" size={16} />Auto</button></div>
        {#each R.ADJ as [k, l, mn, mx]}
          <label class="sl"><span>{l}</span><output>{recipe.adj[k]}</output>
            <input type="range" min={mn} max={mx} value={recipe.adj[k]} oninput={(e) => setAdj(k, e.target.value)} onchange={commit} ondblclick={() => { setAdj(k, 0); commit(); }} />
          </label>
        {/each}
        <p class="hint">Double-click a slider to reset it.</p>
      {:else if tool === 'filters'}
        <h4>Filters</h4>
        <div class="presets">
          {#each R.FILTERS as [k, l]}
            <button class:on={recipe.filter === k} onclick={() => { recipe.filter = k; commit(); }}>{l}</button>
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
        <div class="brow">
          <button class="btn sm" onclick={() => turn(-1)}>Rotate left</button>
          <button class="btn sm" onclick={() => turn(1)}>Rotate right</button>
          <button class="btn sm" onclick={() => flip('flipH')}>Flip ↔</button>
          <button class="btn sm" onclick={() => flip('flipV')}>Flip ↕</button>
        </div>
        {#if recipe.crop}<button class="btn sm ghost" onclick={() => { recipe.crop = null; aspect = 0; commit(); }}>Reset crop</button>{/if}
        <p class="hint">Drag the frame or its edges. Switch tools to see the result.</p>
      {:else if tool === 'resize'}
        <h4>Resize</h4>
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
        <button class="btn sm pri" onclick={applySize}>Apply</button>
      {:else if tool === 'text'}
        <div class="ehead"><h4>Text</h4><button class="btn sm pri" onclick={addText}><Icon name="plus" size={16} />Add text</button></div>
        {#if selText}
          <label class="fld">Text<textarea class="inp" rows="2" value={selText.text} oninput={(e) => (selText.text = e.target.value)} onchange={commit}></textarea></label>
          <label class="fld">Font
            <select class="inp" value={selText.font} onchange={(e) => { selText.font = e.target.value; commit(); }}>
              <option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option><option value="hand">Handwriting</option>
            </select></label>
          <label class="sl"><span>Size</span><output>{selText.size}</output>
            <input type="range" min="10" max="400" value={selText.size} oninput={(e) => (selText.size = +e.target.value)} onchange={commit} /></label>
          <div class="sw-row" role="group" aria-label="Text color">
            {#each COLORS as c}<button class="swatch" class:on={selText.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => { selText.color = c; commit(); }}></button>{/each}
            <input type="color" value={selText.color} aria-label="Any color" onchange={(e) => { selText.color = e.target.value; commit(); }} />
          </div>
          <label class="ck"><input type="checkbox" checked={selText.bold} onchange={(e) => { selText.bold = e.target.checked; commit(); }} /> Bold</label>
          <label class="ck"><input type="checkbox" checked={selText.shadow} onchange={(e) => { selText.shadow = e.target.checked; commit(); }} /> Shadow</label>
          <label class="ck"><input type="checkbox" checked={!!selText.bg} onchange={(e) => { selText.bg = e.target.checked ? 'rgba(0,0,0,.55)' : ''; commit(); }} /> Background</label>
          <button class="btn sm ghost" onclick={() => delLayer(sel)}><Icon name="trash" size={16} />Remove this text</button>
        {:else}
          <p class="hint">Add text, or tap text on the photo to change it. Drag it to move it.</p>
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
          <div class="sw-row" role="group" aria-label="Color">
            {#each COLORS as c}<button class="swatch" class:on={pen.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => (pen.color = c)}></button>{/each}
            <input type="color" bind:value={pen.color} aria-label="Any color" />
          </div>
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
        <div class="sw-row" role="group" aria-label="Fill color">
          {#each COLORS as c}<button class="swatch" class:on={selColor === c} style="background:{c}" aria-label="Fill with {c}" onclick={() => (selColor = c)}></button>{/each}
          <input type="color" bind:value={selColor} aria-label="Any fill color" />
        </div>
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
          <button class="btn sm" onclick={addPhotoLayer}><Icon name="plus" size={16} />Photo</button>
          <button class="btn sm" onclick={() => { tool = 'text'; addText(); }}><Icon name="text" size={16} />Text</button>
          <button class="btn sm" onclick={() => { tool = 'draw'; pen.tool = 'rect'; }}><Icon name="frame" size={16} />Shape</button>
        </div>
        <div class="llist">
          {#each [...recipe.layers.keys()].reverse() as i (i)}
            {@const l = recipe.layers[i]}
            <div class="lrow" class:on={sel === i} role="button" tabindex="0" onclick={() => (sel = i)} onkeydown={(e) => e.key === 'Enter' && (sel = i)}>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); l.hidden = !l.hidden; commit(); }} aria-label={l.hidden ? 'Show' : 'Hide'}><Icon name={l.hidden ? 'eyeoff' : 'eye'} size={16} /></button>
              <span class="grow">{LNAME[l.t] || l.t}{l.t === 'text' ? `: ${l.text.slice(0, 18)}` : l.t === 'draw' ? ` (${l.tool})` : l.t === 'sel' ? ` (${l.op})` : ''}</span>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); moveLayer(i, 1); }} disabled={i === recipe.layers.length - 1} aria-label="Move up"><Icon name="up" size={16} /></button>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); moveLayer(i, -1); }} disabled={i === 0} aria-label="Move down"><Icon name="down" size={16} /></button>
              <button class="ib sm" onclick={(e) => { e.stopPropagation(); delLayer(i); }} aria-label="Delete"><Icon name="trash" size={16} /></button>
            </div>
          {/each}
          {#if !recipe.layers.length}<p class="hint">No layers yet. The photo is always the bottom layer and is never changed.</p>{/if}
        </div>
        {#if selLayer}
          <label class="sl"><span>Opacity</span><output>{Math.round((selLayer.o ?? 1) * 100)}</output>
            <input type="range" min="0" max="100" value={Math.round((selLayer.o ?? 1) * 100)} oninput={(e) => (selLayer.o = +e.target.value / 100)} onchange={commit} /></label>
          {#if selLayer.t === 'image'}
            <label class="sl"><span>Size</span><output>{Math.round(selLayer.w * 100)}%</output>
              <input type="range" min="5" max="150" value={Math.round(selLayer.w * 100)} oninput={(e) => (selLayer.w = +e.target.value / 100)} onchange={commit} /></label>
            <p class="hint">Drag the photo on the canvas to move it.</p>
          {/if}
        {/if}
      {:else if tool === 'redact'}
        <h4>Hide parts</h4>
        <div class="chips">
          {#each [['pixelate', 'Pixelate'], ['blur', 'Blur'], ['black', 'Black box']] as [k, l]}<button class:on={redactMode === k} onclick={() => (redactMode = k)}>{l}</button>{/each}
        </div>
        <p class="hint">Drag over faces, number plates, addresses or screens. The saved file only has the hidden version; the original stays as it was.</p>
        {#if recipe.layers.some((l) => l.t === 'redact')}<button class="btn sm ghost" onclick={() => { recipe.layers = recipe.layers.filter((l) => l.t !== 'redact'); commit(); }}>Remove all</button>{/if}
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
  </div>
</div>
