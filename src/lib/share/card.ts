// Draws the images to share of the yearly recap, in the browser. No game art on purpose: Steam's
// images would taint the canvas (CORS) and mean requests to third parties.
import { MOSAIC_COLUMNS, MOSAIC_ROWS } from '../year/mosaic';
import type { ShareDesign } from './designs';

export interface ShareInfo {
  year: number;
  /** Steam name; left out when unknown. */
  player: string | null;
  /** Site host shown at the bottom. */
  host: string;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PADDING = 76;
const INNER = CARD_WIDTH - PADDING * 2;
const BOTTOM = CARD_HEIGHT - PADDING;
/** Above this the dots of «1 de cada N» would merge into a grey block. */
export const MAX_DOTS = 1000;

const COLOR_TOKENS = {
  text: '--color-text',
  body: '--color-text-body',
  ink: '--color-on-accent',
  done: '--color-spine-done',
  heat0: '--color-heat-0',
  heat1: '--color-heat-1',
  heat2: '--color-heat-2',
  heat3: '--color-heat-3',
  heat4: '--color-heat-4',
  summary: '--color-share-summary',
  mosaic: '--color-share-mosaic',
  'best-day': '--color-share-day',
  rarest: '--color-share-rare',
  completed: '--color-share-done',
} as const;
type CardColors = Record<keyof typeof COLOR_TOKENS, string>;

type Measure = (text: string) => number;

/** Longest start of `text` that fits in `max`, with an ellipsis when it is cut. */
export function fitText(text: string, max: number, measure: Measure): string {
  if (measure(text) <= max) return text;
  const chars = [...text];
  while (chars.length > 1) {
    chars.pop();
    const cut = `${chars.join('').trimEnd()}…`;
    if (measure(cut) <= max) return cut;
  }
  return '…';
}

/** Splits `text` by words in up to `maxLines`; what is left over ends the last line with an ellipsis. */
export function wrapText(text: string, max: number, maxLines: number, measure: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  while (words.length > 0) {
    const next = line ? `${line} ${words[0]}` : words[0];
    if (line && measure(next) > max) {
      if (lines.length === maxLines - 1) return [...lines, fitText([line, ...words].join(' '), max, measure)];
      lines.push(line);
      line = '';
    } else {
      line = next;
      words.shift();
    }
  }
  return [...lines, line].filter(Boolean).map((l) => fitText(l, max, measure));
}

interface CardStyle {
  colors: CardColors;
  sans: string;
  figure: string;
}

/** Token values of the dark theme, whatever theme the page is in: the images always look the same. */
function readStyle(): CardStyle {
  const probe = document.createElement('span');
  probe.style.colorScheme = 'dark';
  probe.hidden = true;
  document.body.append(probe);
  const computed = getComputedStyle(probe);
  const colors = {} as CardColors;
  for (const [key, token] of Object.entries(COLOR_TOKENS)) {
    probe.style.color = `var(${token})`;
    colors[key as keyof CardColors] = computed.color;
  }
  probe.style.fontFamily = 'var(--font-sans)';
  const sans = computed.fontFamily;
  probe.style.fontFamily = 'var(--font-figure)';
  const figure = computed.fontFamily;
  probe.remove();
  return { colors, sans, figure };
}

function draw(ctx: CanvasRenderingContext2D, design: ShareDesign, info: ShareInfo, { colors, sans, figure }: CardStyle) {
  const onColor = design.id === 'summary' || design.id === 'best-day' || design.id === 'rarest';
  const ink = onColor ? colors.ink : colors.text;
  const soft = onColor ? colors.ink : colors.body;
  const figureFont = (size: number) => `900 ${size}px ${figure}`;
  const sansFont = (size: number, weight = 600) => `${weight} ${size}px ${sans}`;
  const measureIn = (font: string): Measure => {
    ctx.font = font;
    return (s) => ctx.measureText(s).width;
  };
  const line = (value: string, x: number, y: number, font: string, color = ink, max = INNER) => {
    ctx.fillStyle = color;
    ctx.fillText(fitText(value, max, measureIn(font)), x, y);
  };
  /** Several lines whose last baseline is `bottom`; returns the baseline of the first one. */
  const block = (value: string, bottom: number, size: number, maxLines: number, font = figureFont(size), color = ink) => {
    const lines = wrapText(value, INNER, maxLines, measureIn(font));
    const top = bottom - (lines.length - 1) * size * 1.02;
    lines.forEach((l, i) => line(l, PADDING, top + i * size * 1.02, font, color));
    return top;
  };
  /** Largest size up to `max` at which `value` fits the width. */
  const fill = (value: string, max: number) => Math.min(max, (INNER / measureIn(figureFont(100))(value)) * 100);
  const number = (n: number) => n.toLocaleString('es-ES');

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colors[design.id];
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Same frame in every image: whose it is on top, where it comes from below.
  const head = 112;
  if (info.player) line(info.player, PADDING, head, sansFont(44, 700), ink, design.id === 'summary' ? INNER : INNER - 260);
  if (design.id !== 'summary') {
    ctx.textAlign = 'right';
    line(`Mi ${info.year}`, CARD_WIDTH - PADDING, head, sansFont(44, 700), ink, 240);
    ctx.textAlign = 'left';
  }
  line(info.host, PADDING, BOTTOM, sansFont(36), soft);

  if (design.id === 'summary') {
    line('Mi', PADDING, 300, figureFont(170));
    const size = fill(String(info.year), 470);
    line(String(info.year), PADDING - 6, 300 + size * 0.86, figureFont(size));
    const column = INNER / 2;
    design.figures.forEach((f, i) => {
      const x = PADDING + column * (i % 2);
      const y = 860 + Math.floor(i / 2) * 190;
      line(number(f.value), x, y, figureFont(140), ink, column - 24);
      line(f.label, x, y + 46, sansFont(36), ink, column - 24);
    });
    if (design.gameOfYear) {
      line('El juego con más logros', PADDING, 1158, sansFont(36), ink);
      line(design.gameOfYear, PADDING, 1206, sansFont(44, 800), ink);
    }
  }

  if (design.id === 'mosaic') {
    line(number(design.activeDays), PADDING - 4, 390, figureFont(300), ink);
    const after = measureIn(figureFont(300))(number(design.activeDays));
    line(design.activeDays === 1 ? 'día' : 'días', PADDING + after + 24, 330, figureFont(92), ink, INNER - after - 24);
    line('con logro', PADDING + after + 24, 390, sansFont(38), soft, INNER - after - 24);
    const pitch = INNER / MOSAIC_COLUMNS;
    const square = pitch * 0.86;
    design.halves.forEach((half, h) => {
      const top = 520 + h * 320;
      for (const m of half.months) line(m.name.slice(0, 3), PADDING + m.x * pitch, top - 14, sansFont(32), soft);
      [...half.grid].forEach((level, i) => {
        if (level === ' ') return;
        ctx.fillStyle = colors[`heat${level}` as keyof CardColors];
        ctx.beginPath();
        ctx.roundRect(PADDING + Math.floor(i / MOSAIC_ROWS) * pitch, top + (i % MOSAIC_ROWS) * pitch, square, square, 6);
        ctx.fill();
      });
    });
    line(design.note, PADDING, 1150, sansFont(38, 700), ink);
  }

  if (design.id === 'best-day') {
    line('Mi mejor día', PADDING, 230, figureFont(100));
    const size = fill(number(design.count), 700);
    line(number(design.count), PADDING - 10, 270 + size * 0.84, figureFont(size));
    const top = block(design.games, 1196, 40, 2, sansFont(40, 700));
    line(design.date, PADDING, top - 62, figureFont(fill(design.date, 150)));
    line('logros en un día', PADDING, top - 62 - 170, sansFont(44, 700));
  }

  if (design.id === 'rarest') {
    line('Mi logro más raro', PADDING, 230, figureFont(100));
    const n = design.oneIn;
    const value = n ? number(n) : design.percent;
    line(n ? 'Lo tiene 1 de cada' : 'Lo tiene el', PADDING, 316, sansFont(44, 700));
    const size = fill(value, 430);
    line(value, PADDING - 6, 336 + size * 0.84, figureFont(size));
    line('jugadores', PADDING, 336 + size * 0.84 + 62, sansFont(44, 700));
    const top = block(design.name, design.game ? 1140 : 1196, 84, 2);
    if (design.game) line(design.game, PADDING, 1196, sansFont(38));
    if (n && n <= MAX_DOTS) {
      const from = 336 + size * 0.84 + 104;
      const height = top - 84 - 30 - from;
      const columns = Math.ceil(Math.sqrt((n * INNER) / height));
      const pitch = INNER / columns;
      if (Math.ceil(n / columns) * pitch <= height + pitch) {
        for (let i = 0; i < n; i++) {
          ctx.globalAlpha = i === 0 ? 1 : 0.32;
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(PADDING + (i % columns) * pitch + pitch * 0.4, from + (Math.floor(i / columns) + 0.5) * pitch, pitch * (i === 0 ? 0.46 : 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  if (design.id === 'completed') {
    const size = fill(number(design.count), 420);
    line(number(design.count), PADDING - 6, 160 + size * 0.84, figureFont(size), colors.done);
    line(design.count === 1 ? 'juego al 100\u00a0%' : 'juegos al 100\u00a0%', PADDING, 160 + size * 0.84 + 92, figureFont(84));
    const names = design.more > 0 ? [...design.names, `y ${number(design.more)} más`] : design.names;
    names.forEach((name, i) => line(name, PADDING, 160 + size * 0.84 + 164 + i * 50, sansFont(36), soft));
    const base = 1196;
    const height = base - (160 + size * 0.84 + 164 + names.length * 50);
    const gap = 8;
    const width = Math.min(120, (INNER - gap * (design.spines.length - 1)) / design.spines.length);
    design.spines.forEach((percent, i) => {
      const h = (height * percent) / 100;
      const x = PADDING + i * (width + gap);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, base - h, width, h, [10, 10, 0, 0]);
      ctx.fillStyle = colors.done;
      ctx.fill();
      // Same glint as --pattern-done.
      ctx.clip();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = colors.completed;
      ctx.beginPath();
      ctx.moveTo(x, base - h * 0.45);
      ctx.lineTo(x + width, base - h * 0.45 - width * 0.6);
      ctx.lineTo(x + width, base - h * 0.45 - width * 0.6 + width * 0.35);
      ctx.lineTo(x, base - h * 0.45 + width * 0.35);
      ctx.fill();
      ctx.restore();
    });
    ctx.fillStyle = colors.done;
    ctx.fillRect(PADDING, base, INNER, 4);
    ctx.textAlign = 'right';
    line('Altura: horas en total', CARD_WIDTH - PADDING, BOTTOM, sansFont(36), soft, INNER / 2);
    ctx.textAlign = 'left';
  }
}

/** One PNG per design, ready to share, copy or download. */
export async function renderCards(designs: readonly ShareDesign[], info: ShareInfo): Promise<File[]> {
  const style = readStyle();
  // Canvas falls back silently to another font if this one is not loaded yet. The text picks the
  // subsets (accents, other alphabets) that the names need.
  const text = `${JSON.stringify(designs)}${JSON.stringify(info)}`;
  await Promise.all([
    document.fonts.load(`900 40px ${style.figure}`, text),
    ...[600, 700, 800].map((weight) => document.fonts.load(`${weight} 40px ${style.sans}`, text)),
  ]);
  const files: File[] = [];
  for (const design of designs) {
    const canvas = document.createElement('canvas');
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    draw(ctx, design, info, style);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The canvas could not be exported');
    files.push(new File([blob], `mi-${info.year}-${design.id}.png`, { type: 'image/png' }));
  }
  return files;
}
