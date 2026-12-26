<script>
  // The photo editor's Save dialog: where, format, quality, size, details and a watermark.
  import Icon from '../Icon.svelte';
  import { untrack } from 'svelte';
  import { app } from '../store.svelte.js';

  let { item, natural, copy: startCopy = false, onsave, oncancel } = $props();

  const FMT = [
    ['image/jpeg', 'JPEG', 'Most compatible'],
    ['image/webp', 'WebP', 'Small, keeps see-through areas'],
    ['image/png', 'PNG', 'Exact, keeps see-through areas'],
    ['image/tiff', 'TIFF', 'Exact, for print'],
    ['image/avif', 'AVIF', 'Smallest, newer apps'],
  ];
  const sameKinds = ['image/jpeg', 'image/png', 'image/webp'];
  // The dialog is made fresh each time it opens, so the starting values are read once.
  const init = untrack(() => ({ item, natural, startCopy }));
  const stem = init.item.name.replace(/\.[^.]+$/, '');
  // Saving over this app's own copy of another app's photo would leave the edit where no other
  // app can see it: save a new photo instead.
  const handed = app.copyOnly.has(init.item.id);
  let copy = $state(init.startCopy || handed || app.status?.readOnly || !sameKinds.includes(init.item.mime));
  let type = $state(sameKinds.includes(init.item.mime) ? init.item.mime : 'image/jpeg');
  let quality = $state(92);
  let sizeKey = $state('orig');
  let cw = $state(init.natural.w), ch = $state(init.natural.h);
  let meta = $state(app.settings.strip_on_share === false ? 'keep' : 'loc');
  let mark = $state(false);
  let markText = $state('');
  let markPos = $state('right');
  let name = $state(`${stem}_edit`);

  const canReplace = $derived(!app.status?.readOnly && !handed && type === item.mime);
  $effect(() => { if (!canReplace) copy = true; });
  const lossy = $derived(type === 'image/jpeg' || type === 'image/webp' || type === 'image/avif');
  const avifOk = !!app.status?.ffmpeg;

  const size = $derived.by(() => {
    const long = Math.max(natural.w, natural.h);
    if (sizeKey === 'custom') return { w: Math.max(1, Math.round(cw)), h: Math.max(1, Math.round(ch)) };
    if (sizeKey === 'orig') return null;
    const k = Math.min(1, Number(sizeKey) / long);
    return { w: Math.round(natural.w * k), h: Math.round(natural.h * k) };
  });
  const est = $derived.by(() => {
    const s = size || natural;
    const bpp = { 'image/jpeg': 0.35, 'image/webp': 0.24, 'image/avif': 0.15, 'image/png': 1.6, 'image/tiff': 3 }[type] * (lossy ? 0.4 + quality / 100 : 1);
    const b = s.w * s.h * bpp;
    return b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
  });
  function setCw(v) { cw = +v; ch = Math.round((cw * natural.h) / natural.w); }
  function setCh(v) { ch = +v; cw = Math.round((ch * natural.w) / natural.h); }

  function go() {
    onsave({
      copy, type, quality, size,
      details: meta === 'keep' ? 1 : meta === 'loc' ? 2 : 0,
      watermark: mark && markText.trim() ? { text: markText.trim(), pos: markPos } : null,
      name: copy ? name.trim() : undefined,
    });
  }
</script>

<div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && oncancel()}>
  <div class="modal wide savedlg" role="dialog" aria-modal="true" aria-labelledby="svT">
    <h3 id="svT">Save edits</h3>
    <div class="savemode">
      <button class:on={!copy} disabled={!canReplace} onclick={() => (copy = false)}><Icon name="edit" /><b>Save to the original</b><small>{canReplace ? 'The untouched original is kept, so you can revert any time' : app.status?.readOnly ? 'This library is read-only' : handed ? 'The other app didn’t allow changing its file' : 'Only in the same format as the file'}</small></button>
      <button class:on={copy} onclick={() => (copy = true)}><Icon name="copy" /><b>Save as a copy</b><small>{handed ? 'A new photo in Pictures › FluidGallery' : 'A new photo next to the original'}</small></button>
    </div>
    <div class="fld"><span>Format</span>
      <div class="fmts">
        {#each FMT as [m, l, d]}
          <button class:on={type === m} disabled={m === 'image/avif' && !avifOk} onclick={() => (type = m)}><b>{l}</b><small>{m === 'image/avif' && !avifOk ? 'Needs FFmpeg' : d}</small></button>
        {/each}
      </div>
    </div>
    {#if lossy}<label class="sl"><span>Quality</span><output>{quality}</output><input type="range" min="50" max="100" bind:value={quality} /></label>{/if}
    <label class="fld"><span>Size</span>
      <select class="inp" bind:value={sizeKey}>
        <option value="orig">Full size · {natural.w} × {natural.h}</option>
        {#each [2560, 1600, 1080] as px}{#if px < Math.max(natural.w, natural.h)}<option value={String(px)}>{px === 2560 ? 'Large' : px === 1600 ? 'Medium' : 'Small'} · {px} px</option>{/if}{/each}
        <option value="custom">Custom</option>
      </select></label>
    {#if sizeKey === 'custom'}
      <div class="two"><label class="fld">Width<input class="inp" type="number" min="1" max="20000" value={cw} onchange={(e) => setCw(e.target.value)} /></label>
        <label class="fld">Height<input class="inp" type="number" min="1" max="20000" value={ch} onchange={(e) => setCh(e.target.value)} /></label></div>
    {/if}
    <div class="fld"><span>Camera, date and location details</span>
      <div class="seg">
        {#each [['keep', 'Keep all'], ['loc', 'Remove location'], ['none', 'Remove all']] as [k, l]}<button class:on={meta === k} onclick={() => (meta = k)}>{l}</button>{/each}
      </div>
      {#if type !== 'image/jpeg' && meta !== 'none'}<small class="muted">Only JPEG keeps them; other formats are saved without.</small>{/if}
    </div>
    <details class="more">
      <summary>More options</summary>
      {#if copy}<label class="fld">File name<input class="inp" bind:value={name} maxlength="120" /></label>{/if}
      <label class="ck"><input type="checkbox" bind:checked={mark} /> Add a watermark</label>
      {#if mark}
        <div class="two"><input class="inp" bind:value={markText} placeholder="© Your name" maxlength="80" aria-label="Watermark text" />
          <div class="seg"><button class:on={markPos === 'left'} onclick={() => (markPos = 'left')}>Bottom left</button><button class:on={markPos === 'right'} onclick={() => (markPos = 'right')}>Bottom right</button></div></div>
      {/if}
    </details>
    <p class="muted">About {est}.</p>
    <div class="row-end"><button class="btn" onclick={oncancel}>Cancel</button><button class="btn pri" onclick={go}>{copy ? 'Save copy' : 'Save'}</button></div>
  </div>
</div>
