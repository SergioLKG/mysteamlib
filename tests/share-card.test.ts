import { describe, expect, it } from 'vitest';
import { fitText, wrapText } from '../src/lib/share/card';
import { buildDesigns } from '../src/lib/share/designs';
import { buildRecap, type YearGame } from '../src/lib/year/recap';

const measure = (s: string) => [...s].length;

describe('fitText', () => {
  it('keeps what fits and cuts the rest with an ellipsis', () => {
    expect(fitText('PEAK', 4, measure)).toBe('PEAK');
    expect(fitText('Hollow Knight', 8, measure)).toBe('Hollow…');
  });

  it('never splits an emoji and always ends', () => {
    expect(fitText('🎮🎮🎮', 2, measure)).toBe('🎮…');
    expect(fitText('abc', 0, measure)).toBe('…');
  });
});

describe('wrapText', () => {
  it('breaks by words and marks what did not fit', () => {
    expect(wrapText('Fields of Mistria', 9, 2, measure)).toEqual(['Fields of', 'Mistria']);
    expect(wrapText('uno dos tres cuatro', 7, 2, measure)).toEqual(['uno dos', 'tres c…']);
    expect(wrapText('Supercalifragilístico', 8, 2, measure)).toEqual(['Superca…']);
    expect(wrapText('', 8, 2, measure)).toEqual([]);
  });
});

describe('buildDesigns', () => {
  const game: YearGame = {
    appid: 1, name: 'A', headerImageUrl: null, count: 9, totalAchievements: 9, playtimeMinutes: 60, completed: true,
  };
  const ids = (input: Partial<Parameters<typeof buildRecap>[0]>) =>
    buildDesigns(buildRecap({ year: 2026, days: [], games: [], rarest: null, until: null, ...input }), null).map((d) => d.id);

  it('leaves out the images without data', () => {
    expect(ids({ days: [{ day: '2026-03-07', count: 1, games: ['A'] }] })).toEqual(['summary', 'mosaic']);
    expect(
      ids({
        days: [{ day: '2026-03-07', count: 9, games: ['A'] }],
        games: [game],
        rarest: { name: null, game: 'A', headerImageUrl: null, percent: 0.9 },
      }),
    ).toEqual(['summary', 'mosaic', 'best-day', 'rarest', 'completed']);
  });

  it('keeps every day of the year in the mosaic', () => {
    const mosaic = buildDesigns(buildRecap({ year: 2026, days: [], games: [], rarest: null, until: null }), null)[1];
    expect(mosaic.id === 'mosaic' && mosaic.halves.map((h) => h.grid.replaceAll(' ', '').length)).toEqual([181, 184]);
  });
});
