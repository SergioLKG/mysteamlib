import { describe, expect, it } from 'vitest';
import { buildMosaic, MOSAIC_COLUMNS, MOSAIC_ROWS } from '../src/lib/year/mosaic';
import { buildRecap } from '../src/lib/year/recap';

const mosaic = (year: number, until: string | null = null) =>
  buildMosaic(year, buildRecap({ year, days: [], games: [], rarest: null, until }).months);

describe('buildMosaic', () => {
  it('puts each day on its weekday and week', () => {
    const [first, second] = mosaic(2026);
    // 1 January 2026 is a Thursday, the 5th a Monday; 1 July is a Wednesday.
    expect(first.cells[0]).toMatchObject({ x: 0, y: 3, month: 0, day: 1 });
    expect(first.cells[4]).toMatchObject({ x: 1, y: 0, month: 0, day: 5 });
    expect(second.cells[0]).toMatchObject({ x: 0, y: 2, month: 6, day: 1 });
    expect(first.months[1]).toEqual({ name: 'febrero', x: 5 });
  });

  it('always fits its grid, with one square per day', () => {
    for (let year = 2003; year <= 2040; year++) {
      const cells = mosaic(year).flatMap((h) => h.cells);
      expect(cells.length).toBe(new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365);
      expect(cells.every((c) => c.x < MOSAIC_COLUMNS && c.y < MOSAIC_ROWS)).toBe(true);
    }
  });

  it('leaves out the days after the data ends', () => {
    expect(mosaic(2026, '2026-03-02').map((h) => h.cells.length)).toEqual([61, 0]);
  });
});
