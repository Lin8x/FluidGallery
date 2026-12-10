<script>
  import Icon from '../lib/Icon.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, prompt, refresh, secret, toast } from '../lib/store.svelte.js';
  import { bytes, plural } from '../lib/fmt.js';
  import { isDesktop, pickFolder } from '../lib/desktop.js';

  let dests = $state([]);
  let job = $state(null);
  let adding = $state(false);
  let open = $state(null);
  let snaps = $state({});
  let form = $state({ path: '', name: '', pass: '', pass2: '', everyHours: 24, keep: 30, remember: true });
  let busy = $state(false);
  let timer;

  const when = (t) => (t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never');
  const ago = (t) => {
    const s = Date.now() / 1000 - t;
    return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;
  };
  const SCHED = [[0, 'Only when I ask'], [6, 'Every 6 hours'], [24, 'Every day'], [168, 'Every week']];
  const KEEP = [[7, 'Last 7'], [30, 'Last 30'], [100, 'Last 100'], [0, 'All of them']];
  const KIND = { backup: 'Backing up', verify: 'Checking', restore: 'Restoring' };

  async function load() {
    try {
      const r = await api.backups();
      dests = r.dests;
      const was = job?.running;
      job = r.job;
      clearTimeout(timer);
      if (job?.running) timer = setTimeout(load, 700);
      else if (was && job) finished(job);
    } catch (e) { errToast(e); }
  }
  $effect(() => {
    void app.rev;
    load();
    return () => clearTimeout(timer);
  });

  function finished(j) {
    if (j.error) return toast(`${KIND[j.kind]} failed: ${j.error}`);
    const r = j.result || {};
    if (j.kind === 'backup') toast(`Backed up ${plural(r.items, 'item')}${j.progress.new_bytes ? ` (${bytes(j.progress.new_bytes)} new)` : ', nothing new to copy'}`);
    if (j.kind === 'verify') toast(r.damaged?.length || r.missing?.length ? `${plural(r.damaged.length + r.missing.length, 'piece')} damaged or missing. Run a new backup to replace them.` : `All ${plural(r.chunks, 'piece')} checked and fine`);
    if (j.kind === 'restore') { toast(`Restored ${plural(r.restored, 'item')}`); refresh(); }
    if (open) showSnaps(open, true);
  }

  async function choose() {
    let p = isDesktop ? await pickFolder('Choose where to keep the backup') : undefined;
    if (p === undefined) p = await prompt('Backup folder', form.path, 'Use', 'Full path, like /mnt/usb/photos-backup');
    if (p) form.path = p;
  }
  async function add(e) {
    e.preventDefault();
    if (form.pass.length < 8) return toast('Use a passphrase of at least 8 characters');
    if (form.pass !== form.pass2) return toast('The passphrases don’t match');
    busy = true;
    try {
      const r = await api.addBackup({ path: form.path, name: form.name, passphrase: form.pass, everyHours: Number(form.everyHours), keep: Number(form.keep), remember: form.remember });
      toast(r.existing ? 'Connected to the backup already in that folder' : 'Backup folder ready');
      form = { path: '', name: '', pass: '', pass2: '', everyHours: 24, keep: 30, remember: true };
      adding = false;
      await load();
      if (!r.existing) run(r.dest);
    } catch (err) { errToast(err); }
    busy = false;
  }
  async function pass(d, what) {
    if (d.keySaved) return undefined;
    const p = await secret(`Passphrase for ${d.name}`, what);
    if (p === null) throw null;
    return p;
  }
  async function run(d) {
    try { await api.runBackup(d.id, await pass(d, 'Back up')); load(); } catch (e) { if (e) errToast(e); }
  }
  async function verify(d) {
    try { await api.verifyBackup(d.id, await pass(d, 'Check')); load(); } catch (e) { if (e) errToast(e); }
  }
  async function edit(d, p) {
    try { await api.editBackup(d.id, p); load(); } catch (e) { errToast(e); }
  }
  async function remember(d, on) {
    if (!on) {
      if (!(await confirm('Stop keeping the key?', 'Scheduled backups stop. You’ll type the passphrase each time you back up.', 'Stop keeping it'))) return load();
      return edit(d, { remember: false });
    }
    const p = await secret(`Passphrase for ${d.name}`, 'Keep key');
    if (p === null) return load();
    edit(d, { remember: true, passphrase: p });
  }
  async function remove(d) {
    if (!(await confirm(`Stop backing up to ${d.name}?`, `${d.path}\n\nThe backup folder and its contents stay where they are. You can connect to it again later.`, 'Stop', true))) return;
    try { await api.removeBackup(d.id); load(); } catch (e) { errToast(e); }
  }
  async function showSnaps(d, force) {
    if (open === d.id && !force) return (open = null);
    open = d.id;
    if (!d.keySaved) return (snaps[d.id] = { needKey: true });
    try { snaps[d.id] = { list: await api.snapshots(d.id) }; } catch (e) { snaps[d.id] = { error: e.message }; }
  }
  async function restore(d, s) {
    let t = isDesktop ? await pickFolder('Choose where to put the restored files') : undefined;
    if (t === undefined) t = await prompt('Restore into which folder?', '', 'Next', 'Full path of an empty folder, like /photos/restored');
    if (!t) return;
    if (!(await confirm(`Restore ${plural(s.items, 'item')}?`, `From ${when(s.time)} into ${t}\n\nFiles already there are never replaced. The restored folders join your library with their albums, favorites and hidden items.`, 'Restore'))) return;
    try { await api.restoreBackup(d.id, { snapshot: s.id, target: t, passphrase: await pass(d, 'Restore') }); load(); } catch (e) { if (e) errToast(e); }
  }
  async function forget(d, s) {
    if (!(await confirm('Delete this backup point?', `${when(s.time)}. Files only it holds are removed from the backup folder.`, 'Delete', true))) return;
    try { const r = await api.forgetSnapshot(d.id, s.id); toast(`Freed ${bytes(r.freed)}`); showSnaps(d, true); } catch (e) { errToast(e); }
  }
  const pct = (p) => (p.bytes_total ? Math.round((100 * p.bytes_done) / p.bytes_total) : 0);
</script>

<div class="settings">
  <p class="lead">Backups are encrypted on this device before they’re written, so the folder or drive you pick only ever holds scrambled data. Only your passphrase opens them. Each backup copies just what changed.</p>

  {#if job?.running}
    <div class="rows"><div class="row col">
      <span><span class="spin sm"></span> {KIND[job.kind]}… {plural(job.progress.files_done, 'file')} of {job.progress.files_total.toLocaleString()}</span>
      <div class="bar"><i style="width:{pct(job.progress)}%"></i></div>
      <small class="muted">{bytes(job.progress.bytes_done)} of {bytes(job.progress.bytes_total)}{job.kind === 'backup' ? ` · ${bytes(job.progress.new_bytes)} new` : ''}</small>
    </div></div>
  {/if}

  {#each dests as d (d.id)}
    <section>
      <h3>{d.name}</h3>
      <div class="rows">
        <div class="row">
          <Icon name={d.reachable ? 'shield' : 'cloud'} />
          <span class="grow"><span class="path">{d.path}</span><br />
            <small class="muted">{#if !d.reachable}Not connected right now. Plug the drive in or check the folder.{:else if d.lastError}<span class="warnt">Last try {ago(d.lastRun)} failed: {d.lastError}</span>{:else}Last backup: {d.lastOk ? `${when(d.lastOk)} (${ago(d.lastOk)})` : 'not yet'}{/if}</small></span>
          <button class="btn sm pri" disabled={job?.running || !d.reachable} onclick={() => run(d)}><Icon name="upload" size={16} />Back up now</button>
        </div>
        <label class="row"><span class="grow">Back up automatically{#if !d.keySaved}<br /><small class="muted">Needs the key kept on this device</small>{/if}</span>
          <select class="inp sel" value={String(d.everyHours)} disabled={!d.keySaved} onchange={(e) => edit(d, { everyHours: Number(e.target.value) })}>
            {#each SCHED as [v, l]}<option value={String(v)}>{l}</option>{/each}
          </select></label>
        <label class="row"><span class="grow">Backup points to keep</span>
          <select class="inp sel" value={String(d.keep)} onchange={(e) => edit(d, { keep: Number(e.target.value) })}>
            {#each KEEP as [v, l]}<option value={String(v)}>{l}</option>{/each}
          </select></label>
        <div class="row col"><span>What to include</span>
          <div class="chips">
            {#each [['photos', 'Photos'], ['videos', 'Videos'], ['hidden', 'Hidden items'], ['organization', 'Albums and favorites'], ['settings', 'Settings']] as [k, l]}
              <label class="chip"><input type="checkbox" checked={d.include[k]} onchange={(e) => edit(d, { include: { ...d.include, [k]: e.target.checked } })} />{l}</label>
            {/each}
          </div></div>
        <label class="row"><span class="grow">Keep the key on this device<br /><small class="muted">Lets backups run on their own. Anyone who can read FluidGallery’s data folder could then open the backup.</small></span>
          <input type="checkbox" class="sw" checked={d.keySaved} onchange={(e) => remember(d, e.target.checked)} /></label>
        <div class="row">
          <button class="btn sm ghost" onclick={() => showSnaps(d)}><Icon name="calendar" size={16} />{open === d.id ? 'Hide backup points' : 'Backup points and restore'}</button>
          <button class="btn sm ghost" disabled={job?.running || !d.reachable} onclick={() => verify(d)}><Icon name="check" size={16} />Check backup</button>
          <span class="grow"></span>
          <button class="btn sm ghost" onclick={() => remove(d)}>Stop using</button>
        </div>
        {#if open === d.id}
          {@const sn = snaps[d.id]}
          {#if !sn}<div class="row muted"><span class="spin sm"></span></div>
          {:else if sn.needKey}<div class="row muted">Turn on “Keep the key” above to list backup points, or connect again with the passphrase.</div>
          {:else if sn.error}<div class="row warn">{sn.error}</div>
          {:else if !sn.list.length}<div class="row muted">No backup points yet.</div>
          {:else}
            {#each sn.list as s (s.id)}
              <div class="row"><span class="grow">{when(s.time)}<br /><small class="muted">{plural(s.items, 'item')} · {bytes(s.bytes)}{s.albums ? ` · ${plural(s.albums, 'album')}` : ''}</small></span>
                <button class="btn sm" disabled={job?.running || app.status?.readOnly} onclick={() => restore(d, s)}><Icon name="download" size={16} />Restore</button>
                <button class="ib" aria-label="Delete backup point" onclick={() => forget(d, s)}><Icon name="trash" size={18} /></button>
              </div>
            {/each}
          {/if}
        {/if}
      </div>
    </section>
  {/each}

  {#if adding || !dests.length}
    <section>
      <h3>{dests.length ? 'Add another backup' : 'Set up a backup'}</h3>
      <form class="rows" onsubmit={add}>
        <div class="row"><Icon name="folder" /><span class="grow path">{form.path || 'No folder chosen'}</span><button type="button" class="btn sm" onclick={choose}>{form.path ? 'Change' : 'Choose folder'}</button></div>
        <label class="row"><span class="grow">Name</span><input class="inp" placeholder="USB drive" bind:value={form.name} maxlength="60" /></label>
        <label class="row"><span class="grow">Passphrase<br /><small class="muted">Write it down. Without it nobody, including you, can open the backup.</small></span><input class="inp" type="password" autocomplete="new-password" bind:value={form.pass} /></label>
        <label class="row"><span class="grow">Type it again</span><input class="inp" type="password" autocomplete="new-password" bind:value={form.pass2} /></label>
        <label class="row"><span class="grow">Back up automatically</span>
          <select class="inp sel" bind:value={form.everyHours} disabled={!form.remember}>{#each SCHED as [v, l]}<option value={v}>{l}</option>{/each}</select></label>
        <label class="row"><span class="grow">Keep the key on this device<br /><small class="muted">Needed for automatic backups.</small></span><input type="checkbox" class="sw" bind:checked={form.remember} /></label>
        <div class="row"><small class="muted grow">Already have a FluidGallery backup there? Choose its folder and type its passphrase to connect.</small>
          {#if dests.length}<button type="button" class="btn sm ghost" onclick={() => (adding = false)}>Cancel</button>{/if}
          <button class="btn sm pri" disabled={!form.path || busy}>{busy ? 'Preparing…' : 'Save'}</button></div>
      </form>
    </section>
  {:else}
    <div><button class="btn sm" onclick={() => (adding = true)}><Icon name="plus" size={16} />Add another backup</button></div>
  {/if}
</div>

<style>
  .bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--acc); transition: width .3s; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 99px; font-size: 13px; cursor: pointer; }
  .warnt { color: var(--warn); }
  .rows .row .inp:not(.sel) { min-width: 0; flex: 1 1 200px; max-width: 320px; }
</style>
