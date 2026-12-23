import { describe, expect, it } from 'vitest';
import { productYear } from '../src/lib/year/calendar';

describe('productYear', () => {
  it('changes year at midnight in Madrid, not in UTC', () => {
    expect(productYear(new Date('2026-12-31T22:59:59Z'))).toBe(2026);
    expect(productYear(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });
});
