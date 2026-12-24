<script>
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, confirm, errToast, refresh, toast } from './store.svelte.js';
  import { timecode } from './fmt.js';

  const it = app.editor.item;
  const FPS = 30;
  let video = $state();
  let audio = $state();
  let dur = $state(it.duration || 0);
  let t = $state(0);
  let playing = $state(false);
  let cuts = $state([]); // split points, seconds, sorted
  let removed = $state([]); // segment indexes that are cut out
  let exact = $state(false);
  let busy = $state(false);
  let bar = $state();
  let scroller = $state();
  let tab = $state('cut');
  let tlZoom = $state(1);
  let vw = $state(it.width || 16);
  let vh = $state(it.height || 9);
  let exporting = $state(false);

  // Everything beyond cuts; sent to the server as `look`.
  let speed = $state(1);
  let filter = $state('');
  let bright = $state(0);
  let contrast = $state(0);
  let sat = $state(0);
  let stabilize = $state(false);
  let zoom = $state(false);
  let crop = $state(null); // [x, y, w, h] fractions
  let cropRatio = $state('');
  let volume = $state(1);
  let text = $state('');
  let tSize = $state(8); // percent of the height
  let tColor = $state('#ffffff');
  let tPos = $state('bottom');
  let tBox = $state(true);
  let tFrom = $state(null); // seconds of the result
  let tTo = $state(null);
  let music = $state(null); // File
  let musicUrl = $state('');
  let musicVol = $state(0.8);
  let marks = $state([]); // watermarks to remove: {area: [x, y, w, h] fractions, whole, from, to}
  let mark = $state(-1); // the selected one
  let finding = $state(false);
  let preview = $state(''); // the frame on screen with the marks removed (object URL)
  let previewing = $state(false);
  let format = $state('mp4');
  let height = $state(0);

  const bounds = $derived([0, ...cuts, dur]);
  const segs = $derived(bounds.slice(0, -1).map((s, i) => ({ i, start: s, end: bounds[i + 1], keep: !removed.includes(i) })));
  const kept = $derived(segs.filter((s) => s.keep));
  const keptLen = $derived(kept.reduce((a, s) => a + s.end - s.start, 0));
  const resultLen = $derived(keptLen / speed);
  const cur = $derived(segs.find((s) => t >= s.start && t < s.end) || segs[segs.length - 1]);
  const lookOn = $derived(speed !== 1 || filter || bright || contrast || sat || stabilize || zoom || crop || volume !== 1 || text.trim() || music || marks.length);
  const cutDirty = $derived(cuts.length > 0 || removed.length > 0);
  const dirty = $derived(cutDirty || !!lookOn);
  const rt = $derived(resultTime(t));
  const textOn = $derived(text.trim() && (tFrom == null || rt >= tFrom) && (tTo == null || rt <= tTo));

  const FILTERS = [
    ['', 'None', ''],
    ['bw', 'Mono', 'grayscale(1)'],
    ['warm', 'Warm', 'sepia(.25) saturate(1.15)'],
    ['cool', 'Cool', 'hue-rotate(-12deg) saturate(.95) brightness(1.02)'],
    ['vivid', 'Vivid', 'saturate(1.45) contrast(1.1)'],
    ['fade', 'Fade', 'contrast(.82) brightness(1.05) saturate(.75)'],
    ['vintage', 'Vintage', 'sepia(.45) contrast(.9) saturate(.85)']
  ];
  const cssFilter = $derived(
    `brightness(${1 + bright * 0.3}) contrast(${1 + contrast * 0.6}) saturate(${1 + sat}) ${FILTERS.find((f) => f[0] === filter)?.[2] || ''}`
  );
  const RATIOS = [['', 'Off'], ['free', 'Free'], ['1:1', '1:1'], ['9:16', '9:16'], ['16:9', '16:9'], ['4:5', '4:5'], ['4:3', '4:3']];
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];
  const SIZES = [[0, 'Original'], [2160, '4K'], [1080, '1080p'], [720, '720p'], [480, '480p']];
  const FORMATS = [['mp4', 'MP4', 'Plays everywhere'], ['mov', 'MOV', 'For Apple apps'], ['webm', 'WebM', 'Smaller, for the web'], ['gif', 'GIF', 'Silent loop, 12 fps']];
  const COLORS = ['#ffffff', '#000000', '#ffd60a', '#ff453a', '#30d158', '#0a84ff'];

  $effect(() => {
    if (video) video.playbackRate = speed;
  });
  $effect(() => {
    if (!video) return;
    video.muted = volume === 0;
    video.volume = Math.min(1, volume);
  });
  $effect(() => {
    if (audio) audio.volume = Math.min(1, musicVol);
  });
  // Keep the playhead in view when the timeline is zoomed in.
  $effect(() => {
    if (!scroller || tlZoom === 1) return;
    const x = (t / (dur || 1)) * scroller.scrollWidth;
    if (x < scroller.scrollLeft + 20 || x > scroller.scrollLeft + scroller.clientWidth - 20) scroller.scrollLeft = x - scroller.clientWidth / 2;
  });

  // Seconds into the saved video for a time in the original.
  function resultTime(at) {
    let acc = 0;
    for (const s of kept) {
      if (at >= s.end) acc += s.end - s.start;
      else {
        if (at > s.start) acc += at - s.start;
        break;
      }
    }
    return acc / speed;
  }

  function loaded() {
    dur = video.duration || dur;
    vw = video.videoWidth || vw;
    vh = video.videoHeight || vh;
  }
  function syncMusic() {
    if (!audio || !musicUrl) return;
    const want = rt % (audio.duration || 1e9);
    if (Math.abs(audio.currentTime - want) > 0.3) audio.currentTime = want || 0;
    if (playing && audio.paused) audio.play().catch(() => {});
    if (!playing && !audio.paused) audio.pause();
  }
  function tick() {
    t = video.currentTime;
    // Preview the result: jump over parts that are cut out.
    if (playing && cur && !cur.keep) {
      const next = segs.find((s) => s.keep && s.start >= cur.end - 0.001);
      if (next) video.currentTime = next.start;
      else video.pause();
    }
    syncMusic();
  }
  function toggle() {
    video.paused ? video.play() : video.pause();
  }
  function frame(d) {
    video.pause();
    video.currentTime = Math.max(0, Math.min(dur, video.currentTime + d / FPS));
  }
  function seekTo(e) {
    const go = (ev) => {
      const r = bar.getBoundingClientRect();
      video.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * dur;
    };
    go(e);
    const up = () => {
      removeEventListener('pointermove', go);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', go);
    addEventListener('pointerup', up);
  }

  // Segment indexes shift when a split is added; keep "removed" pointing at the same time ranges.
  function addCut(at) {
    if (at <= 0.05 || at >= dur - 0.05 || cuts.some((c) => Math.abs(c - at) < 0.05)) return -1;
    const idx = segs.findIndex((s) => at > s.start && at < s.end);
    cuts = [...cuts, at].sort((a, b) => a - b);
    removed = removed.flatMap((r) => (r < idx ? [r] : r === idx ? [r, r + 1] : [r + 1]));
    return idx;
  }
  function split() {
    if (addCut(t) < 0) toast('Move the playhead to where you want to split');
  }
  function toggleSeg(i) {
    removed = removed.includes(i) ? removed.filter((r) => r !== i) : [...removed, i];
    if (segs.every((s) => !s.keep)) {
      removed = removed.filter((r) => r !== i);
      toast('Keep at least one part');
    }
  }
  function trimStart() {
    addCut(t);
    removed = [...new Set([...removed, ...segs.filter((s) => s.end <= t + 0.06).map((s) => s.i)])];
    if (segs.every((s) => !s.keep)) removed = removed.slice(0, -1);
  }
  function trimEnd() {
    addCut(t);
    removed = [...new Set([...removed, ...segs.filter((s) => s.start >= t - 0.06).map((s) => s.i)])];
    if (segs.every((s) => !s.keep)) removed = removed.slice(0, -1);
  }
  function reset() {
    cuts = [];
    removed = [];
    speed = 1;
    filter = '';
    bright = contrast = sat = 0;
    stabilize = zoom = false;
    crop = null;
    cropRatio = '';
    volume = 1;
    text = '';
    tFrom = tTo = null;
    pickMusic(null);
    marks = [];
    mark = -1;
  }

  // Crop: a ratio sets the box, centered; dragging moves it, corners resize a free box.
  function setRatio(r) {
    cropRatio = r;
    if (!r) return (crop = null);
    if (r === 'free') return (crop = crop || [0.1, 0.1, 0.8, 0.8]);
    const [a, b] = r.split(':').map(Number);
    const want = a / b;
    const have = vw / vh;
    let w = 1, h = 1;
    if (want < have) w = want / have;
    else h = have / want;
    crop = [(1 - w) / 2, (1 - h) / 2, w, h];
  }
  function cropDrag(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    const box = e.currentTarget.closest('.vwrap').getBoundingClientRect();
    const [x0, y0, w0, h0] = crop;
    const sx = e.clientX, sy = e.clientY;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const move = (ev) => {
      const dx = (ev.clientX - sx) / box.width, dy = (ev.clientY - sy) / box.height;
      if (mode === 'move') crop = [clamp(x0 + dx, 0, 1 - w0), clamp(y0 + dy, 0, 1 - h0), w0, h0];
      else {
        let w = clamp(w0 + dx, 0.1, 1 - x0), h = clamp(h0 + dy, 0.1, 1 - y0);
        if (cropRatio !== 'free') {
          const [a, b] = cropRatio.split(':').map(Number);
          const k = (a / b) * (vh / vw);
          h = w / k;
          if (y0 + h > 1) { h = 1 - y0; w = h * k; }
        }
        crop = [x0, y0, w, h];
      }
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  // Watermarks: found on the server, or boxes dragged over the video.
  async function findMarks() {
    finding = true;
    try {
      const r = await api.videoMarks(it.id);
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.02);
      const found = r.boxes.filter((b) => !marks.some((m) => near(m.area, b)));
      if (found.length) {
        marks = [...marks, ...found.map((area) => ({ area, whole: false, from: null, to: null }))];
        mark = marks.length - 1;
        toast(found.length > 1 ? `Found ${found.length} marks. Remove any box that isn’t a watermark.` : 'Found one. See the result to check it.');
      } else if (marks.length) toast('Nothing else found');
      else toast(r.still ? 'The camera holds still in this video, so a watermark can’t be told from the scene. Draw a box around it.' : 'No watermark found by itself. Draw a box around it.');
    } catch (e) { errToast(e); }
    finding = false;
  }
  function markDrag(e, i = -1, mode = 'new') {
    e.preventDefault();
    e.stopPropagation();
    const box = e.currentTarget.closest('.vwrap').getBoundingClientRect();
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const at = (ev) => [clamp((ev.clientX - box.left) / box.width, 0, 1), clamp((ev.clientY - box.top) / box.height, 0, 1)];
    const [sx, sy] = at(e);
    video.pause();
    dropPreview();
    mark = i;
    const start = i >= 0 ? [...marks[i].area] : null;
    const move = (ev) => {
      const [x, y] = at(ev);
      if (mode === 'new') {
        const area = [Math.min(sx, x), Math.min(sy, y), Math.abs(x - sx), Math.abs(y - sy)];
        if (area[2] * box.width < 6 || area[3] * box.height < 6) return;
        if (mark < 0) {
          marks = [...marks, { area, whole: false, from: null, to: null }];
          mark = marks.length - 1;
        } else marks[mark].area = area;
        return;
      }
      const [x0, y0, w, h] = start;
      if (mode === 'move') marks[i].area = [clamp(x0 + x - sx, 0, 1 - w), clamp(y0 + y - sy, 0, 1 - h), w, h];
      else marks[i].area = [x0, y0, clamp(w + x - sx, 0.01, 1 - x0), clamp(h + y - sy, 0.01, 1 - y0)];
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  function dropMark(i) {
    marks = marks.filter((_, k) => k !== i);
    mark = marks.length - 1;
  }
  const markOn = (m, at) => (m.from == null || at >= m.from) && (m.to == null || at <= m.to);
  let previewRun = 0;
  function dropPreview() {
    previewRun++;
    previewing = false;
    if (preview) URL.revokeObjectURL(preview);
    preview = '';
  }
  async function showPreview() {
    video.pause();
    dropPreview();
    const run = previewRun;
    previewing = true;
    try {
      const b = await api.marksPreview(it.id, marks, video.currentTime);
      if (run === previewRun) preview = URL.createObjectURL(b);
    } catch (e) { if (run === previewRun) errToast(e); }
    if (run === previewRun) previewing = false;
  }
  // The preview is one frame: it goes when the playhead, the marks or the tab change.
  $effect(() => {
    void t, tab, JSON.stringify(marks);
    return () => untrack(dropPreview);
  });

  function pickMusic(f) {
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    music = f;
    musicUrl = f ? URL.createObjectURL(f) : '';
  }

  // The text layer, drawn at the cropped frame's size; the server scales it to the output.
  async function textLayer() {
    const cw = Math.max(2, Math.round(vw * (crop ? crop[2] : 1)));
    const ch = Math.max(2, Math.round(vh * (crop ? crop[3] : 1)));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    const px = Math.round((ch * tSize) / 100);
    g.font = `700 ${px}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // Wrap like the preview: lines fit 92% of the width.
    const lines = [];
    for (const para of text.trim().split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const next = line ? line + ' ' + word : word;
        if (line && g.measureText(next).width + px * 0.8 > cw * 0.92) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      lines.push(line);
    }
    const lh = px * 1.25;
    const y0 = tPos === 'top' ? ch * 0.08 + lh / 2 : tPos === 'middle' ? ch / 2 - ((lines.length - 1) * lh) / 2 : ch * 0.92 - lh / 2 - (lines.length - 1) * lh;
    lines.forEach((ln, i) => {
      const y = y0 + i * lh;
      if (tBox) {
        const w = g.measureText(ln).width + px * 0.8;
        g.fillStyle = 'rgba(0,0,0,.55)';
        g.beginPath();
        g.roundRect(cw / 2 - w / 2, y - lh / 2, w, lh, px * 0.25);
        g.fill();
      } else {
        g.shadowColor = 'rgba(0,0,0,.6)';
        g.shadowBlur = px * 0.2;
      }
      g.fillStyle = tColor;
      g.fillText(ln, cw / 2, y);
      g.shadowBlur = 0;
    });
    return await new Promise((r) => c.toBlob(r, 'image/png'));
  }

  async function save(splitParts) {
    if (!kept.length) return;
    if (!dirty) return toast('Make a change first');
    busy = true;
    video?.pause();
    try {
      const look = {
        speed, filter, brightness: bright, contrast, saturation: sat, stabilize, zoom,
        crop: crop && crop.map((v) => Math.round(v * 10000) / 10000),
        volume: volume === 1 ? null : volume,
        remove: $state.snapshot(marks),
        format, height
      };
      if (text.trim()) {
        look.overlay = (await api.editUpload('overlay', await textLayer())).token;
        look.overlay_from = tFrom;
        look.overlay_to = tTo;
      }
      if (music && format !== 'gif') {
        look.music = (await api.editUpload('music', music)).token;
        look.music_volume = musicVol;
      }
      const parts = kept.map((s) => ({ start: s.start, end: s.end }));
      const r = await api.cutVideo(it.id, { parts, split: splitParts, exact, look });
      toast(r.ids.length > 1 ? `Saved ${r.ids.length} videos. The original is unchanged.` : 'Saved as a new video. The original is unchanged.');
      refresh();
      const cb = app.editor?.onDone;
      app.editor = null;
      cb?.(r.ids[0], true);
    } catch (e) { errToast(e); }
    busy = false;
    exporting = false;
  }
  async function cancel() {
    if (exporting) return (exporting = false);
    if (dirty && !(await confirm('Leave without saving?', 'Your changes will be lost.', 'Leave', true))) return;
    pickMusic(null);
    dropPreview();
    const cb = app.editor?.onDone;
    app.editor = null;
    cb?.();
  }
  function key(e) {
    if (app.dialog || e.target.closest('input,textarea,select')) return;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); toggle(); }
    else if (k === ',' || k === '.') frame(k === '.' ? 1 : -1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); video.currentTime = Math.max(0, Math.min(dur, t + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 1))); }
    else if (k === 's') split();
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (tab === 'remove') { if (marks[mark]) dropMark(mark); } else if (cur) toggleSeg(cur.i); }
    else if (k === '[') trimStart();
    else if (k === ']') trimEnd();
    else if (k === '+' || k === '=') tlZoom = Math.min(8, tlZoom * 2);
    else if (k === '-') tlZoom = Math.max(1, tlZoom / 2);
    else if (k === 'Escape') cancel();
  }
  const pct = (x) => (dur ? (x / dur) * 100 : 0);
  const TABS = [['cut', 'scissors', 'Cut'], ['speed', 'speed', 'Speed'], ['adjust', 'sliders', 'Adjust'], ['crop', 'crop', 'Crop'], ['remove', 'eraser', 'Remove'], ['text', 'text', 'Text'], ['music', 'music', 'Music']];
  const fmtS = (s) => (s == null ? '' : timecode(s, FPS));
  const outH = $derived(Math.round(vh * (crop ? crop[3] : 1)));
</script>

<svelte:window onkeydown={key} />

<div class="editor" role="dialog" aria-modal="true" aria-label="Edit {it.name}">
  <div class="vbar">
    <button class="ib" onclick={cancel} aria-label="Close without saving"><Icon name="x" /></button>
    <div class="vt"><b>Edit video</b><small>Saved as new videos; the original is kept</small></div>
    <span class="grow"></span>
    <button class="btn sm hide-sm" onclick={reset} disabled={!dirty || busy}>Reset</button>
    <button class="btn sm pri" onclick={() => (exporting = true)} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save…'}</button>
  </div>
  <div class="vedit">
    <div class="vstage2">
      <div class="vwrap">
        <!-- svelte-ignore a11y_media_has_caption -->
        <video bind:this={video} src={api.fileUrl(it.id)} playsinline preload="auto" style="filter:{cssFilter}" onloadedmetadata={loaded} ontimeupdate={tick} onseeked={() => (t = video.currentTime)} onplay={() => (playing = true)} onpause={() => { playing = false; syncMusic(); }} onclick={toggle}></video>
        {#if crop}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="cropbox" style="left:{crop[0] * 100}%;top:{crop[1] * 100}%;width:{crop[2] * 100}%;height:{crop[3] * 100}%" onpointerdown={(e) => cropDrag(e, 'move')}>
            <i class="g1"></i><i class="g2"></i>
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <span class="h br" onpointerdown={(e) => cropDrag(e, 'size')}></span>
          </div>
        {/if}
        {#if preview}<img class="vpreview" src={preview} alt="This frame with the watermark removed" style="filter:{cssFilter}" />{/if}
        {#if tab === 'remove'}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="marks" class:quiet={!!preview} onpointerdown={(e) => markDrag(e)}>
            {#each marks as m, i}
              {#if markOn(m, t)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div class="mark" class:on={mark === i} style="left:{m.area[0] * 100}%;top:{m.area[1] * 100}%;width:{m.area[2] * 100}%;height:{m.area[3] * 100}%" onpointerdown={(e) => markDrag(e, i, 'move')}>
                  <span class="mh" onpointerdown={(e) => markDrag(e, i, 'size')}></span>
                </div>
              {/if}
            {/each}
          </div>
        {/if}
        {#if textOn}
          <div class="vtext {tPos}" class:box={tBox} style="left:{crop ? crop[0] * 100 : 0}%;width:{crop ? crop[2] * 100 : 100}%;top:{crop ? crop[1] * 100 : 0}%;height:{crop ? crop[3] * 100 : 100}%;--ts:{tSize};--tc:{tColor}">
            <span>{text.trim()}</span>
          </div>
        {/if}
      </div>
      {#if musicUrl}<audio bind:this={audio} src={musicUrl} loop preload="auto"></audio>{/if}
    </div>
    <div class="vcontrols">
      <div class="row1">
        <button class="ib" onclick={() => frame(-1)} title="Previous frame (,)" aria-label="Previous frame"><Icon name="skipb" /></button>
        <button class="ib big" onclick={toggle} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button class="ib" onclick={() => frame(1)} title="Next frame (.)" aria-label="Next frame"><Icon name="skipf" /></button>
        <span class="tc">{timecode(t, FPS)}</span>
        <span class="muted">/ {timecode(dur, FPS)}</span>
        <span class="grow"></span>
        <span class="muted hide-sm">Result: {timecode(resultLen, FPS)}</span>
        <label class="tlz" title="Zoom the timeline (+ and -)">
          <Icon name="search" size={15} />
          <input type="range" min="0" max="3" step="1" value={Math.log2(tlZoom)} oninput={(e) => (tlZoom = 2 ** +e.currentTarget.value)} aria-label="Timeline zoom" />
          <output>{tlZoom}×</output>
        </label>
      </div>
      <div class="tlscroll" bind:this={scroller}>
        <div class="timeline" style="width:{tlZoom * 100}%" bind:this={bar} role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax={dur} aria-valuenow={t} onpointerdown={seekTo}>
          {#each segs as s (s.i + ':' + s.start)}
            <div class="seg" class:off={!s.keep} class:cur={cur === s} style="left:{pct(s.start)}%;width:{pct(s.end - s.start)}%"></div>
          {/each}
          {#each cuts as c}<div class="cutmark" style="left:{pct(c)}%"></div>{/each}
          {#if tlZoom > 1}
            {#each Array.from({ length: Math.floor(dur) + 1 }, (_, i) => i).filter((i) => i % Math.max(1, Math.round(8 / tlZoom)) === 0) as s}
              <span class="tick" style="left:{pct(s)}%">{timecode(s, 1)}</span>
            {/each}
          {/if}
          <div class="head" style="left:{pct(t)}%"></div>
        </div>
      </div>
      <div class="vtabs" role="tablist">
        {#each TABS as [id, icon, label]}
          <button role="tab" class:on={tab === id} aria-selected={tab === id} onclick={() => (tab = id)}><Icon name={icon} size={17} />{label}</button>
        {/each}
      </div>
      <div class="vpanel">
        {#if tab === 'cut'}
          <div class="row2">
            <button class="btn sm" onclick={trimStart} title="Cut out everything before the playhead ([)">Trim start</button>
            <button class="btn sm" onclick={split} title="Split at the playhead (S)"><Icon name="scissors" size={16} />Split here</button>
            <button class="btn sm" onclick={trimEnd} title="Cut out everything after the playhead (])">Trim end</button>
            {#if cur && segs.length > 1}
              <button class="btn sm" class:dan={cur.keep} onclick={() => toggleSeg(cur.i)} title="Delete">{cur.keep ? 'Cut out this part' : 'Keep this part'}</button>
            {/if}
            <span class="grow"></span>
            <label class="ck"><input type="checkbox" bind:checked={exact} /> Exact cuts</label>
          </div>
          <p class="hint">{exact || lookOn ? 'Cuts land on the frame you chose. Saving re-encodes the video, which takes longer.' : 'Fast cuts keep the original quality, but each part starts at the nearest keyframe, up to a couple of seconds early.'} Play to preview: parts you cut out are skipped.</p>
        {:else if tab === 'speed'}
          <div class="chips">
            {#each SPEEDS as s}<button class:on={speed === s} onclick={() => (speed = s)}>{s}×</button>{/each}
          </div>
          <p class="hint">{speed === 1 ? 'Normal speed.' : speed < 1 ? `Slow motion: the result is ${timecode(resultLen, FPS)} long.` : `Faster: the result is ${timecode(resultLen, FPS)} long.`} The sound keeps its pitch.</p>
        {:else if tab === 'adjust'}
          <div class="chips">
            {#each FILTERS as [id, label]}<button class:on={filter === id} onclick={() => (filter = id)}>{label}</button>{/each}
          </div>
          <div class="three">
            <label class="sl">Brightness <output>{Math.round(bright * 100)}</output><input type="range" min="-1" max="1" step="0.01" bind:value={bright} /></label>
            <label class="sl">Contrast <output>{Math.round(contrast * 100)}</output><input type="range" min="-1" max="1" step="0.01" bind:value={contrast} /></label>
            <label class="sl">Saturation <output>{Math.round(sat * 100)}</output><input type="range" min="-1" max="1" step="0.01" bind:value={sat} /></label>
          </div>
          <div class="row2">
            <label class="ck"><input type="checkbox" bind:checked={stabilize} /> Stabilize shaky footage</label>
            <label class="ck"><input type="checkbox" bind:checked={zoom} /> Slow zoom in</label>
          </div>
          {#if stabilize || zoom}<p class="hint">Stabilizing and zoom are applied when you save.</p>{/if}
        {:else if tab === 'crop'}
          <div class="chips">
            {#each RATIOS as [id, label]}<button class:on={cropRatio === id} onclick={() => setRatio(id)}>{label}</button>{/each}
          </div>
          <p class="hint">{crop ? 'Drag the box to move it; drag its corner to resize.' : 'Pick a shape to crop the video, such as 9:16 for stories.'}</p>
        {:else if tab === 'remove'}
          <div class="row2">
            <button class="btn sm" onclick={findMarks} disabled={finding}><Icon name="wand" size={16} />{finding ? 'Looking…' : 'Find it for me'}</button>
            {#if marks.length}<button class="btn sm" onclick={showPreview} disabled={previewing}><Icon name="eye" size={16} />{previewing ? 'Removing…' : 'See the result'}</button>{/if}
            {#if marks[mark]}
              <button class="btn sm" onclick={() => { marks[mark].from = t; if (marks[mark].to != null && marks[mark].to <= t) marks[mark].to = null; }} title="The watermark shows from here">Starts here{marks[mark].from != null ? ` (${fmtS(marks[mark].from)})` : ''}</button>
              <button class="btn sm" onclick={() => { if (t > (marks[mark].from ?? 0)) marks[mark].to = t; }} title="The watermark is gone after here">Ends here{marks[mark].to != null ? ` (${fmtS(marks[mark].to)})` : ''}</button>
              {#if marks[mark].from != null || marks[mark].to != null}<button class="btn sm ghost" onclick={() => { marks[mark].from = marks[mark].to = null; }}>Whole video</button>{/if}
              <button class="btn sm ghost" onclick={() => dropMark(mark)}><Icon name="trash" size={16} />Delete box</button>
              <span class="grow"></span>
              <label class="ck"><input type="checkbox" bind:checked={marks[mark].whole} /> Fill the whole box</label>
            {/if}
          </div>
          <p class="hint">{!marks.length ? 'Removes a watermark or logo. Let it be found, or drag a box around it on the video.' : preview ? 'This is how this frame will look. Traces left? Turn on Fill the whole box.' : 'If the watermark jumps around, draw a box for each spot and set when it starts and ends.'}</p>
        {:else if tab === 'text'}
          <textarea class="inp" rows="2" placeholder="Add a caption or title" bind:value={text}></textarea>
          <div class="row2">
            <div class="seg sm">
              {#each [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']] as [id, label]}<button class:on={tPos === id} onclick={() => (tPos = id)}>{label}</button>{/each}
            </div>
            <div class="sw-row">
              {#each COLORS as c}<button class="swatch" class:on={tColor === c} style="background:{c}" aria-label="Text color {c}" onclick={() => (tColor = c)}></button>{/each}
            </div>
            <label class="ck"><input type="checkbox" bind:checked={tBox} /> Background</label>
          </div>
          <label class="sl">Size <output>{tSize}</output><input type="range" min="3" max="20" step="1" bind:value={tSize} /></label>
          <div class="row2">
            <button class="btn sm" onclick={() => (tFrom = rt)}>Start here{tFrom != null ? ` (${fmtS(tFrom)})` : ''}</button>
            <button class="btn sm" onclick={() => (tTo = rt)}>End here{tTo != null ? ` (${fmtS(tTo)})` : ''}</button>
            {#if tFrom != null || tTo != null}<button class="btn sm ghost" onclick={() => (tFrom = tTo = null)}>Whole video</button>{/if}
          </div>
        {:else if tab === 'music'}
          <div class="row2">
            <label class="btn sm"><Icon name="music" size={16} />{music ? 'Change track' : 'Add a music track'}<input type="file" accept="audio/*" hidden onchange={(e) => pickMusic(e.currentTarget.files[0] || null)} /></label>
            {#if music}<span class="muted">{music.name}</span><button class="btn sm ghost" onclick={() => pickMusic(null)}>Remove</button>{/if}
          </div>
          <div class="three">
            <label class="sl">Video sound <output>{Math.round(volume * 100)}%</output><input type="range" min="0" max="2" step="0.05" bind:value={volume} /></label>
            {#if music}<label class="sl">Music <output>{Math.round(musicVol * 100)}%</output><input type="range" min="0" max="2" step="0.05" bind:value={musicVol} /></label>{/if}
          </div>
          <p class="hint">The track loops under the whole video. Set the video sound to 0 to mute it.</p>
        {/if}
      </div>
    </div>
  </div>

  {#if exporting}
    <div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && (exporting = false)}>
      <div class="modal wide savedlg vsave" role="dialog" aria-modal="true" aria-label="Save video">
        <h3>Save video</h3>
        <div class="fld">Format</div>
        <div class="fmts">
          {#each FORMATS as [id, label, note]}
            <button class:on={format === id} onclick={() => (format = id)}><b>{label}</b><small>{note}</small></button>
          {/each}
        </div>
        <div class="fld">Size</div>
        <div class="chips">
          {#each SIZES.filter(([h]) => h === 0 || h < outH) as [h, label]}<button class:on={height === h} onclick={() => (height = h)}>{label}</button>{/each}
        </div>
        {#if format === 'gif' && music}<p class="hint">GIFs have no sound, so the music is left out.</p>{/if}
        <p class="hint">About {timecode(resultLen, FPS)} long. {kept.length > 1 ? `${kept.length} parts.` : ''} The original stays as it is.</p>
        <div class="row2 end">
          <button class="btn" onclick={() => (exporting = false)}>Cancel</button>
          {#if kept.length > 1}<button class="btn" disabled={busy} onclick={() => save(true)} title="Each kept part becomes its own video">Save parts separately</button>{/if}
          <button class="btn pri" disabled={busy} onclick={() => save(false)}>{busy ? 'Saving…' : 'Save new video'}</button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .vedit { display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 0; }
  .vstage2 { display: grid; place-items: center; min-height: 0; background: #000; overflow: hidden; }
  .vwrap { position: relative; line-height: 0; max-width: 100%; }
  .vwrap video { max-width: 100%; max-height: calc(100dvh - 330px); display: block; }
  .vwrap .cropbox .h { right: -11px; bottom: -11px; }
  .vtext { position: absolute; display: flex; justify-content: center; pointer-events: none; padding: 0 4%; container-type: size; line-height: 1.25; }
  .vtext.top { align-items: flex-start; padding-top: 3%; }
  .vtext.middle { align-items: center; }
  .vtext.bottom { align-items: flex-end; padding-bottom: 3%; }
  .vtext span { font-weight: 700; font-size: calc(var(--ts) * 1cqh); color: var(--tc); white-space: pre-wrap; text-align: center; text-shadow: 0 0 6px rgba(0, 0, 0, 0.6); }
  .vtext.box span { background: rgba(0, 0, 0, 0.55); padding: 0 0.4em; border-radius: 0.25em; text-shadow: none; }
  .vpreview { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .marks { position: absolute; inset: 0; cursor: crosshair; touch-action: none; }
  .mark { position: absolute; border: 2px dashed #fff; border-radius: 4px; background: rgba(255, 45, 85, 0.22); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5); cursor: move; }
  .mark.on { border-style: solid; }
  .marks.quiet .mark { background: none; opacity: 0.35; }
  .mh { position: absolute; right: -9px; bottom: -9px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5); cursor: nwse-resize; }
  .mh::after { content: ''; position: absolute; inset: -10px; }
  .vcontrols { background: #121316; border-top: 1px solid #23262b; padding: 10px 16px calc(12px + var(--safe-b)); display: grid; gap: 10px; }
  .row1, .row2 { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .row2.end { justify-content: flex-end; margin-top: 6px; }
  .big { width: 46px; height: 46px; background: rgba(255, 255, 255, 0.1); border-radius: 50%; }
  .tlz { display: flex; align-items: center; gap: 6px; color: #8d939b; font-size: 12px; }
  .tlz input { width: 80px; accent-color: var(--acc); }
  .tlscroll { overflow-x: auto; overflow-y: hidden; border-radius: 10px; }
  .timeline { position: relative; height: 44px; border-radius: 10px; background: #1b1d21; cursor: pointer; touch-action: none; overflow: hidden; min-width: 100%; }
  .seg { position: absolute; top: 4px; bottom: 4px; background: linear-gradient(#2d6bf5, #1d4fc4); border-left: 1px solid #0b0c0e; }
  .seg.off { background: repeating-linear-gradient(45deg, #2a2d33 0 6px, #22252a 6px 12px); }
  .seg.cur { box-shadow: inset 0 0 0 2px #fff; }
  .cutmark { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #ffd60a; }
  .tick { position: absolute; bottom: 2px; font-size: 10px; color: rgba(255, 255, 255, 0.7); padding-left: 3px; border-left: 1px solid rgba(255, 255, 255, 0.4); pointer-events: none; line-height: 1; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5); pointer-events: none; }
  .muted { color: #8d939b; font-size: 13px; }
  .vtabs { display: flex; gap: 4px; overflow-x: auto; }
  .vtabs button { flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 99px; font-size: 13px; font-weight: 600; color: #aab0b8; white-space: nowrap; }
  .vtabs button.on { background: #1f2a3d; color: #fff; }
  .vpanel { display: grid; gap: 10px; min-height: 92px; align-content: start; }
  .three { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
  textarea.inp { width: 100%; resize: vertical; font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid; }
</style>
