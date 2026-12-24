<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { renderCards, type ShareInfo } from '../lib/share/card';
  import type { ShareDesign } from '../lib/share/designs';

  let { info, designs }: { info: ShareInfo; designs: ShareDesign[] } = $props();

  type Action = 'share' | 'copy' | 'download';
  const LABELS: Record<Action, string> = { share: 'Compartir', copy: 'Copiar', download: 'Descargar' };

  let track: HTMLUListElement;
  let current = $state(0);
  let files = $state.raw<File[]>([]);
  let urls = $state.raw<string[]>([]);
  let canShare = $state(false);
  let canCopy = $state(false);
  let failed = $state(false);
  let message = $state('');

  const file = $derived(files[current]);
  // The first one is the filled button: sharing where the browser can, else pasting in a chat.
  const actions = $derived<Action[]>([...(canShare ? ['share' as const] : []), ...(canCopy ? ['copy' as const] : []), 'download']);

  onMount(() => {
    void prepare();
    // The slide under the middle of the track; on a wide screen several are fully visible.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) current = Number((e.target as HTMLElement).dataset.index);
      },
      { root: track, rootMargin: '0px -50% 0px -50%' },
    );
    for (const slide of track.children) observer.observe(slide);
    return () => {
      observer.disconnect();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  });

  // Drawn ahead of the click: Safari only shares and copies right after a user gesture.
  async function prepare(): Promise<void> {
    failed = false;
    message = '';
    try {
      const images = await renderCards(designs, info);
      canShare = navigator.canShare?.({ files: [images[0]] }) ?? false;
      canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
      urls = images.map((image) => URL.createObjectURL(image));
      files = images;
    } catch (e) {
      console.error('[share] images failed', e);
      failed = true;
      message = 'No se pudieron crear las imágenes.';
    }
  }

  function goTo(index: number): void {
    const slide = track.children[index] as HTMLElement | undefined;
    if (!slide) return;
    message = '';
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({
      left: slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2,
      behavior: reduce ? 'auto' : 'smooth',
    });
  }

  const run: Record<Action, (image: File) => Promise<void> | void> = {
    async share(image) {
      try {
        await navigator.share({ files: [image], title: `Mi ${info.year}` });
      } catch (e) {
        // Closing the share sheet is not an error.
        if ((e as Error).name !== 'AbortError') message = 'No se pudo compartir. Prueba a descargar la imagen.';
      }
    },
    async copy(image) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
        message = 'Imagen copiada. Ya puedes pegarla en un chat.';
      } catch {
        message = 'No se pudo copiar. Prueba a descargar la imagen.';
      }
    },
    download(image) {
      const link = document.createElement('a');
      link.href = urls[current];
      link.download = image.name;
      link.click();
      message = 'Imagen descargada.';
    },
  };
</script>

