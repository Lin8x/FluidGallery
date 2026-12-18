
<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { dur } from './fmt.js';
  import { clientThumb } from './clientthumb.js';
  import { androidPreview } from './desktop.js';
  let { item, selected = false, selecting = false, onopen, onselect, size = 320 } = $props();
  let failed = $state(false);
  let retry = $state(0);
  const src = $derived(api.thumbUrl(item.id, size, item.hash) + (retry ? `&r=${retry}` : ''));

  async function onerror() {
    if (retry || item.missing) return (failed = true);
    // The server can't make this preview (a video without FFmpeg, or a format only the
    // browser decodes): make it here and send it back.
    // On Android the app makes it with Android's own decoders (fast, and it reads every video
    // the phone plays); elsewhere the browser does.
    const made = androidPreview(item) ?? clientThumb(item);
    if (await made) retry = Date.now();
    else failed = true;
  }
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
  aria-label={item.name}
  aria-pressed={selecting ? selected : undefined}
  onclick={click}
  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), click(e))}
>
  {#if !failed}
    <img {src} alt="" loading="lazy" decoding="async" {onerror} draggable="false" />
  {:else}
    <div class="noprev"><Icon name={item.kind === 'video' ? 'film' : 'photos'} size={26} /></div>
  {/if}
  {#if item.kind === 'video'}<span class="badge">{#if item.duration}{dur(item.duration)}{:else}<Icon name="play" size={12} />{/if}</span>{/if}
  {#if item.kind === 'gif'}<span class="badge">GIF</span>{/if}
  {#if item.fav}<span class="fav"><Icon name="heart" size={14} /></span>{/if}
  {#if item.missing}<span class="miss" title="Only a saved preview is on this device"><Icon name="cloud" size={14} /></span>{/if}
  <button
    class="chk"
    aria-label={selected ? 'Deselect' : 'Select'}
    tabindex="-1"
    onclick={(e) => { e.stopPropagation(); onselect?.(item, e); }}
  ><Icon name="check" size={14} /></button>
</div>
