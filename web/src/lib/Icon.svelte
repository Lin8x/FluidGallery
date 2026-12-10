<script>
  import { P } from './icon-paths.js';
  let { name, size = 20 } = $props();
</script>

<svg class="i" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{@html P[name] || ''}</svg>
