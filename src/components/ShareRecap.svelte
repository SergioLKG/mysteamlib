<script lang="ts">
  import { onMount } from 'svelte';
  import { renderRecapCard, type RecapCard } from '../lib/share/card';

  let { card }: { card: RecapCard } = $props();

  let file = $state.raw<File | null>(null);
  let canShare = $state(false);
  let message = $state('');

  // Drawn ahead of the click: Safari only opens the share sheet right after a user gesture.
  onMount(() => void prepare());

  async function prepare(): Promise<void> {
    try {
      file = await renderRecapCard(card);
      canShare = navigator.canShare?.({ files: [file] }) ?? false;
      message = '';
    } catch (e) {
      console.error('[share] card failed', e);
      message = 'No se pudo crear la imagen. Inténtalo otra vez.';
    }
  }

  async function share(): Promise<void> {
    // After a failed attempt this click only draws it again: sharing needs a click of its own.
    if (!file) return prepare();
    if (!canShare) return download(file);
    try {
      await navigator.share({ files: [file], title: `Mi ${card.year}` });
    } catch (e) {
      // Closing the share sheet is not an error.
      if ((e as Error).name !== 'AbortError') message = 'No se pudo compartir. Puedes descargar la imagen.';
    }
  }

  function download(image: File): void {
    const url = URL.createObjectURL(image);
    const link = document.createElement('a');
    link.href = url;
    link.download = image.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    message = 'Imagen descargada.';
  }
</script>

<div class="share">
  <button class="primary" type="button" disabled={!file && !message} onclick={share}>
    {canShare || !file ? 'Compartir' : 'Descargar'} mi {card.year}
  </button>
  {#if canShare && file}
    <button class="secondary" type="button" onclick={() => file && download(file)}>Descargar imagen</button>
  {/if}
  <p role="status">{message}</p>
</div>

<style>
  .share {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  button {
    min-block-size: 2.75rem;
    padding-inline: var(--space-5);
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    font: inherit;
    font-weight: var(--weight-bold);
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color var(--duration-base) var(--ease-out);
  }
  .primary {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .primary:hover {
    background: var(--color-accent-hover);
  }
  .primary:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .secondary {
    border-color: var(--color-border-strong);
    background: transparent;
    color: var(--color-text);
  }
  .secondary:hover {
    background: var(--color-surface-2);
  }
  button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 3px;
  }
  p {
    flex-basis: 100%;
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }
  p:empty {
    display: none;
  }
</style>
