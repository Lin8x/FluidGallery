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
  const blank = () => ({ kind: 'folder', path: '', name: '', pass: '', pass2: '', everyHours: 24, keep: 30, remember: true,
    preset: 'aws', url: '', region: '', bucket: '', rpath: '', user: '', secret: '', remote: '', port: '', tls: true });
  let form = $state(blank());
  let services = $state(null);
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
  // Where a backup can go. The services behind rclone need it installed on the computer
  // running FluidGallery, with the account set up once in `rclone config`.
  const PLACES = [
    ['folder', 'Folder or drive'],
    ['s3', 'S3: Amazon, B2, R2, Wasabi, MinIO'],
    ['webdav', 'Nextcloud or WebDAV'],
    ['rclone', 'Google Drive, OneDrive, Dropbox…'],
    ['sftp', 'SFTP server'],
    ['smb', 'Windows or NAS share (SMB)'],
    ['ftp', 'FTP server'],
  ];
  const S3 = {
    aws: { label: 'Amazon S3', region: 'us-east-1', url: '', pathStyle: false },
    b2: { label: 'Backblaze B2', region: 'us-west-004', url: 'https://s3.{region}.backblazeb2.com', pathStyle: true },
    r2: { label: 'Cloudflare R2', region: 'auto', url: 'https://<account id>.r2.cloudflarestorage.com', pathStyle: true },
    wasabi: { label: 'Wasabi', region: 'us-east-1', url: 'https://s3.{region}.wasabisys.com', pathStyle: true },
    other: { label: 'MinIO or other S3-compatible', region: 'us-east-1', url: '', hint: 'https://minio.example.com:9000', pathStyle: true },
  };
  const REMOTE_TYPES = { drive: 'Google Drive', onedrive: 'OneDrive', dropbox: 'Dropbox', box: 'Box', pcloud: 'pCloud', iclouddrive: 'iCloud Drive', protondrive: 'Proton Drive', mega: 'MEGA', sftp: 'SFTP', smb: 'SMB', ftp: 'FTP', webdav: 'WebDAV', s3: 'S3', b2: 'Backblaze B2', local: 'Local disk', crypt: 'Encrypted remote' };
  const PORTS = { sftp: 22, smb: 445, ftp: 21 };
  const ICON = { folder: 'folder', s3: 'db', webdav: 'cloud', rclone: 'cloud', sftp: 'server', smb: 'server', ftp: 'server' };

  async function loadServices() {
    if (services) return;
    try { services = await api.backupServices(); } catch { services = { rclone: false, remotes: [] }; }
  }
  $effect(() => { if (form.kind !== 'folder') loadServices(); });

  function s3Url() {
    const p = S3[form.preset];
    return form.url.trim() || (p.url.includes('<') ? '' : p.url.replace('{region}', form.region.trim() || p.region));
  }
  function target() {
    const f = form;
    switch (f.kind) {
      case 's3': {
        const p = S3[f.preset];
        return { kind: 's3', url: s3Url(), region: f.region.trim() || p.region, bucket: f.bucket, path: f.rpath, user: f.user, secret: f.secret, path_style: p.pathStyle };
      }
      case 'webdav': return { kind: 'webdav', url: f.url, user: f.user, secret: f.secret };
      case 'rclone': return { kind: 'rclone', remote: f.remote, path: f.rpath };
      case 'sftp': case 'smb': case 'ftp':
        return { kind: f.kind, url: f.url, port: Number(f.port) || 0, user: f.user, secret: f.secret, path: f.rpath, tls: f.kind === 'ftp' && f.tls };
      default: return null;
    }
  }
  const ready = $derived(form.kind === 'folder' ? !!form.path
    : form.kind === 's3' ? !!(form.bucket && form.user && form.secret && (form.preset === 'aws' || s3Url()))
    : form.kind === 'webdav' ? !!form.url
    : form.kind === 'rclone' ? !!form.remote
    : !!(form.url && form.user && (form.kind !== 'smb' || form.rpath)));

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
      const r = await api.addBackup({ path: form.path, target: target(), name: form.name, passphrase: form.pass, everyHours: Number(form.everyHours), keep: Number(form.keep), remember: form.remember });
      toast(r.existing ? 'Connected to the backup already there' : 'Backup place ready');
      form = blank();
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
  async function changeSecret(d) {
    const p = await secret(`New password or secret key for ${d.name}`, 'Save', 'Use this after changing it on the service. The backup’s own passphrase stays the same.');
    if (p === null || p === '') return;
    edit(d, { secret: p });
  }
  async function remove(d) {
    if (!(await confirm(`Stop backing up to ${d.name}?`, `${d.path}\n\nThe backup and its contents stay where they are. You can connect to it again later.`, 'Stop', true))) return;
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
  <p class="lead">Backups are encrypted on this device before they’re sent, so the drive or service you pick only ever holds scrambled data. Only your passphrase opens them. Each backup copies just what changed.</p>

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
          <Icon name={d.kind === 'folder' ? (d.reachable ? 'shield' : 'cloud') : ICON[d.kind] || 'cloud'} />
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
          {#if d.kind !== 'folder' && d.kind !== 'rclone'}<button class="btn sm ghost" onclick={() => changeSecret(d)}><Icon name="key" size={16} />Change password</button>{/if}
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
        <label class="row"><span class="grow">Where to keep it</span>
          <select class="inp sel" bind:value={form.kind}>{#each PLACES as [v, l]}<option value={v}>{l}</option>{/each}</select></label>
        {#if form.kind === 'folder'}
          <div class="row"><Icon name="folder" /><span class="grow path">{form.path || 'No folder chosen'}</span><button type="button" class="btn sm" onclick={choose}>{form.path ? 'Change' : 'Choose folder'}</button></div>
        {:else if form.kind === 's3'}
          <label class="row"><span class="grow">Service</span>
            <select class="inp sel" bind:value={form.preset}>{#each Object.entries(S3) as [v, p]}<option value={v}>{p.label}</option>{/each}</select></label>
          {#if form.preset !== 'aws'}
            {@const hint = S3[form.preset].hint || S3[form.preset].url.replace('{region}', form.region || S3[form.preset].region)}
            <label class="row"><span class="grow">Endpoint{#if form.preset === 'r2'}<br /><small class="muted">In Cloudflare: R2 › Overview › S3 API</small>{/if}</span><input class="inp" placeholder={hint} bind:value={form.url} autocapitalize="off" /></label>
          {/if}
          <label class="row"><span class="grow">Region</span><input class="inp" placeholder={S3[form.preset].region} bind:value={form.region} /></label>
          <label class="row"><span class="grow">Bucket</span><input class="inp" bind:value={form.bucket} autocapitalize="off" /></label>
          <label class="row"><span class="grow">Folder in the bucket<br /><small class="muted">Optional</small></span><input class="inp" placeholder="fluidgallery" bind:value={form.rpath} /></label>
          <label class="row"><span class="grow">Access key ID</span><input class="inp" bind:value={form.user} autocomplete="off" autocapitalize="off" /></label>
          <label class="row"><span class="grow">Secret access key<br /><small class="muted">A key that can only reach this bucket is best.</small></span><input class="inp" type="password" autocomplete="off" bind:value={form.secret} /></label>
        {:else if form.kind === 'webdav'}
          <label class="row"><span class="grow">Folder address<br /><small class="muted">Nextcloud: Files › Settings › WebDAV, then add a folder name, like …/dav/files/you/Backups</small></span><input class="inp" placeholder="https://cloud.example.com/remote.php/dav/files/you/Backups" bind:value={form.url} autocapitalize="off" /></label>
          <label class="row"><span class="grow">User name</span><input class="inp" bind:value={form.user} autocomplete="off" autocapitalize="off" /></label>
          <label class="row"><span class="grow">Password<br /><small class="muted">For Nextcloud, make an app password under Settings › Security.</small></span><input class="inp" type="password" autocomplete="off" bind:value={form.secret} /></label>
        {:else if form.kind === 'rclone'}
          {#if !services}<div class="row muted"><span class="spin sm"></span></div>
          {:else if !services.rclone}
            <div class="row col"><span>rclone isn’t installed on the computer running FluidGallery.</span>
              <small class="muted">rclone signs in to Google Drive, OneDrive, Dropbox, Box, pCloud, iCloud Drive, Proton Drive and many more. Install it from rclone.org/install, run <code>rclone config</code> once to add your account, then come back here.</small></div>
          {:else}
            <label class="row"><span class="grow">Account<br /><small class="muted">Set up with <code>rclone config</code> on the computer running FluidGallery.</small></span>
              <select class="inp sel" bind:value={form.remote}>
                <option value="">{services.remotes.length ? 'Choose…' : 'None set up yet'}</option>
                {#each services.remotes as r}<option value={r.name}>{r.name} ({REMOTE_TYPES[r.type] || r.type})</option>{/each}
              </select></label>
            {#if !services.remotes.length}<div class="row"><small class="muted">Run <code>rclone config</code>, choose “n” for a new remote and pick Google Drive, OneDrive, Dropbox or another service. It opens the service’s sign-in page. Then reopen this page.</small></div>{/if}
            <label class="row"><span class="grow">Folder on it</span><input class="inp" placeholder="FluidGallery backup" bind:value={form.rpath} /></label>
          {/if}
        {:else}
          {#if services && !services.rclone}
            <div class="row warn">This needs rclone on the computer running FluidGallery: install it from rclone.org/install.</div>
          {/if}
          <label class="row"><span class="grow">Server</span><input class="inp" placeholder="nas.local" bind:value={form.url} autocapitalize="off" /></label>
          <label class="row"><span class="grow">Port<br /><small class="muted">Optional</small></span><input class="inp" inputmode="numeric" placeholder={String(PORTS[form.kind])} bind:value={form.port} /></label>
          <label class="row"><span class="grow">User name</span><input class="inp" bind:value={form.user} autocomplete="off" autocapitalize="off" /></label>
          <label class="row"><span class="grow">Password</span><input class="inp" type="password" autocomplete="off" bind:value={form.secret} /></label>
          <label class="row"><span class="grow">{form.kind === 'smb' ? 'Share and folder' : 'Folder'}</span><input class="inp" placeholder={form.kind === 'smb' ? 'photos/backup' : 'backups/fluidgallery'} bind:value={form.rpath} autocapitalize="off" /></label>
          {#if form.kind === 'ftp'}<label class="row"><span class="grow">Use TLS (FTPS)</span><input type="checkbox" class="sw" bind:checked={form.tls} /></label>{/if}
        {/if}
        <label class="row"><span class="grow">Name</span><input class="inp" placeholder={form.kind === 'folder' ? 'USB drive' : 'Cloud backup'} bind:value={form.name} maxlength="60" /></label>
        <label class="row"><span class="grow">Passphrase<br /><small class="muted">Write it down. Without it nobody, including you, can open the backup.</small></span><input class="inp" type="password" autocomplete="new-password" bind:value={form.pass} /></label>
        <label class="row"><span class="grow">Type it again</span><input class="inp" type="password" autocomplete="new-password" bind:value={form.pass2} /></label>
        <label class="row"><span class="grow">Back up automatically</span>
          <select class="inp sel" bind:value={form.everyHours} disabled={!form.remember}>{#each SCHED as [v, l]}<option value={v}>{l}</option>{/each}</select></label>
        <label class="row"><span class="grow">Keep the key on this device<br /><small class="muted">Needed for automatic backups.</small></span><input type="checkbox" class="sw" bind:checked={form.remember} /></label>
        <div class="row"><small class="muted grow">Already have a FluidGallery backup there? Choose the same place and type its passphrase to connect.</small>
          {#if dests.length}<button type="button" class="btn sm ghost" onclick={() => (adding = false)}>Cancel</button>{/if}
          <button class="btn sm pri" disabled={!ready || busy}>{busy ? 'Connecting…' : 'Save'}</button></div>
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
  code { font-size: 12px; padding: 1px 5px; border-radius: 5px; background: var(--line); }
  .rows .row .inp:not(.sel) { min-width: 0; flex: 1 1 200px; max-width: 320px; }
</style>
