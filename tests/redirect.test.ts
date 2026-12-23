import { describe, expect, it } from 'vitest';
import { safeNext } from '../src/lib/auth/redirect';

describe('safeNext', () => {
  it('accepts the allowlisted pages and any recap year', () => {
    for (const path of ['/dashboard', '/platino', '/resumen', '/resumen/2026']) expect(safeNext(path)).toBe(path);
  });

  it('rejects everything else', () => {
    const bad = [
      null,
      '',
      '//evil.com',
      'https://evil.com/resumen/2026',
      '/resumen/2026/../../api',
      '/resumen/20261',
      '/resumen/2026\n',
      '/resumen/2026?x=1',
      '/sync',
    ];
    for (const value of bad) expect(safeNext(value)).toBeNull();
  });
});
