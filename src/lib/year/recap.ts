// Pure logic behind the yearly recap (docs/features/tu-ano.md). No DB, DOM or Astro imports.
import { productDay, productYear } from './calendar';

export interface YearDay {
  /** ISO date in the product's time zone. */
  day: string;
  count: number;
  /** Games with an achievement that day. */
  games: string[];
}

export interface YearGame {
  appid: number;
  name: string;
  headerImageUrl: string | null;
  /** Achievements unlocked in the year. */
  count: number;
  totalAchievements: number;
  /** All-time playtime: Steam gives no hours per year. */
  playtimeMinutes: number;
  /** Has every achievement and the last one fell in the year. */
  completed: boolean;
}

export interface RarestAchievement {
  /** `null` when the catalog has no name for it. */
  name: string | null;
  game: string;
  headerImageUrl: string | null;
  /** Percent of the game's players that have it. */
  percent: number;
}

export interface BestDay extends YearDay {
  /** Other days with the same count. */
  ties: string[];
}

export interface MapDay {
  day: number;
  count: number;
  /** 0 = nothing, 1..4 = index in `DAY_LEVELS` + 1. */
  level: number;
}

export interface MapMonth {
  /** «marzo» */
  name: string;
  count: number;
  activeDays: number;
  /** Days after the end of the data are left out: they are unknown, not empty. */
  days: MapDay[];
}

export interface YearRecap {
  year: number;
  achievements: number;
  games: number;
  activeDays: number;
  bestDay: BestDay | null;
  rarest: RarestAchievement | null;
  /** Most played first. */
  completed: YearGame[];
  gameOfYear: YearGame | null;
  months: MapMonth[];
}

/** Steam's launch year: nothing can be older. */
export const FIRST_YEAR = 2003;
/** During these first months of a year the default recap is still the previous one. */
export const PREVIOUS_YEAR_MONTHS = 1;
/** Fewest achievements in one day for each step of the day map. */
export const DAY_LEVELS = [1, 2, 5, 10] as const;
/** A "best day" with fewer achievements says nothing. */
export const BEST_DAY_MIN = 2;

export function defaultRecapYear(now: Date = new Date()): number {
  const month = Number(productDay(now).slice(5, 7));
  return month <= PREVIOUS_YEAR_MONTHS ? productYear(now) - 1 : productYear(now);
}

/** Year of a `/resumen/<year>` URL; `null` if it is not a year that has started. */
export function parseRecapYear(value: string | undefined, now: Date = new Date()): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= FIRST_YEAR && year <= productYear(now) ? year : null;
}

export function dayLevel(count: number): number {
  return DAY_LEVELS.filter((min) => count >= min).length;
}

const dayFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' });

/** «7 de marzo» */
export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/**
 * Last day the data covers when it stops before the end of the year, else `null`.
 * The latest unlock counts too: `last_synced_at` only moves when a sync completes.
 */
export function dataUntil(year: number, lastSyncedAt: Date | null, days: readonly YearDay[]): string | null {
  const synced = lastSyncedAt ? productDay(lastSyncedAt) : '';
  const unlocked = days.at(-1)?.day ?? '';
  const until = synced > unlocked ? synced : unlocked;
  return until && until < `${year}-12-31` ? until : null;
}

function buildMonths(year: number, days: readonly YearDay[], until: string | null): MapMonth[] {
  const counts = new Map(days.map((d) => [d.day, d.count]));
  return Array.from({ length: 12 }, (_, m) => {
    const length = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    const cells: MapDay[] = [];
    for (let day = 1; day <= length; day++) {
      const iso = `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (until && iso > until) break;
      const count = counts.get(iso) ?? 0;
      cells.push({ day, count, level: dayLevel(count) });
    }
    return {
      name: monthFormat.format(new Date(Date.UTC(year, m, 1))),
      count: cells.reduce((sum, c) => sum + c.count, 0),
      activeDays: cells.filter((c) => c.count > 0).length,
      days: cells,
    };
  });
}

function findBestDay(days: readonly YearDay[]): BestDay | null {
  const peak = Math.max(0, ...days.map((d) => d.count));
  if (peak < BEST_DAY_MIN) return null;
  const [first, ...rest] = days.filter((d) => d.count === peak);
  return { ...first, ties: rest.map((d) => d.day) };
}

export interface RecapFigure {
  value: number;
  label: string;
}

/** The figures of the closing card and of the shared image. Zeros are left out. */
export function recapFigures(recap: YearRecap): RecapFigure[] {
  const { achievements, activeDays, completed, bestDay } = recap;
  const done = completed.length;
  const figures: RecapFigure[] = [
    { value: achievements, label: achievements === 1 ? 'logro' : 'logros' },
    { value: activeDays, label: activeDays === 1 ? 'día con logro' : 'días con logro' },
    { value: done, label: done === 1 ? 'juego al 100\u00a0%' : 'juegos al 100\u00a0%' },
    { value: bestDay?.count ?? 0, label: bestDay ? `logros el ${formatDay(bestDay.day)}` : '' },
  ];
  return figures.filter((f) => f.value > 0);
}

/** `days` in date order; `games` with the most achievements first. */
export function buildRecap(input: {
  year: number;
  days: readonly YearDay[];
  games: readonly YearGame[];
  rarest: RarestAchievement | null;
  until: string | null;
}): YearRecap {
  const { year, days, games, rarest, until } = input;
  return {
    year,
    achievements: days.reduce((sum, d) => sum + d.count, 0),
    games: games.length,
    activeDays: days.length,
    bestDay: findBestDay(days),
    rarest,
    completed: games.filter((g) => g.completed).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes),
    gameOfYear: games[0] ?? null,
    months: buildMonths(year, days, until),
  };
}
