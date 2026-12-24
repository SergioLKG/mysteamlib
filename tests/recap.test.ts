import { describe, expect, it } from 'vitest';
import {
  buildRecap,
  dataUntil,
  dayLevel,
  defaultRecapYear,
  formatDay,
  listGames,
  oneIn,
  parseRecapYear,
  recapFigures,
  type YearDay,
  type YearGame,
} from '../src/lib/year/recap';

const day = (iso: string, count: number): YearDay => ({ day: iso, count, games: ['A'] });
const game = (name: string, count: number, extra: Partial<YearGame> = {}): YearGame => ({
  appid: name.charCodeAt(0),
  name,
  headerImageUrl: null,
  count,
  totalAchievements: 10,
  playtimeMinutes: 0,
  completed: false,
  ...extra,
});
const build = (days: YearDay[], games: YearGame[] = [], until: string | null = null) =>
  buildRecap({ year: 2026, days, games, rarest: null, until });

describe('defaultRecapYear', () => {
  it('keeps the previous year through January, in Madrid time', () => {
    expect(defaultRecapYear(new Date('2026-12-23T12:00:00Z'))).toBe(2026);
    expect(defaultRecapYear(new Date('2026-12-31T23:30:00Z'))).toBe(2026);
    expect(defaultRecapYear(new Date('2027-01-31T22:59:00Z'))).toBe(2026);
    expect(defaultRecapYear(new Date('2027-01-31T23:00:00Z'))).toBe(2027);
  });
});

describe('parseRecapYear', () => {
  it('only accepts four digits up to the current year', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    expect(parseRecapYear('2026', now)).toBe(2026);
    expect(parseRecapYear('2018', now)).toBe(2018);
    for (const bad of [undefined, '', '2027', '0000', '2002', '26', '2026a', '-2026']) expect(parseRecapYear(bad, now)).toBeNull();
  });
});

describe('dataUntil', () => {
  it('gives the last covered day, and null once the whole year is covered', () => {
    expect(dataUntil(2026, new Date('2026-12-23T05:00:00Z'), [])).toBe('2026-12-23');
    expect(dataUntil(2026, new Date('2027-01-02T05:00:00Z'), [])).toBeNull();
    expect(dataUntil(2025, new Date('2026-12-23T05:00:00Z'), [])).toBeNull();
  });

  it('uses the latest unlock when the last complete sync is older', () => {
    expect(dataUntil(2026, new Date('2026-10-16T03:00:00Z'), [day('2026-12-18', 1)])).toBe('2026-12-18');
  });
});

describe('dayLevel', () => {
  it('maps counts to the four steps', () => {
    expect([0, 1, 2, 4, 5, 9, 10, 33].map(dayLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('buildRecap', () => {
  it('adds up the year and finds the best day with its ties', () => {
    const r = build([day('2026-03-07', 21), day('2026-05-01', 3), day('2026-08-16', 21)]);
    expect(r).toMatchObject({ achievements: 45, activeDays: 3 });
    expect(r.bestDay).toMatchObject({ day: '2026-03-07', count: 21, ties: ['2026-08-16'] });
  });

  it('has no best day when no day passes one achievement', () => {
    expect(build([day('2026-03-07', 1)]).bestDay).toBeNull();
    expect(build([]).bestDay).toBeNull();
  });

  it('sorts completed games by hours and keeps the first game as game of the year', () => {
    const r = build(
      [day('2026-03-07', 9)],
      [
        game('A', 5),
        game('B', 3, { completed: true, playtimeMinutes: 10 }),
        game('C', 1, { completed: true, playtimeMinutes: 90 }),
      ],
    );
    expect(r.gameOfYear?.name).toBe('A');
    expect(r.completed.map((g) => g.name)).toEqual(['C', 'B']);
  });

  it('builds the calendar and leaves out the days after the data ends', () => {
    const months = build([day('2026-02-28', 2)], [], '2026-03-02').months;
    expect(months.map((m) => m.days.length)).toEqual([31, 28, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(months[1]).toMatchObject({ name: 'febrero', count: 2, activeDays: 1 });
    expect(months[1].days[27]).toEqual({ day: 28, count: 2, level: 2, games: ['A'] });
  });
});

it('formatDay does not shift the date', () => {
  expect(formatDay('2026-03-07')).toBe('7 de marzo');
});

describe('recapFigures', () => {
  it('gives the four closing figures', () => {
    const recap = build([day('2026-03-07', 21), day('2026-03-08', 1)], [game('A', 22, { completed: true })]);
    expect(recapFigures(recap)).toEqual([
      { value: 22, label: 'logros' },
      { value: 2, label: 'días con logro' },
      { value: 1, label: 'juego al 100\u00a0%' },
      { value: 21, label: 'logros el 7 de marzo' },
    ]);
  });

  it('leaves out what is zero', () => {
    expect(recapFigures(build([day('2026-03-07', 1)], [game('A', 1)]))).toEqual([
      { value: 1, label: 'logro' },
      { value: 1, label: 'día con logro' },
    ]);
  });
});

describe('oneIn', () => {
  it('turns a percentage into «1 in N», unless it is common', () => {
    expect([0.9, 1, 12.5, 33.3].map(oneIn)).toEqual([111, 100, 8, 3]);
    expect([50, 100, 0].map(oneIn)).toEqual([null, null, null]);
  });
});

describe('listGames', () => {
  it('names up to three games and counts the rest', () => {
    expect(listGames(['A', 'B', 'C'])).toBe('A, B y C');
    expect(listGames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C y 2 más');
  });
});

describe('best month and covers', () => {
  it('needs one month ahead of the others', () => {
    expect(build([day('2026-03-07', 9), day('2026-04-01', 2)]).bestMonth).toEqual({ name: 'marzo', count: 9 });
    expect(build([day('2026-03-07', 2), day('2026-04-01', 2)]).bestMonth).toBeNull();
    expect(build([day('2026-03-07', 9)]).bestMonth).toBeNull();
  });

  it('only uses games with art, and for the best day only its own', () => {
    const r = build([day('2026-03-07', 9)], [game('B', 5, { headerImageUrl: 'b.jpg' }), game('A', 4, { headerImageUrl: 'a.jpg' }), game('C', 1)]);
    expect(r.covers.map((c) => c.name)).toEqual(['B', 'A']);
    expect(r.bestDay?.covers).toEqual([{ name: 'A', url: 'a.jpg' }]);
  });
});
