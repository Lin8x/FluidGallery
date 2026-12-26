<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, ask, confirm, errToast, go, isOffline, prompt, refresh, secret, toast } from './store.svelte.js';
  import { bytes, coord, dur, fmtDay, fmtFull, fmtTime, timecode } from './fmt.js';
  const fmtDate = fmtDay;
  import * as act from './actions.js';
  import { details as fullItems, isFull } from './details.js';
  import { isDesktop, canReveal, revealFile } from './desktop.js';
  import { saveView, visibleArea } from './capture.js';
  import { MAX_ZOOM, zoomSteps } from './zoom.js';

  let v = $derived(app.viewer);
  let index = $state(app.viewer.index);
  let it = $derived(v.items[index]);
  let info = $state(localStorage.getItem('fg-info') === '1');
  let details = $state(null);
  let zoom = $state(1);
  let pan = $state({ x: 0, y: 0 });
  let usePreview = $state(false);
  let video = $state();
  let speed = $state(1);
  let vt = $state(0);

  const BROWSER_IMG = /^image\/(jpeg|png|gif|webp|avif|bmp|svg\+xml)$/;

  // Opened from the grid, photos come with only their id and time: get the rest for this one
  // and those around it, a few ahead of where it's going.
  const AROUND = 20;
  const asked = new Set();
  $effect(() => {
    const at = index;
    const items = v.items;
    const short = (i) => i >= 0 && i < items.length && !isFull(items[i]) && !asked.has(items[i].id);
    if (![-3, 0, 3].some((d) => short(at + d))) return;
    const near = [];
    for (let i = at - AROUND; i <= at + AROUND; i++) if (short(i)) near.push({ ...items[i] });
    for (const x of near) asked.add(x.id);
    fullItems(near, v.filter).then((list) => {
      const by = new Map(list.map((x) => [x.id, x]));
      // Some may have been deleted or added meanwhile, so look a little further around.
      for (let i = Math.max(0, at - 2 * AROUND); i <= at + 2 * AROUND && i < items.length; i++) {
        const full = !isFull(items[i]) && by.get(items[i].id);
        if (full) items[i] = { ...full, v: items[i].v };
      }
    }).catch((e) => {
      for (const x of near) asked.delete(x.id);
      errToast(e);
    });
  });
  // The grid's preview shows at once, until the photo itself has loaded over it.
  let sharp = $state(false);
  let sharpId = null;
  $effect.pre(() => {
    if (it?.id !== sharpId) { sharpId = it?.id; sharp = false; }
  });
  // Then have the next and previous ones ready.
  function loaded() {
    sharp = true;
    for (const x of [v.items[index + 1], v.items[index - 1]]) {
      if (x && isFull(x) && !x.missing && x.kind !== 'video' && BROWSER_IMG.test(x.mime)) new Image().src = api.fileUrl(x.id, { v: x.hash?.slice(0, 8) });
    }
  }

  $effect(() => {
    void it?.id;
    zoom = 1;
    pan = { x: 0, y: 0 };
    videoReady = false;
    usePreview = isFull(it) && (it.missing || !BROWSER_IMG.test(it.mime)) && it.kind !== 'video';
    details = null;
    faces = [];
    if (it && info) loadDetails();
  });

  let faces = $state([]);
  async function loadDetails() {
    const id = it.id;
    try {
      const d = await api.item(id);
      if (it?.id === id) details = d;
      const f = app.status?.aiOn && it.kind !== 'video' ? await api.itemFaces(id) : [];
      if (it?.id === id) faces = f.filter((x) => x.person);
    } catch (e) { errToast(e); }
  }
  async function notThem(f) {
    try {
      await api.unassignFace(f.id);
      faces = faces.filter((x) => x.id !== f.id);
      toast(`Removed from ${f.name || 'this person'}`);
      refresh();
    } catch (e) { errToast(e); }
  }
  function openPerson(f) {
    app.viewer = null;
    go(`people/${f.person}`);
  }

  const close = () => (v?.mode === 'guest' ? leaveGuest() : (app.viewer = null));
  const guest = $derived(v?.mode === 'guest');
  $effect(() => { if (guest) info = false; });
  // Guest view: only the chosen photos, no actions, and leaving needs the PIN when one is set.
  async function leaveGuest() {
    if (app.status?.lockSet) {
      const pin = await secret('Unlock to leave guest view', 'Unlock', 'Type your PIN.');
      if (pin == null) return;
      try { await api.unlock(pin); } catch (e) { return errToast(e); }
    } else if (!(await confirm('Leave guest view?', 'Set a PIN in Settings › Privacy so nobody else can leave it.', 'Leave'))) return;
    app.viewer = null;
  }
  const canEdit = $derived(
    isFull(it) && !it.missing && v.mode !== 'trash' &&
      ((it.kind === 'photo' && BROWSER_IMG.test(it.mime) && it.mime !== 'image/svg+xml') || (it.kind === 'video' && !!app.status?.ffmpeg)),
  );
  function edit() {
    if (!canEdit) return;
    video?.pause();
    const at = index;
    const src = it;
    app.editor = {
      item: it,
      onDone: async (id, copy) => {
        if (!id) return v.onEdited?.(src, null, false);
        try {
          const d = await api.item(id);
          if (copy) {
            video?.pause();
            // The library may already have reloaded with the new copy in it.
            const have = v.items.findIndex((x) => x.id === d.item.id);
            if (have >= 0) index = have;
            else {
              v.items.splice(at, 0, d.item);
              index = at;
            }
          } else v.items[at] = d.item;
          details = null;
          v.onEdited?.(src, d.item, copy);
        } catch (e) { errToast(e); }
      },
    };
  }
  // Opened by another app's "Edit with": straight into the editor.
  let autoEdited = false;
  $effect(() => {
    if (v.edit && !autoEdited && it) {
      autoEdited = true;
      edit();
    }
  });
  const step = (d) => {
    const n = index + d;
    if (n >= 0 && n < v.items.length) index = n;
  };
  function toggleInfo() {
    info = !info;
    localStorage.setItem('fg-info', info ? '1' : '0');
    if (info && !details) loadDetails();
  }

  function patchLocal(p) {
    Object.assign(it, p);
    v.items[index] = { ...it };
  }
  async function fav() {
    try {
      await api.patch([it.id], { fav: !it.fav });
      patchLocal({ fav: !it.fav });
      refresh();
    } catch (e) { errToast(e); }
  }
  function removeCurrent() {
    v.items.splice(index, 1);
    if (!v.items.length) return close();
    if (index >= v.items.length) index = v.items.length - 1;
  }
  async function del() {
    if (v.mode === 'trash') {
      if (await act.purge([it.id])) removeCurrent();
    } else {
      await act.trash([it.id]);
      removeCurrent();
    }
  }
  async function restore() { await act.restore([it.id]); removeCurrent(); }
  async function hideToggle() {
    const on = v.mode !== 'hidden';
    await act.hide([it.id], on);
    removeCurrent();
  }
  async function changeDate() {
    const cur = new Date(it.taken * 1000).toISOString().slice(0, 16).replace('T', ' ');
    const s = await prompt('Change date and time', cur, 'Save', 'YYYY-MM-DD HH:MM');
    if (!s) return;
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
    if (!m) return toast('Use the form 2024-06-21 18:04', { kind: 'err' });
    const t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 1000;
    try {
      await api.patch([it.id], { taken: t });
      patchLocal({ taken: t });
      toast('Date changed. Only the library changes; the file stays as it was.');
      refresh();
    } catch (e) { errToast(e); }
  }

  async function more() {
    const r = await ask({
      title: it.name,
      buttons: [
        { label: 'Cancel', value: null },
        { label: v.mode === 'hidden' ? 'Unhide' : 'Hide', value: 'hide' },
        { label: 'Add to album', value: 'album' },
        { label: 'Download', value: 'download', kind: 'pri' },
      ],
    });
    if (r === 'download' && !it.missing) act.download([it]);
    else if (r === 'album') act.addToAlbum([it.id]);
    else if (r === 'hide') hideToggle();
  }

  // ---------- zoom and pan ----------
  let stage = $state();
  let photo = $state();
  const shown = $derived(it?.kind === 'video' ? video : photo);
  let moving = $state(false); // under a finger or the mouse: follows at once, without easing

  // The larger text sizes zoom the whole page, so screen distances aren't the photo's own.
  const unit = () => stage.getBoundingClientRect().width / stage.offsetWidth || 1;
  /** A point on the screen, from the middle of the stage. */
  function fromMiddle(x, y) {
    const r = stage.getBoundingClientRect(), u = unit();
    return { x: (x - r.left - r.width / 2) / u, y: (y - r.top - r.height / 2) / u };
  }
  /** Keeps the photo's edges from coming further in than the screen's. */
  function kept(p, z) {
    if (z === 1 || !shown) return { x: 0, y: 0 };
    const mx = Math.max(0, (shown.offsetWidth * z - stage.clientWidth) / 2);
    const my = Math.max(0, (shown.offsetHeight * z - stage.clientHeight) / 2);
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  }
  /** Zooms so that what's at `at` (the middle, unless given) stays there. */
  function setZoom(z, at = { x: 0, y: 0 }) {
    z = Math.max(1, Math.min(MAX_ZOOM, z));
    const k = z / zoom;
    pan = kept({ x: at.x - (at.x - pan.x) * k, y: at.y - (at.y - pan.y) * k }, z);
    zoom = z;
  }
  function wheel(e) {
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), fromMiddle(e.clientX, e.clientY));
  }
  function doubleTap(x, y) {
    if (!shown) return;
    const steps = zoomSteps({
      natural: shown.naturalWidth || shown.videoWidth || 0,
      w: shown.offsetWidth, h: shown.offsetHeight, sw: stage.clientWidth, sh: stage.clientHeight,
      dpr: devicePixelRatio * unit(),
    });
    setZoom(steps.find((z) => z > zoom * 1.05) || 1, fromMiddle(x, y));
  }
  // Once is play or pause on a video, twice zooms.
  let lastTap = null;
  let single = 0;
  function tapped(x, y) {
    clearTimeout(single);
    const now = performance.now();
    if (lastTap && now - lastTap.t < 300 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
      lastTap = null;
      doubleTap(x, y);
      return;
    }
    lastTap = { x, y, t: now };
    if (it.kind === 'video') single = setTimeout(playPause, 300);
  }
  // Holding the left or right side of a video plays it faster until let go.
  const holdSpeed = $derived(Number(app.settings.hold_speed ?? 2));
  let holdTimer = 0;
  let held = $state(null);
  function hold(x) {
    const r = stage.getBoundingClientRect();
    const at = (x - r.left) / r.width;
    if (it.kind !== 'video' || !holdSpeed || (at > 1 / 3 && at < 2 / 3)) return;
    holdTimer = setTimeout(() => {
      if (!video) return;
      held = { paused: video.paused, rate: speed * holdSpeed };
      drag = touch = tap = null;
      video.playbackRate = held.rate;
      if (held.paused) video.play().catch(() => {});
    }, 350);
  }
  function letGo() {
    clearTimeout(holdTimer);
    if (!held) return;
    if (video) {
      video.playbackRate = speed;
      if (held.paused) video.pause();
    }
    held = null;
  }
  const itemId = $derived(it?.id);
  $effect(() => {
    void itemId;
    return () => {
      letGo();
      clearTimeout(single);
      lastTap = null;
    };
  });

  const fingers = new Map();
  let drag = null; // where the photo was picked up, from its own middle
  let pinch = null;
  let touch = null;
  let tap = null; // a finger that hasn't moved yet
  const mid = () => {
    const [a, b] = fingers.values();
    return { ...fromMiddle((a.x + b.x) / 2, (a.y + b.y) / 2), d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  function pickUp(x, y) {
    const p = fromMiddle(x, y);
    drag = { x: p.x - pan.x, y: p.y - pan.y };
  }
  function down(e) {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
    if (held) return;
    if (fingers.size === 2) {
      clearTimeout(holdTimer);
      const m = mid();
      pinch = { d: m.d, zoom, x: (m.x - pan.x) / zoom, y: (m.y - pan.y) / zoom };
      drag = touch = tap = null;
      moving = true;
    } else if (fingers.size === 1) {
      tap = { x: e.clientX, y: e.clientY, t: performance.now() };
      hold(e.clientX);
      if (zoom > 1) {
        pickUp(e.clientX, e.clientY);
        moving = true;
      } else touch = { x: e.clientX, y: e.clientY };
    }
  }
  function move(e) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (held) return;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) {
      tap = null;
      clearTimeout(holdTimer);
    }
    if (pinch && fingers.size >= 2) {
      const m = mid();
      const z = Math.max(1, Math.min(MAX_ZOOM, (pinch.zoom * m.d) / pinch.d));
      pan = kept({ x: m.x - pinch.x * z, y: m.y - pinch.y * z }, z);
      zoom = z;
    } else if (drag) {
      const p = fromMiddle(e.clientX, e.clientY);
      pan = kept({ x: p.x - drag.x, y: p.y - drag.y }, zoom);
    }
  }
  function up(e) {
    if (!fingers.delete(e.pointerId)) return;
    letGo();
    if (e.type === 'pointerup' && tap && performance.now() - tap.t < 300) tapped(e.clientX, e.clientY);
    tap = null;
    if (e.type === 'pointerup' && touch && Math.abs(e.clientX - touch.x) > 60 && Math.abs(e.clientY - touch.y) < 80) step(e.clientX < touch.x ? 1 : -1);
    drag = touch = null;
    if (fingers.size < 2) pinch = null;
    // One finger left after a pinch goes on moving the photo.
    if (fingers.size === 1 && zoom > 1) pickUp(...Object.values([...fingers.values()][0]));
    else if (!fingers.size) moving = false;
  }

  // ---------- save what's on screen as a new photo ----------
  let saving = $state(false);
  let flash = $state(0);
  const canSaveView = $derived(isFull(it) && !it.missing && v.mode !== 'trash' && !guest && it.kind !== 'gif');
  let videoReady = $state(false);
  async function save() {
    if (!canSaveView || saving) return;
    const isVideo = it.kind === 'video';
    const src = it;
    const from = isVideo ? video : photo;
    if (isVideo ? !(video?.readyState >= 2 && video.videoWidth) : !sharp || !photo) return;
    if (!isVideo && zoom <= 1) return toast('Zoom in first, then save what you see');
    let area;
    if (zoom <= 1) area = { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight };
    else {
      // Where it's going, not where the easing has got to.
      from.getAnimations?.().forEach((a) => a.finish());
      area = visibleArea(from.getBoundingClientRect(), stage.getBoundingClientRect(), from.naturalWidth || from.videoWidth, from.naturalHeight || from.videoHeight);
    }
    if (!area) return;
    saving = true;
    flash++;
    try {
      const details = app.settings.strip_on_share === false ? 1 : 2;
      const r = await saveView(src, from, area, { label: isVideo ? 'frame' : 'view', details });
      toast(`Saved as a new photo, ${r.w} × ${r.h}`, { action: 'View', onAction: () => openSaved(r.id, src), ms: 7000 });
      refresh();
    } catch (e) { errToast(e); }
    saving = false;
  }
  /** Shows a saved view in the viewer, next to what it came from. */
  async function openSaved(id, src) {
    if (!app.viewer) return;
    try {
      const d = await api.item(id);
      if (!app.viewer) return;
      // The library may already have reloaded with it.
      const have = v.items.findIndex((x) => x.id === id);
      if (have >= 0) return (index = have);
      const at = Math.max(0, v.items.findIndex((x) => x.id === src.id));
      v.items.splice(at, 0, d.item);
      index = at;
    } catch (e) { errToast(e); }
  }

  // ---------- video ----------
  const FPS = 30;
  function frame(d) {
    if (!video) return;
    video.pause();
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + d / FPS));
  }
  let paused = $state(true);
  let length = $state(0);
  let muted = $state(false);
  function playPause() {
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  function seek(t) {
    if (!video) return;
    video.currentTime = t;
    vt = t;
  }
  let volume = $state(1);
  function setVolume(x) {
    volume = x;
    muted = x === 0;
  }
  function toggleMute() {
    muted = !muted;
    if (!muted && volume === 0) volume = 1;
  }
  const canPip = document.pictureInPictureEnabled;
  async function pip() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video?.requestPictureInPicture();
    } catch (e) { errToast(e); }
  }
  // Full screen shows the video alone; the bars come back when the mouse or a finger moves.
  const canFill = document.fullscreenEnabled;
  let full = $state(false);
  let idle = $state(false);
  let idleTimer = 0;
  function awake() {
    idle = false;
    clearTimeout(idleTimer);
    if (full) idleTimer = setTimeout(() => (idle = true), 2500);
  }
  function leaveFull() {
    if (full && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function fullScreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(errToast);
  }
  function fullChanged() {
    full = !!document.fullscreenElement && it?.kind === 'video';
    awake();
  }
  const isVideoNow = $derived(it?.kind === 'video');
  $effect(() => {
    if (isVideoNow) return () => {
      leaveFull();
      clearTimeout(idleTimer);
    };
  });
  function setSpeed(s) {
    speed = s;
    if (video) video.playbackRate = s;
  }

  function key(e) {
    if (app.dialog || app.editor || e.target.closest('input:not([type=range]),textarea,select')) return;
    const k = e.key;
    // On the position or volume slider, the arrows move that.
    if (e.target.type === 'range' && /^(Arrow|Home|End|Page)/.test(k)) return;
    if (guest && !['Escape', 'ArrowRight', 'ArrowLeft'].includes(k)) return;
    if (k === 'Escape' && full) leaveFull();
    else if (k === 'Escape') close();
    else if (k === 'e' && !e.ctrlKey && !e.metaKey) edit();
    else if (k === 'ArrowRight' && !(it.kind === 'video' && e.target === video)) step(1);
    else if (k === 'ArrowLeft' && !(it.kind === 'video' && e.target === video)) step(-1);
    else if (k === 's' && !e.ctrlKey && !e.metaKey) save();
    else if (k === 'i') toggleInfo();
    else if (k === 'f' && v.mode !== 'trash') fav();
    else if (k === 'Delete') del();
    else if (it.kind === 'video' && (k === ',' || k === '.')) frame(k === '.' ? 1 : -1);
    else if (it.kind === 'video' && k === ' ' && e.target !== video) {
      e.preventDefault();
      playPause();
    } else return;
  }
  const albumNames = $derived(details?.albums?.length ? details.albums.length : 0);
</script>

<svelte:window onkeydown={key} />
<svelte:document onfullscreenchange={fullChanged} />

{#if it}
  <div class="viewer" class:withinfo={info} class:full class:idle={full && idle && !paused} onpointermove={awake} onpointerdown={awake} role="dialog" aria-modal="true" aria-label={it.name || fmtFull(it.taken)}>
    <div class="vbar">
      <button class="ib" onclick={close} aria-label="Back" title="Back (Esc)"><Icon name="left" /></button>
      <div class="vt">
        <b>{fmtDate(it.taken)}</b>
        <small>{fmtTime(it.taken)} {it.name ? `· ${it.name}` : ''}{#if it.missing} · saved preview{/if}</small>
      </div>
      <span class="grow"></span>
      {#if guest}
        <span class="guestbar"><Icon name="lock" size={16} />Guest view: only {v.items.length === 1 ? 'this photo' : `these ${v.items.length} photos`}. Unlock to leave.</span>
      {:else}
      {#if v.mode === 'trash'}
        <button class="btn sm" onclick={restore}><Icon name="undo" size={16} />Restore</button>
        <button class="btn sm dan" onclick={del}>Delete for good</button>
      {:else}
        {#if canEdit}<button class="ib" onclick={edit} title="Edit (E)"><Icon name="edit" /></button>{/if}
        <button class="ib fill" class:on={it.fav} onclick={fav} title="Favorite (F)" aria-pressed={it.fav}><Icon name="heart" /></button>
        <button class="ib" onclick={() => act.share([it])} title="Share" disabled={it.missing}><Icon name="share" /></button>
        <button class="ib hide-sm" onclick={() => act.download([it])} title="Download" disabled={it.missing}><Icon name="download" /></button>
        <button class="ib hide-sm" onclick={() => act.addToAlbum([it.id])} title="Add to album"><Icon name="album" /></button>
        {#if it.kind !== 'video'}
          <button class="ib hide-sm" onclick={() => setZoom(zoom / 1.5)} title="Zoom out" disabled={zoom <= 1}><Icon name="zoomout" /></button>
          <button class="ib hide-sm" onclick={() => setZoom(zoom * 1.5)} title="Zoom in" disabled={zoom >= 8}><Icon name="zoomin" /></button>
        {/if}
        <button class="ib hide-sm" onclick={hideToggle} title={v.mode === 'hidden' ? 'Unhide' : 'Hide'}><Icon name={v.mode === 'hidden' ? 'eye' : 'eyeoff'} /></button>
        <button class="ib" onclick={del} title="Delete"><Icon name="trash" /></button>
        <button class="ib show-sm" onclick={more} title="More" aria-label="More"><Icon name="menu" /></button>
      {/if}
      <button class="ib" class:on={info} onclick={toggleInfo} title="Details (I)" aria-pressed={info}><Icon name="info" /></button>
      {/if}
    </div>

    <div class="vstage" class:moving role="presentation" bind:this={stage} onwheel={wheel} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} oncontextmenu={(e) => it.kind === 'video' && e.pointerType !== 'mouse' && e.preventDefault()}>
      {#if it.kind === 'video' && !it.missing}
        {#key it.id}
          <!-- Not while paused: stepping or dragging to the last frame would jump back to the first. -->
          <!-- svelte-ignore a11y_media_has_caption -->
          <video
            bind:this={video}
            src={api.fileUrl(it.id)}
            autoplay
            loop={app.settings.loop_videos !== false && !paused}
            playsinline
            bind:muted
            bind:volume
            poster={api.thumbUrl(it.id, 320, it.v || it.hash)}
            style="transform:translate({pan.x}px,{pan.y}px) scale({zoom})"
            class:zoomed={zoom > 1}
            onplay={() => (paused = false)}
            onpause={() => (paused = true)}
            ontimeupdate={() => (vt = video.currentTime)}
            onseeked={() => (vt = video.currentTime)}
            onloadedmetadata={() => { video.playbackRate = speed; length = Number.isFinite(video.duration) ? video.duration : it.duration || 0; }}
            onloadeddata={() => (videoReady = !!video.videoWidth)}
          ></video>
        {/key}
      {:else}
        {#if !sharp}<img class="soft" src={api.thumbUrl(it.id, 320, it.v || it.hash)} alt="" draggable="false" />{/if}
        {#if isFull(it)}{#key it.id + (usePreview ? 'p' : 'o') + it.hash}
          <img
            bind:this={photo}
            src={usePreview ? api.thumbUrl(it.id, 1440, it.hash) : api.fileUrl(it.id, { v: it.hash?.slice(0, 8) })}
            alt={it.name}
            style="transform:translate({pan.x}px,{pan.y}px) scale({zoom})"
            class:zoomed={zoom > 1}
            draggable="false"
            onload={loaded}
            onerror={() => !usePreview && (usePreview = true)}
          />
        {/key}{/if}
      {/if}
      {#if usePreview && it.missing}
        <div class="prevpill"><Icon name="cloud" size={16} /> Saved preview. The original isn’t on this device.</div>
      {/if}
      {#if canSaveView && it.kind !== 'video' && zoom > 1 && sharp}
        <button class="saveview" onclick={save} disabled={saving} title="Save what you see as a new photo (S)"><Icon name="crop" size={18} />{saving ? 'Saving…' : 'Save this view'}</button>
      {/if}
      {#if held}<div class="heldpill" role="status">{held.rate}× <Icon name="ff" size={16} /></div>{/if}
      {#key flash}{#if flash}<div class="vflash"></div>{/if}{/key}
      {#if index > 0}<button class="nav-l" onclick={() => step(-1)} aria-label="Previous"><Icon name="left" size={28} /></button>{/if}
      {#if index < v.items.length - 1}<button class="nav-r" onclick={() => step(1)} aria-label="Next"><Icon name="right" size={28} /></button>{/if}
    </div>

    {#if it.kind === 'video' && !it.missing}
      <div class="vctl seekbar">
        <button class="btn sm" onclick={playPause} title={paused ? 'Play (Space)' : 'Pause (Space)'} aria-label={paused ? 'Play' : 'Pause'}><Icon name={paused ? 'play' : 'pause'} size={16} /></button>
        <input type="range" class="grow" min="0" max={length || 1} step="any" value={vt} aria-label="Position" aria-valuetext="{dur(vt)} of {dur(length)}" oninput={(e) => seek(+e.target.value)} />
        <small class="muted">{dur(length)}</small>
        {#if canSaveView}<button class="btn sm" onclick={save} disabled={saving || !videoReady} title="Save this frame as a photo (S)" aria-label="Save this frame as a photo"><Icon name="camera" size={16} /><span class="hide-sm">{saving ? 'Saving…' : 'Save frame'}</span></button>{/if}
        <button class="btn sm" onclick={toggleMute} title={muted ? 'Sound on' : 'Mute'} aria-label={muted ? 'Sound on' : 'Mute'} aria-pressed={muted}><Icon name={muted ? 'mute' : 'vol'} size={16} /></button>
        <input type="range" class="volume hide-sm" min="0" max="1" step="0.05" value={muted ? 0 : volume} aria-label="Volume" title="Volume" oninput={(e) => setVolume(+e.target.value)} />
        {#if canPip}<button class="btn sm" onclick={pip} title="Picture in picture" aria-label="Picture in picture"><Icon name="pip" size={16} /></button>{/if}
        {#if canFill}<button class="btn sm" onclick={fullScreen} title={full ? 'Leave full screen' : 'Full screen'} aria-label={full ? 'Leave full screen' : 'Full screen'}><Icon name="full" size={16} /></button>{/if}
      </div>
      <div class="vctl">
        <button class="btn sm" onclick={() => frame(-1)} title="Previous frame (,)"><Icon name="skipb" size={16} /></button>
        <span class="tc">{timecode(vt, FPS)}</span>
        <button class="btn sm" onclick={() => frame(1)} title="Next frame (.)"><Icon name="skipf" size={16} /></button>
        <span class="grow"></span>
        <div class="seg sm">
          {#each [0.25, 0.5, 1, 1.5, 2] as s}<button class:on={speed === s} onclick={() => setSpeed(s)}>{s}×</button>{/each}
        </div>
      </div>
    {/if}

    {#if info}
      <aside class="vinfo" aria-label="Details">
        <div class="ih"><div><b>{it.name || ''}</b><small>{[bytes(it.size), it.width && `${it.width} × ${it.height}`, it.width * it.height > 1e6 && `${((it.width * it.height) / 1e6).toFixed(1)} MP`, it.duration && dur(it.duration)].filter(Boolean).join(' · ')}</small></div></div>
        <div class="icard"><Icon name="calendar" /><div><b>{fmtFull(it.taken)}</b><button class="link" onclick={changeDate}>Change date and time</button></div></div>
        {#if it.make || it.model || it.lens}
          <div class="icard"><Icon name="camera" /><div><b>{[it.make, it.model].filter(Boolean).join(' ') || 'Camera'}</b>{#if it.lens}<small>{it.lens}</small>{/if}
            {#if it.fnumber || it.exposure || it.iso || it.focal}
              <div class="exif">{#if it.fnumber}<span>ƒ/{+it.fnumber.toFixed(1)}</span>{/if}{#if it.exposure}<span>{it.exposure}</span>{/if}{#if it.iso}<span>ISO {it.iso}</span>{/if}{#if it.focal}<span>{+it.focal.toFixed(1)} mm</span>{/if}</div>
            {/if}</div></div>
        {/if}
        {#if it.lat != null}
          <div class="icard"><Icon name="pin" /><div><b>{coord(it.lat, it.lon)}</b>{#if !isOffline()}<a class="link" href="https://www.openstreetmap.org/?mlat={it.lat}&mlon={it.lon}#map=15/{it.lat}/{it.lon}" target={isDesktop ? undefined : '_blank'} rel="noreferrer noopener">Open in a map</a> <small class="muted" style="display:inline">(leaves the app)</small>{/if}</div></div>
        {/if}
        {#if faces.length}
          <div class="icard"><Icon name="people" /><div><b>People</b>
            <div class="pchips">
              {#each faces as f (f.id)}
                <span class="pchip"><button class="pchip-in" onclick={() => openPerson(f)}><img src={api.faceUrl(f.id, 64)} alt="" />{f.name || 'Unnamed'}</button><button class="x" title="Not {f.name || 'this person'}" aria-label="Not {f.name || 'this person'}" onclick={() => notThem(f)}><Icon name="x" size={12} /></button></span>
              {/each}
            </div></div></div>
        {/if}
        {#if albumNames}<div class="icard"><Icon name="album" /><div><b>In {albumNames} {albumNames === 1 ? 'album' : 'albums'}</b></div></div>{/if}
        <div class="icard"><Icon name="folder" /><div><b class="path">{it.path}</b>{#if canReveal && !it.missing}<button class="link" onclick={() => revealFile(it.path)}>Show in folder</button>{/if}</div></div>
        {#if details?.tags?.length}
          <details class="allm">
            <summary>All metadata ({details.tags.length})</summary>
            <dl>
              {#each details.tags as t}<dt>{t.name}</dt><dd>{t.value}</dd>{/each}
            </dl>
          </details>
        {/if}
      </aside>
    {/if}
  </div>
{/if}
