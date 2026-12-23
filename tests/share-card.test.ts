import { describe, expect, it } from 'vitest';
import { fitText } from '../src/lib/share/card';

describe('fitText', () => {
  const measure = (s: string) => [...s].length;

  it('keeps what fits and cuts the rest with an ellipsis', () => {
    expect(fitText('PEAK', 4, measure)).toBe('PEAK');
    expect(fitText('Hollow Knight', 8, measure)).toBe('Hollow…');
  });

  it('never splits an emoji and always ends', () => {
    expect(fitText('🎮🎮🎮', 2, measure)).toBe('🎮…');
    expect(fitText('abc', 0, measure)).toBe('…');
  });
});
