import { describe, expect, it } from 'vitest';
import { diffAchievementCounts } from '../src/lib/sync/achievementCounts';

describe('diffAchievementCounts', () => {
  it('settles games whose count matches, zero included', () => {
    const stored = [{ appid: 1, unlocked: 5 }, { appid: 2, unlocked: 0 }];
    expect(diffAchievementCounts(stored, new Map([[1, 5], [2, 0]]))).toEqual({ unchanged: [1, 2], changed: [] });
  });

  it('flags new unlocks and resets, keeping the input order', () => {
    const stored = [{ appid: 3, unlocked: 1 }, { appid: 1, unlocked: 5 }];
    expect(diffAchievementCounts(stored, new Map([[1, 4], [3, 2]]))).toEqual({ unchanged: [], changed: [3, 1] });
  });

  it('never trusts a zero over stored achievements', () => {
    expect(diffAchievementCounts([{ appid: 730, unlocked: 1 }], new Map([[730, 0]])).changed).toEqual([730]);
  });

  it('treats a game Steam did not report as changed, even with nothing stored', () => {
    expect(diffAchievementCounts([{ appid: 9, unlocked: 0 }], new Map()).changed).toEqual([9]);
  });
});