<section class="share" aria-roledescription="carrusel" aria-label="Imágenes para compartir">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <ul bind:this={track} class="track" tabindex="0" aria-label="Diseños">
    {#each designs as design, i (design.id)}
      <li class={['slide', { active: i === current }]} data-index={i}>
        {#if urls[i]}
          <img src={urls[i]} alt={design.alt} width="1080" height="1350" draggable="false" />
        {:else}
          <p>{design.alt}</p>
        {/if}
      </li>
    {/each}
  </ul>

  {#if designs.length > 1}
    <p class="caption" aria-live="polite"><strong>{designs[current].title}</strong>, {current + 1} de {designs.length}</p>
    <div class="controls">
      <button class="arrow back" type="button" aria-label="Diseño anterior" disabled={current === 0} onclick={() => goTo(current - 1)}>
        <Icon name="arrow-right" />
      </button>
      <div class="markers">
        {#each designs as design, i (design.id)}
          <button type="button" class="marker" aria-label={design.title} aria-current={i === current ? 'true' : undefined} onclick={() => goTo(i)}></button>
        {/each}
      </div>
      <button class="arrow" type="button" aria-label="Diseño siguiente" disabled={current === designs.length - 1} onclick={() => goTo(current + 1)}>
        <Icon name="arrow-right" />
      </button>
    </div>
  {/if}

  <div class="actions">
    {#if failed}
      <button class="action primary" type="button" onclick={prepare}>Reintentar</button>
    {:else}
      {#each actions as action, i (action)}
        <button
          class={['action', { primary: i === 0 }]}
          type="button"
          disabled={!file}
          aria-label={`${LABELS[action]} imagen`}
          onclick={() => {
            message = '';
            void run[action](file);
          }}>{LABELS[action]}</button
        >
      {/each}
    {/if}
  </div>
  <p class="status" role="status">{message}</p>
</section>

<style>
  .share {
    /* What is left of the screen once the title, the controls and the years are in. */
    --slide-h: clamp(15rem, calc(100svh - var(--header-h) - 20.75rem), 36rem);
    --slide-w: calc(var(--slide-h) * 0.8);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .track {
    position: relative; /* slide.offsetLeft must be measured from here */
    display: flex;
    gap: var(--space-4);
    margin: 0;
    padding-block: var(--space-1);
    padding-inline: calc(50% - var(--slide-w) / 2);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    list-style: none;
    mask-image: linear-gradient(to right, transparent, black 2rem calc(100% - 2rem), transparent);
  }
  .slide {
    flex: none;
    display: grid;
    inline-size: var(--slide-w);
    block-size: var(--slide-h);
    border-radius: var(--radius-md);
    background: var(--color-surface-2);
    overflow: hidden;
    scroll-snap-align: center;
    scroll-snap-stop: always;
    opacity: 0.85;
    transform: scale(0.94);
    transition:
      opacity var(--duration-slow) var(--ease-out),
      transform var(--duration-slow) var(--ease-out);
  }
  .slide.active {
    opacity: 1;
    transform: none;
  }
  .slide img {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  .slide p {
    align-self: center;
    margin: 0;
    padding: var(--space-4);
    color: var(--color-text-body);
    font-size: var(--text-sm);
    text-align: center;
  }

  .caption {
    margin: 0;
    color: var(--color-text-body);
    font-size: var(--text-sm);
    line-height: 1.25rem;
    text-align: center;
  }
  .caption strong {
    color: var(--color-text);
  }
  .controls,
  .markers,
  .actions {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .controls,
  .actions {
    gap: var(--space-2);
  }
  .arrow {
    display: grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }
  .back {
    rotate: 180deg;
  }
  .arrow:hover:not(:disabled) {
    background: var(--color-surface-2);
  }
  .arrow:disabled {
    color: var(--color-border-strong);
    cursor: default;
  }
  .marker {
    display: grid;
    place-items: center;
    inline-size: 1.75rem;
    block-size: 2.75rem;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  .marker::before {
    content: '';
    inline-size: 0.5rem;
    block-size: 0.5rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-pill);
    transition: inline-size var(--duration-base) var(--ease-out);
  }
  .marker[aria-current]::before {
    inline-size: 1.25rem;
    border-color: var(--color-accent-mark);
    background: var(--color-accent-mark);
  }

  .action {
    min-block-size: 2.75rem;
    padding-inline: var(--space-4);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: var(--weight-bold);
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--duration-base) var(--ease-out),
      transform var(--duration-fast) var(--ease-out);
  }
  .action:hover {
    background: var(--color-surface-2);
  }
  .action:active {
    transform: scale(0.98);
  }
  .primary {
    padding-inline: var(--space-5);
    border-color: transparent;
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .primary:hover {
    background: var(--color-accent-hover);
  }
  .action:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  button:focus-visible,
  .track:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .status {
    min-block-size: 1.25rem;
    margin: 0;
    color: var(--color-text-body);
    font-size: var(--text-sm);
    line-height: 1.25rem;
    text-align: center;
  }
  @media (max-width: 22rem) {
    .action {
      padding-inline: var(--space-3);
      font-size: var(--text-sm);
    }
  }
</style>
