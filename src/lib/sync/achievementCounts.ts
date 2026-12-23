// Pure logic of the bulk achievement check. No DB or network imports: tests import it.

export interface StoredCount {
  appid: number;
  /** Unlocked achievements we have stored. */
  unlocked: number;
}

/**
 * Split games by whether Steam's unlocked count matches ours. A game Steam did
 * not report is treated as changed: unknown never counts as "nothing new". A
 * zero against a stored count is also a change, because Steam reports hidden
 * achievements as zero and only the per-game call can tell the difference.
 * Keeps the input order.
 */
export function diffAchievementCounts(
  stored: readonly StoredCount[],
  steamCounts: ReadonlyMap<number, number>,
): { unchanged: number[]; changed: number[] } {
  const unchanged: number[] = [];
  const changed: number[] = [];
  for (const g of stored) {
    (steamCounts.get(g.appid) === g.unlocked ? unchanged : changed).push(g.appid);
  }
  return { unchanged, changed };
}
