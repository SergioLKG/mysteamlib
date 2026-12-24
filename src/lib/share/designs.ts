// What each image to share says, chosen from the real figures of the year. Pure: the drawing is in card.ts.
import { spineHeights } from '../ui/shelf';
import { buildMosaic, MOSAIC_COLUMNS, MOSAIC_ROWS, type MosaicHalf } from '../year/mosaic';
import { formatDay, formatPercent, listGames, oneIn, recapFigures, type RecapFigure, type YearRecap } from '../year/recap';

export interface ShareHalf {
  months: MosaicHalf['months'];
  /** One character per square, week by week from Monday: level 0..4, or a space for no day. */
  grid: string;
}

export type ShareDesign = { title: string; alt: string } & (
  | { id: 'summary'; figures: RecapFigure[]; gameOfYear: string | null }
  | { id: 'mosaic'; activeDays: number; halves: ShareHalf[]; note: string }
  | { id: 'best-day'; date: string; count: number; games: string }
  | { id: 'rarest'; percent: string; oneIn: number | null; name: string; game: string | null }
  | { id: 'completed'; count: number; names: string[]; more: number; spines: number[] }
);

/** More spines than this are too thin in the image. */
const MAX_SPINES = 32;
const MAX_NAMES = 4;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;

function encodeHalf({ months, cells }: MosaicHalf): ShareHalf {
  const grid = Array<string>(MOSAIC_COLUMNS * MOSAIC_ROWS).fill(' ');
  for (const c of cells) grid[c.x * MOSAIC_ROWS + c.y] = String(c.level);
  return { months, grid: grid.join('') };
}

/** The images this year can fill, best first. A design without its data is left out. */
export function buildDesigns(recap: YearRecap, until: string | null): ShareDesign[] {
  const { year, activeDays, bestDay, bestMonth, rarest, completed, gameOfYear, months } = recap;
  const figures = recapFigures(recap);
  const designs: ShareDesign[] = [
    {
      id: 'summary',
      title: 'Resumen',
      alt: `Mi ${year}: ${listGames(figures.slice(0, 3).map((f) => `${f.value} ${f.label}`))}.`,
      figures,
      gameOfYear: gameOfYear?.name ?? null,
    },
    {
      id: 'mosaic',
      title: 'Mis días',
      alt: `Mosaico de ${year}: ${plural(activeDays, 'día con logro', 'días con logro')}.`,
      activeDays,
      halves: buildMosaic(year, months).map(encodeHalf),
      note: bestMonth ? `Mejor mes: ${bestMonth.name}, ${plural(bestMonth.count, 'logro', 'logros')}` : until ? `Hasta el ${formatDay(until)}` : '',
    },
  ];
  if (bestDay) {
    const date = formatDay(bestDay.day);
    const games = listGames(bestDay.games);
    designs.push({
      id: 'best-day',
      title: 'Mejor día',
      alt: `Mi mejor día de ${year}: ${date}, ${bestDay.count} logros en ${games}.`,
      date,
      count: bestDay.count,
      games,
    });
  }
  if (rarest) {
    const percent = formatPercent(rarest.percent);
    const n = oneIn(rarest.percent);
    designs.push({
      id: 'rarest',
      title: 'Más raro',
      alt: `Mi logro más raro de ${year}: ${rarest.name ? `${rarest.name}, en ` : 'en '}${rarest.game}. Lo tiene el ${percent} de los jugadores.`,
      percent,
      oneIn: n,
      name: rarest.name ?? rarest.game,
      game: rarest.name ? rarest.game : null,
    });
  }
  if (completed.length > 0) {
    const names = completed.slice(0, MAX_NAMES).map((g) => g.name);
    designs.push({
      id: 'completed',
      title: 'Terminados',
      alt: `${plural(completed.length, 'juego', 'juegos')} al 100\u00a0% en ${year}: ${listGames(completed.map((g) => g.name))}.`,
      count: completed.length,
      names,
      more: completed.length - names.length,
      spines: spineHeights(
        completed.map((g) => ({ id: g.appid, name: g.name, hours: g.playtimeMinutes / 60, state: 'done' as const })),
      ).slice(0, MAX_SPINES),
    });
  }
  return designs;
}
