// Layout of the year mosaic: one square per day, one column per week (Monday on top), split into two
// halves so it fits a 320 px screen. Shared by the page and the image. No DOM imports.
import type { MapMonth } from './recap';

export interface MosaicCell {
  /** Column (week) and row (0 = Monday). */
  x: number;
  y: number;
  /** 0 = nothing, 1..4. */
  level: number;
  /** 0-based index in `months`, and day of that month. */
  month: number;
  day: number;
}

export interface MosaicHalf {
  months: Array<{ name: string; x: number }>;
  cells: MosaicCell[];
}

export const MOSAIC_ROWS = 7;
/** Weeks a half can touch: 184 days starting on a Sunday. */
export const MOSAIC_COLUMNS = 28;
const HALF_MONTHS = 6;

/** `months` are the twelve of the year; days without data are missing, not empty. */
export function buildMosaic(year: number, months: readonly MapMonth[]): MosaicHalf[] {
  return [0, HALF_MONTHS].map((from) => {
    const start = Date.UTC(year, from, 1);
    const offset = (new Date(start).getUTCDay() + 6) % 7;
    const position = (month: number, day: number) => offset + (Date.UTC(year, month, day) - start) / 86_400_000;
    const half = months.slice(from, from + HALF_MONTHS);
    return {
      // The label sits on the first full week, so it never reads as part of the month before.
      months: half.map((m, i) => ({ name: m.name, x: Math.ceil(position(from + i, 1) / MOSAIC_ROWS) })),
      cells: half.flatMap((m, i) =>
        m.days.map((d) => {
          const at = position(from + i, d.day);
          return { x: Math.floor(at / MOSAIC_ROWS), y: at % MOSAIC_ROWS, level: d.level, month: from + i, day: d.day };
        }),
      ),
    };
  });
}
