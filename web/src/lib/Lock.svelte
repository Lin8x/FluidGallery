<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { untrack } from 'svelte';
  import { app, iconSrc, loadStatus, refresh } from './store.svelte.js';

  /** mode: unlock (Hidden) | app (the whole app) | set. onDone gets what was typed. */
  let { mode = 'unlock', onDone = () => {}, onCancel = null } = $props();
  const MAX = 256;
  const DOTS = 40;
  const isApp = untrack(() => mode === 'app');
  let pin = $state('');
  let first = $state('');
  let current = $state('');
  let recoveryKey = $state('');
  let stage = $state(untrack(() => (mode === 'set' && app.status?.lockSet ? 'current' : mode === 'set' ? 'new' : 'unlock')));
  let saved = $state('pin'); // what the lock is set to now
  let kind = $state('pin'); // what a new one will be
  let canRecover = $state(false);
  let typeIt = $state(false); // a text field instead of the number pad
  let show = $state(false);
  let msg = $state('');
  let wait = $state(0);
  let busy = $state(false);
  let field = $state();
  let timer;

  const choosing = $derived(stage === 'new' || stage === 'confirm');
  const password = $derived((choosing ? kind : saved) === 'password');
  const asText = $derived(stage === 'recover' || password || typeIt);
  const word = $derived(password ? 'password' : 'PIN');
  const title = $derived({
    unlock: `Enter your ${word}`, current: `Enter your current ${word}`, confirm: 'Enter it again', recover: 'Enter your recovery key',
    new: recoveryKey ? 'Choose a new PIN or password' : 'Choose a PIN or password',
  }[stage]);

  $effect(() => {
    api.lock().then((l) => {
      saved = l.kind || 'pin';
      if (stage !== 'new' && stage !== 'confirm') kind = saved;
      canRecover = !!l.recovery;
      if (l.wait) countdown(l.wait);
    }).catch(() => {});
    return () => clearInterval(timer);
  });
  $effect(() => { void stage; if (asText && !wait) field?.focus(); });

  function countdown(s) {
    wait = s;
    clearInterval(timer);
    timer = setInterval(() => {
      wait = Math.max(0, wait - 1);
      if (!wait) { clearInterval(timer); msg = ''; }
    }, 1000);
  }
  const fmtWait = (s) => (s >= 3600 ? `${Math.ceil(s / 3600)} h` : s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`);

  function press(d) {
    if (wait || busy) return;
    if (d === 'del') pin = pin.slice(0, -1);
    else if (pin.length < MAX) pin += d;
    msg = '';
  }
  function tooShort() {
    if (stage !== 'new') return '';
    if (kind === 'pin' && !/^\d+$/.test(pin)) return 'A PIN has only digits. Choose Password to use anything else.';
    if (kind === 'pin' && pin.length < 4) return 'Use at least 4 digits';
    if (kind === 'password' && [...pin.normalize('NFC')].length < 8) return 'Use at least 8 characters';
    return '';
  }
  async function submit() {
    if (wait || busy || !pin) return;
    if ((msg = tooShort())) return;
    busy = true;
    const typed = pin;
    try {
      if (stage === 'unlock') {
        await (isApp ? api.appUnlock(typed) : api.unlock(typed));
        finish(typed);
      } else if (stage === 'recover') {
        recoveryKey = typed;
        stage = 'new';
      } else if (stage === 'current') {
        current = typed;
        stage = 'new';
      } else if (stage === 'new') {
        first = typed;
        stage = 'confirm';
      } else if (typed !== first) {
        msg = 'Those didn’t match. Try again.';
        stage = 'new';
      } else if (recoveryKey) {
        await api.vaultRecover(recoveryKey, typed, kind);
        if (isApp) await api.appUnlock(typed);
        finish(typed);
      } else {
        await api.setPin(typed, kind, current || undefined);
        await loadStatus();
        onDone(typed);
      }
    } catch (e) {
      const b = e.body || {};
      const m = /wait (\d+)/.exec(e.message);
      if (b.wait || m) countdown(b.wait || +m[1]);
      if (e.status === 401 && recoveryKey) {
        msg = 'That isn’t your recovery key. Check it and try again.';
        recoveryKey = '';
        stage = 'recover';
      } else {
        msg = e.status === 401 ? (b.tries ? `Wrong ${word} (${b.tries} ${b.tries === 1 ? 'try' : 'tries'})` : `Wrong ${mode === 'set' ? 'current PIN or password' : word}`) : e.message.charAt(0).toUpperCase() + e.message.slice(1);
        if (b.eraseIn) msg += `. ${b.eraseIn} more wrong ${b.eraseIn === 1 ? 'try erases' : 'tries erase'} this library.`;
        // A refused choice only needs another one; anything else starts over.
        if (choosing) stage = e.status === 400 || !app.status?.lockSet ? 'new' : 'current';
      }
    }
    pin = '';
    busy = false;
  }
  function finish(typed) {
    if (!isApp) {
      app.unlocked = true;
      refresh();
    }
    onDone(typed);
  }
  function pick(k) {
    kind = k;
    pin = msg = '';
    typeIt = false;
    if (stage === 'confirm') stage = 'new';
  }
  function forgot() {
    pin = msg = '';
    show = true;
    stage = 'recover';
  }
  function back() {
    pin = msg = recoveryKey = '';
    show = false;
    kind = saved;
    stage = 'unlock';
  }
  function key(e) {
    if (e.key === 'Escape' && onCancel) onCancel();
    else if (asText || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
    // With nothing typed, Enter presses the focused button instead.
    else if (e.key === 'Enter' && (pin || !e.target.closest?.('button,a'))) submit();
    else return;
    e.preventDefault();
  }
  function paste(e) {
    if (asText || wait || busy) return;
    const t = e.clipboardData?.getData('text').trim() || '';
    if (/^\d+$/.test(t)) { pin = (pin + t).slice(0, MAX); msg = ''; }
  }
</script>

<svelte:window onkeydown={key} onpaste={paste} />

<div class="lock" class:applock={isApp}>
  {#if isApp}<img src={iconSrc()} alt="" width="48" height="48" /><b class="lk-brand">FluidGallery</b>{:else}<Icon name="lock" size={34} />{/if}
  <h2>{title}</h2>
  {#if choosing}
    <div class="seg" role="group" aria-label="Kind of lock">
      {#each [['pin', 'PIN'], ['password', 'Password']] as [k, l]}<button class:on={kind === k} aria-pressed={kind === k} onclick={() => pick(k)}>{l}</button>{/each}
    </div>
    <p class="lkhint">{kind === 'pin' ? 'At least 4 digits, and as many as you like. 6 or more is much harder to guess.' : 'At least 8 characters. A few words with spaces work well.'}</p>
  {:else if stage === 'recover'}
    <p class="lkhint">The 32 letters and numbers you saved when you turned on encryption. Then you choose a new PIN or password.</p>
  {/if}
  {#if asText}
    <form class="lkform" onsubmit={(e) => { e.preventDefault(); submit(); }}>
      <input class="inp" bind:this={field} bind:value={pin} type={show ? 'text' : 'password'} aria-label={title} disabled={wait > 0} maxlength={MAX * 2}
        autocomplete={stage === 'recover' ? 'off' : choosing ? 'new-password' : 'current-password'} autocapitalize="off" autocorrect="off" spellcheck="false" oninput={() => (msg = '')} />
      <button type="button" class="ib" onclick={() => (show = !show)} aria-label={show ? 'Hide what I type' : 'Show what I type'} title={show ? 'Hide' : 'Show'}><Icon name={show ? 'eyeoff' : 'eye'} /></button>
      <button class="btn pri" disabled={wait > 0 || busy || !pin}>{#if busy}<span class="spin sm"></span>{:else}{stage === 'unlock' ? 'Unlock' : 'Next'}{/if}</button>
    </form>
    <p class="lkmsg" role="alert">{wait ? `Too many wrong tries. Try again in ${fmtWait(wait)}.` : msg}</p>
  {:else}
    <div class="dots" role="img" aria-label="{pin.length} digits entered">
      {#each Array(Math.min(DOTS, Math.max(4, pin.length))) as _, i}<i class:on={i < pin.length}></i>{/each}
      {#if pin.length > DOTS}<small>+{pin.length - DOTS}</small>{/if}
    </div>
    <p class="lkmsg" role="alert">{wait ? `Too many wrong tries. Try again in ${fmtWait(wait)}.` : msg}</p>
    <div class="pad" class:off={wait > 0 || busy}>
      {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as d}<button onclick={() => press(d)}>{d}</button>{/each}
      <button onclick={() => press('del')} aria-label="Delete"><Icon name="left" /></button>
      <button onclick={() => press('0')}>0</button>
      <button class="ok" onclick={submit} aria-label="OK">{#if busy}<span class="spin sm"></span>{:else}<Icon name="check" />{/if}</button>
    </div>
  {/if}
  <div class="lklinks">
    {#if stage === 'recover' || (recoveryKey && choosing)}<button class="btn ghost sm" onclick={back}>Back</button>
    {:else}
      {#if !password}<button class="btn ghost sm" onclick={() => { typeIt = !typeIt; pin = msg = ''; }}>{typeIt ? 'Use the number pad' : 'Use the keyboard'}</button>{/if}
      {#if canRecover && stage === 'unlock'}<button class="btn ghost sm" onclick={forgot}>Forgot it?</button>{/if}
    {/if}
    {#if onCancel}<button class="btn ghost sm" onclick={onCancel}>Cancel</button>{/if}
  </div>
</div>
