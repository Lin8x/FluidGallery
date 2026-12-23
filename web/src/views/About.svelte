<script>
  // About and updates: its own page, as in the approved mockup.
  import Icon from '../lib/Icon.svelte';
  import Updates from '../lib/Updates.svelte';
  import { app, iconSrc, toast } from '../lib/store.svelte.js';
  import { bytes, plural } from '../lib/fmt.js';
  import { isDesktop, isAndroid } from '../lib/desktop.js';

  const st = $derived(app.status || {});
  const platform = isAndroid ? 'Android' : isDesktop ? (navigator.userAgent.includes('Windows') ? 'Windows' : 'Linux') : 'Web';

  async function diagnostics() {
    const text = `FluidGallery ${st.version} · ${platform} · ${navigator.userAgent}\nFFmpeg: ${st.ffmpeg ? 'yes' : 'no'} · AI: ${st.aiOn ? 'on' : 'off'} · read-only: ${st.readOnly ? 'yes' : 'no'}`;
    try { await navigator.clipboard.writeText(text); toast('Diagnostics copied. No photos, names, places or keys.'); } catch { toast('Couldn’t copy'); }
  }
</script>

<div class="settings narrow">
  <div class="about-h">
    <img src={iconSrc()} alt="" width="84" height="84" />
    <h2>FluidGallery</h2>
    <p class="muted">Version {st.version} · {platform}{#if st.stats}{' · '}{plural(st.stats.items, 'item')} · {bytes(st.stats.bytes)}{/if}</p>
  </div>

  <Updates />

  <section>
    <h3>Help</h3>
    <div class="rows">
      <button class="row nav-row" onclick={diagnostics}><span class="two grow"><b>Copy diagnostics</b><small class="muted">Version, platform and features. No photos, names, places or keys.</small></span><Icon name="copy" /></button>
      <a class="row nav-row" href="https://github.com/Lin8x/FluidGallery" target="_blank" rel="noopener"><span class="two grow"><b>Source code</b><small class="muted">github.com/Lin8x/FluidGallery · Apache-2.0</small></span><span class="chev"><Icon name="right" size={18} /></span></a>
      <a class="row nav-row" href="https://github.com/Lin8x/FluidGallery/issues" target="_blank" rel="noopener"><span class="two grow"><b>Report a problem</b><small class="muted">Opens GitHub issues</small></span><span class="chev"><Icon name="right" size={18} /></span></a>
    </div>
  </section>
</div>
