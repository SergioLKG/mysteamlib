import { describe, expect, it } from 'vitest';
import { productDay, productYear } from '../src/lib/year/calendar';

describe('productYear', () => {
  it('changes year at midnight in Madrid, not in UTC', () => {
    expect(productYear(new Date('2026-12-31T22:59:59Z'))).toBe(2026);
    expect(productYear(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });
});

describe('productDay', () => {
  it('changes day at midnight in Madrid, in winter and in summer', () => {
    expect(productDay(new Date('2026-12-24T22:59:59Z'))).toBe('2026-12-24');
    expect(productDay(new Date('2026-12-24T23:00:00Z'))).toBe('2026-12-25');
    expect(productDay(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02');
  });
});
