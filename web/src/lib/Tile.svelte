
<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { details } from './details.js';
  import { dur, fmtDay } from './fmt.js';
  import { clientThumb } from './clientthumb.js';
  import { androidPreview } from './desktop.js';
  let { item, filter = {}, coarse = false, selected = false, selecting = false, onopen, onselect } = $props();
  let failed = $state(false);
  let retry = $state(0);
  const src = $derived(api.thumbUrl(item.id, 320, item.v || item.hash) + (retry ? `&r=${retry}` : ''));

  async function onerror() {
    if (retry || item.missing) return (failed = true);
    let full;
    try { [full] = await details([item], filter); } catch { /* shown without a preview */ }
    if (!full) return (failed = true);
    // The server can't make this preview (a video without FFmpeg, or a format only the
    // browser decodes): make it here and send it back.
    // On Android the app makes it with Android's own decoders (fast, and it reads every video
    // the phone plays); elsewhere the browser does.
    const made = androidPreview(full) ?? clientThumb(full);
    if (await made) retry = Date.now();
    else failed = true;
  }
  // Scrolled away before it loaded: stop asking for it, so the photos now on screen come first.
  const cancel = (img) => ({ destroy: () => { if (!img.complete) img.src = ''; } });
  const WHAT = { video: 'Video', gif: 'GIF', live: 'Live photo' };
  function click(e) {
    if (selecting || e.shiftKey || e.ctrlKey || e.metaKey) onselect?.(item, e);
    else onopen?.(item);
  }
</script>

<div
  class="tile"
  class:sel={selected}
  class:selecting
  role="button"
  tabindex="0"
  aria-label={item.name || `${WHAT[item.kind] || 'Photo'}, ${fmtDay(item.taken)}`}
  aria-pressed={selecting ? selected : undefined}
  onclick={click}
  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), click(e))}
>
  {#if !failed}
    <img {src} alt="" decoding="async" {onerror} draggable="false" use:cancel />
  {:else}
    <div class="noprev"><Icon name={item.kind === 'video' ? 'film' : 'photos'} size={26} /></div>
  {/if}
  {#if !coarse}
  {#if item.kind === 'video'}<span class="badge">{#if item.duration}{dur(item.duration)}{:else}<Icon name="play" size={12} />{/if}</span>{/if}
  {#if item.kind === 'gif'}<span class="badge">GIF</span>{/if}
  {#if item.fav}<span class="fav"><Icon name="heart" size={14} /></span>{/if}
  {#if item.missing}<span class="miss" title="Only a saved preview is on this device"><Icon name="cloud" size={14} /></span>{/if}
  {/if}
  {#if !coarse || selected}<button
    class="chk"
    aria-label={selected ? 'Deselect' : 'Select'}
    tabindex="-1"
    onclick={(e) => { e.stopPropagation(); onselect?.(item, e); }}
  ><Icon name="check" size={14} /></button>{/if}
</div>
