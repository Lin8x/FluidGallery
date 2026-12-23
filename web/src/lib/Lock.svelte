<script>
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { untrack } from 'svelte';
  import { app, iconSrc, loadStatus, refresh } from './store.svelte.js';

  /** mode: unlock (Hidden) | app (the whole app) | set */
  let { mode = 'unlock', onDone = () => {}, onCancel = null } = $props();
  let pin = $state('');
  let first = $state('');
  let current = $state('');
  let stage = $state(untrack(() => (mode === 'set' && app.status?.lockSet ? 'current' : mode === 'set' ? 'new' : 'unlock')));
  const isApp = untrack(() => mode === 'app');
  let msg = $state('');
  let wait = $state(0);
  let busy = $state(false);
  let timer;

  $effect(() => {
    api.lock().then((l) => l.wait && countdown(l.wait)).catch(() => {});
    return () => clearInterval(timer);
  });

  function countdown(s) {
    wait = s;
    clearInterval(timer);
    timer = setInterval(() => {
      wait = Math.max(0, wait - 1);
      if (!wait) { clearInterval(timer); msg = ''; }
    }, 1000);
  }
  const fmtWait = (s) => (s >= 3600 ? `${Math.ceil(s / 3600)} h` : s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`);
  const title = $derived({ unlock: 'Enter your PIN', current: 'Enter your current PIN', new: 'Choose a PIN', confirm: 'Enter it again' }[stage]);

  function press(d) {
    if (wait || busy) return;
    if (d === 'del') pin = pin.slice(0, -1);
    else if (pin.length < 12) pin += d;
    msg = '';
  }
  async function submit() {
    if (wait || busy || !pin) return;
    if (pin.length < 4) return (msg = 'Use at least 4 digits');
    busy = true;
    try {
      if (stage === 'unlock' && isApp) {
        await api.appUnlock(pin);
        onDone();
      } else if (stage === 'unlock') {
        await api.unlock(pin);
        app.unlocked = true;
        refresh();
        onDone();
      } else if (stage === 'current') {
        current = pin;
        stage = 'new';
      } else if (stage === 'new') {
        first = pin;
        stage = 'confirm';
      } else if (stage === 'confirm') {
        if (pin !== first) {
          msg = 'Those didn’t match. Try again.';
          stage = 'new';
        } else {
          await api.setPin(pin, current || undefined);
          await loadStatus();
          onDone();
        }
      }
    } catch (e) {
      const b = e.body || {};
      if (b.wait) countdown(b.wait);
      const m = /wait (\d+)/.exec(e.message);
      if (m) countdown(+m[1]);
      msg = e.status === 401 ? (b.tries ? `Wrong PIN (${b.tries} ${b.tries === 1 ? 'try' : 'tries'})` : 'Wrong PIN') : e.message;
      if (b.eraseIn) msg += `. ${b.eraseIn} more wrong ${b.eraseIn === 1 ? 'try erases' : 'tries erase'} this library.`;
      if (stage === 'new' || stage === 'confirm') stage = app.status?.lockSet ? 'current' : 'new';
    }
    pin = '';
    busy = false;
  }
  function key(e) {
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
    else if (e.key === 'Enter') submit();
    else if (e.key === 'Escape' && onCancel) onCancel();
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={key} />

<div class="lock" class:applock={isApp}>
  {#if isApp}<img src={iconSrc()} alt="" width="48" height="48" /><b class="lk-brand">FluidGallery</b>{:else}<Icon name="lock" size={34} />{/if}
  <h2>{title}</h2>
  <div class="dots" aria-label="{pin.length} digits entered">
    {#each Array(Math.max(4, pin.length)) as _, i}<i class:on={i < pin.length}></i>{/each}
  </div>
  <p class="lkmsg" role="alert">{wait ? `Too many wrong tries. Try again in ${fmtWait(wait)}.` : msg}</p>
  <div class="pad" class:off={wait > 0}>
    {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as d}<button onclick={() => press(d)}>{d}</button>{/each}
    <button onclick={() => press('del')} aria-label="Delete"><Icon name="left" /></button>
    <button onclick={() => press('0')}>0</button>
    <button class="ok" onclick={submit} aria-label="OK"><Icon name="check" /></button>
  </div>
  {#if onCancel}<button class="btn ghost" onclick={onCancel}>Cancel</button>{/if}
</div>
