// Draws the yearly recap as an image, in the browser. No game art on purpose: Steam's images
// would taint the canvas (CORS) and mean requests to third parties.
import type { RecapFigure } from '../year/recap';

export interface RecapCard {
  year: number;
  /** Steam name; left out when unknown. */
  player: string | null;
  /** The first one is the headline. */
  figures: RecapFigure[];
  /** Label and text pairs below the figures. */
  highlights: Array<{ label: string; text: string }>;
  /** Heights in % of the completed games' spines. */
  spines: number[];
  /** Site host shown at the bottom. */
  host: string;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PADDING = 84;
const INNER = CARD_WIDTH - PADDING * 2;
const SHELF_HEIGHT = 190;
const SPINE_MAX_WIDTH = 46;

const COLOR_TOKENS = {
  bg: '--color-bg',
  text: '--color-text',
  body: '--color-text-body',
  muted: '--color-text-muted',
  accent: '--color-accent-text',
  line: '--color-border-strong',
  done: '--color-spine-done',
} as const;
type CardColors = Record<keyof typeof COLOR_TOKENS, string>;

/** Longest start of `text` that fits in `max`, with an ellipsis when it is cut. */
export function fitText(text: string, max: number, measure: (s: string) => number): string {
  if (measure(text) <= max) return text;
  const chars = [...text];
  while (chars.length > 1) {
    chars.pop();
    const cut = `${chars.join('').trimEnd()}…`;
    if (measure(cut) <= max) return cut;
  }
  return '…';
}

/** Token values of the dark theme, whatever theme the page is in: the image always looks the same. */
function readStyle(): { colors: CardColors; family: string } {
  const probe = document.createElement('span');
  probe.style.colorScheme = 'dark';
  probe.style.fontFamily = 'var(--font-sans)';
  probe.hidden = true;
  document.body.append(probe);
  const computed = getComputedStyle(probe);
  const colors = {} as CardColors;
  for (const [key, token] of Object.entries(COLOR_TOKENS)) {
    probe.style.color = `var(${token})`;
    colors[key as keyof CardColors] = computed.color;
  }
  const family = computed.fontFamily;
  probe.remove();
  return { colors, family };
}

function draw(ctx: CanvasRenderingContext2D, card: RecapCard, colors: CardColors, family: string): void {
  const text = (value: string, x: number, y: number, size: number, weight: number, color: string, max: number) => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.fillText(fitText(value, max, (s) => ctx.measureText(s).width), x, y);
  };
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  if (card.player) text(card.player, PADDING, 124, 38, 600, colors.body, INNER);
  text(`Mi ${card.year}`, PADDING, 232, 104, 800, colors.accent, INNER);

  const [headline, ...rest] = card.figures;
  if (headline) {
    text(headline.value.toLocaleString('es-ES'), PADDING, 462, 220, 800, colors.text, INNER);
    text(headline.label, PADDING, 520, 42, 500, colors.muted, INNER);
  }
  const column = INNER / Math.max(1, rest.length);
  rest.forEach((f, i) => {
    const x = PADDING + column * i;
    text(f.value.toLocaleString('es-ES'), x, 650, 84, 700, colors.text, column - 24);
    text(f.label, x, 696, 28, 500, colors.muted, column - 24);
  });

  card.highlights.forEach((h, i) => {
    const y = 800 + i * 106;
    text(h.label, PADDING, y, 28, 500, colors.muted, INNER);
    text(h.text, PADDING, y + 46, 40, 700, colors.text, INNER);
  });

  const base = 1230;
  if (card.spines.length > 0) {
    text('Juegos al 100\u00a0%, por horas jugadas', PADDING, base - SHELF_HEIGHT - 26, 28, 500, colors.muted, INNER);
    const gap = 6;
    const width = Math.min(SPINE_MAX_WIDTH, (INNER - gap * (card.spines.length - 1)) / card.spines.length);
    ctx.fillStyle = colors.done;
    card.spines.forEach((height, i) => {
      const h = (SHELF_HEIGHT * height) / 100;
      ctx.beginPath();
      ctx.roundRect(PADDING + i * (width + gap), base - h, width, h, [8, 8, 0, 0]);
      ctx.fill();
    });
  }
  ctx.fillStyle = colors.line;
  ctx.fillRect(PADDING, base, INNER, 3);
  text(card.host, PADDING, 1290, 32, 600, colors.body, INNER);
}

/** PNG of the recap, ready to share or download. */
export async function renderRecapCard(card: RecapCard): Promise<File> {
  const { colors, family } = readStyle();
  // Canvas falls back silently to another font if this one is not loaded yet.
  await Promise.all([500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 40px ${family}`)));
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  draw(ctx, card, colors, family);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The canvas could not be exported');
  return new File([blob], `mi-${card.year}-mysteamlib.png`, { type: 'image/png' });
}
