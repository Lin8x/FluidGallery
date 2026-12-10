<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, confirm, errToast, refresh, toast } from './store.svelte.js';
  import { timecode } from './fmt.js';

  const it = app.editor.item;
  const FPS = 30;
  let video = $state();
  let dur = $state(it.duration || 0);
  let t = $state(0);
  let playing = $state(false);
  let cuts = $state([]); // split points, seconds, sorted
  let removed = $state([]); // segment indexes that are cut out
  let exact = $state(false);
  let busy = $state(false);
  let bar = $state();

  const bounds = $derived([0, ...cuts, dur]);
  const segs = $derived(bounds.slice(0, -1).map((s, i) => ({ i, start: s, end: bounds[i + 1], keep: !removed.includes(i) })));
  const kept = $derived(segs.filter((s) => s.keep));
  const keptLen = $derived(kept.reduce((a, s) => a + s.end - s.start, 0));
  const cur = $derived(segs.find((s) => t >= s.start && t < s.end) || segs[segs.length - 1]);
  const dirty = $derived(cuts.length > 0 || removed.length > 0);

  function loaded() {
    dur = video.duration || dur;
  }
  function tick() {
    t = video.currentTime;
    // Preview the result: jump over parts that are cut out.
    if (playing && cur && !cur.keep) {
      const next = segs.find((s) => s.keep && s.start >= cur.end - 0.001);
      if (next) video.currentTime = next.start;
      else video.pause();
    }
  }
  function toggle() {
    video.paused ? video.play() : video.pause();
  }
  function frame(d) {
    video.pause();
    video.currentTime = Math.max(0, Math.min(dur, video.currentTime + d / FPS));
  }
  function seekTo(e) {
    const r = bar.getBoundingClientRect();
    const go = (ev) => (video.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * dur);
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
  }

  async function save(splitParts) {
    if (!kept.length) return;
    if (!dirty) return toast('Split the video or cut a part out first');
    busy = true;
    video?.pause();
    try {
      const r = await api.cutVideo(it.id, { parts: kept.map((s) => ({ start: s.start, end: s.end })), split: splitParts, exact });
      toast(r.ids.length > 1 ? `Saved ${r.ids.length} videos. The original is unchanged.` : 'Saved as a new video. The original is unchanged.');
      refresh();
      const cb = app.editor?.onDone;
      app.editor = null;
      cb?.(r.ids[0], true);
    } catch (e) { errToast(e); }
    busy = false;
  }
  async function cancel() {
    if (dirty && !(await confirm('Leave without saving?', 'Your cuts will be lost.', 'Leave', true))) return;
    app.editor = null;
  }
  function key(e) {
    if (app.dialog || e.target.closest('input,textarea,select')) return;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); toggle(); }
    else if (k === ',' || k === '.') frame(k === '.' ? 1 : -1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); video.currentTime = Math.max(0, Math.min(dur, t + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 1))); }
    else if (k === 's') split();
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (cur) toggleSeg(cur.i); }
    else if (k === '[') trimStart();
    else if (k === ']') trimEnd();
    else if (k === 'Escape') cancel();
  }
  const pct = (x) => (dur ? (x / dur) * 100 : 0);
</script>

<svelte:window onkeydown={key} />

<div class="editor" role="dialog" aria-modal="true" aria-label="Cut {it.name}">
  <div class="vbar">
    <button class="ib" onclick={cancel} aria-label="Close without saving"><Icon name="x" /></button>
    <div class="vt"><b>Cut video</b><small>Saved as new videos; the original is kept</small></div>
    <span class="grow"></span>
    <button class="btn sm hide-sm" onclick={reset} disabled={!dirty || busy}>Reset</button>
    <button class="btn sm" onclick={() => save(true)} disabled={busy || kept.length < 2} title="Each kept part becomes its own video">Save parts separately</button>
    <button class="btn sm pri" onclick={() => save(false)} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save new video'}</button>
  </div>
  <div class="vedit">
    <div class="vstage2">
      <!-- svelte-ignore a11y_media_has_caption -->
      <video bind:this={video} src={api.fileUrl(it.id)} playsinline preload="auto" onloadedmetadata={loaded} ontimeupdate={tick} onseeked={() => (t = video.currentTime)} onplay={() => (playing = true)} onpause={() => (playing = false)} onclick={toggle}></video>
    </div>
    <div class="vcontrols">
      <div class="row1">
        <button class="ib" onclick={() => frame(-1)} title="Previous frame (,)" aria-label="Previous frame"><Icon name="skipb" /></button>
        <button class="ib big" onclick={toggle} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button class="ib" onclick={() => frame(1)} title="Next frame (.)" aria-label="Next frame"><Icon name="skipf" /></button>
        <span class="tc">{timecode(t, FPS)}</span>
        <span class="muted">/ {timecode(dur, FPS)}</span>
        <span class="grow"></span>
        <span class="muted hide-sm">Result: {timecode(keptLen, FPS)}</span>
      </div>
      <div class="timeline" bind:this={bar} role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax={dur} aria-valuenow={t} onpointerdown={seekTo}>
        {#each segs as s (s.i + ':' + s.start)}
          <div class="seg" class:off={!s.keep} class:cur={cur === s} style="left:{pct(s.start)}%;width:{pct(s.end - s.start)}%"></div>
        {/each}
        {#each cuts as c}<div class="cutmark" style="left:{pct(c)}%"></div>{/each}
        <div class="head" style="left:{pct(t)}%"></div>
      </div>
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
      <p class="hint">{exact ? 'Exact cuts land on the frame you chose. Saving re-encodes the video, which takes longer.' : 'Fast cuts keep the original quality, but each part starts at the nearest keyframe, up to a couple of seconds early.'} Play to preview: parts you cut out are skipped.</p>
    </div>
  </div>
</div>

<style>
  .vedit { display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 0; }
  .vstage2 { display: grid; place-items: center; min-height: 0; background: #000; }
  .vstage2 video { max-width: 100%; max-height: 100%; }
  .vcontrols { background: #121316; border-top: 1px solid #23262b; padding: 10px 16px calc(12px + var(--safe-b)); display: grid; gap: 10px; }
  .row1, .row2 { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .big { width: 46px; height: 46px; background: rgba(255, 255, 255, 0.1); border-radius: 50%; }
  .timeline { position: relative; height: 44px; border-radius: 10px; background: #1b1d21; cursor: pointer; touch-action: none; overflow: hidden; }
  .seg { position: absolute; top: 4px; bottom: 4px; background: linear-gradient(#2d6bf5, #1d4fc4); border-left: 1px solid #0b0c0e; }
  .seg.off { background: repeating-linear-gradient(45deg, #2a2d33 0 6px, #22252a 6px 12px); }
  .seg.cur { box-shadow: inset 0 0 0 2px #fff; }
  .cutmark { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #ffd60a; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5); pointer-events: none; }
  .muted { color: #8d939b; font-size: 13px; }
</style>
