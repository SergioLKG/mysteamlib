import { eq, isNull, sql } from 'drizzle-orm';
import { requireDb } from '../db/client';
import { users, games } from '../db/schema';
import { syncLibraryIncremental, syncUserGame, type GameSyncResult, type IncrementalSyncResult } from './syncLibrary';
import { syncMetadata, type SyncMetadataResult } from './syncMetadata';

export interface BatchConfig {
  maxUsers?: number;
  maxAchievementGames?: number;
  maxMetadataApps?: number;
}

export interface DailySyncUserResult {
  user: string;
  library: IncrementalSyncResult | null;
  error?: string;
}

export interface DailySyncSummary {
  ok: true;
  users: number;
  results: DailySyncUserResult[];
}

export type MetadataSyncSummary = { ok: true } & SyncMetadataResult;

export interface RefreshGameResult {
  metadataResult: SyncMetadataResult;
  /** `null` when the user does not own the game. */
  libraryResult: GameSyncResult | null;
}

const DEFAULT_CONFIG: Required<BatchConfig> = {
  maxUsers: 5,
  maxAchievementGames: 40,
  maxMetadataApps: 25,
};

// Slightly under a day: with exactly 24 h, games synced a few minutes into
// yesterday's run would not be stale yet at the same hour today.
const CRON_REFRESH_OLDER_THAN_MS = 20 * 60 * 60 * 1000;

/**
 * Daily cron entry point: sync library (owned games + achievements) for a
 * bounded number of users, then queue metadata work for any new games.
 * Idempotent and resumable per-game via `library_synced_at`. Runs one chunk
 * per user in REFRESH mode: every stale game is checked in bulk and up to
 * `maxAchievementGames` that changed are re-pulled; the rest wait for the next run.
 */
export async function runDailySync(cfg: BatchConfig = {}): Promise<DailySyncSummary> {
  const db = requireDb();
  const config: Required<BatchConfig> = { ...DEFAULT_CONFIG, ...cfg };

  const activeUsers = await db
    .select({ id: users.id, steamId: users.steamId })
    .from(users)
    // Least recently attempted first (never attempted = first) so every user
    // rotates through the daily cap, even those whose sync never reaches `done`
    // (huge or private libraries). `last_synced_at` is not used here: it is only
    // stamped on completion and feeds the first-load gate and the /platino refresh.
    .orderBy(sql`${users.lastCronAttemptAt} asc nulls first`, users.id)
    .limit(config.maxUsers);

  const results: DailySyncUserResult[] = [];

  for (const u of activeUsers) {
    try {
      const library = await syncLibraryIncremental(u.id, {
        maxGames: config.maxAchievementGames,
        refreshBefore: new Date(Date.now() - CRON_REFRESH_OLDER_THAN_MS),
      });
      const metadataAppids = library.needsMetadata.slice(0, config.maxMetadataApps);
      if (metadataAppids.length > 0) {
        await syncMetadata(metadataAppids, { force: false });
      }
      results.push({ user: u.steamId, library });
    } catch (e) {
      console.error(`Daily sync failed for user ${u.steamId}`, e);
      results.push({ user: u.steamId, library: null, error: (e as Error).message });
    }
    await db.update(users).set({ lastCronAttemptAt: new Date() }).where(eq(users.id, u.id));
  }

  const summary: DailySyncSummary = { ok: true, users: activeUsers.length, results };
  console.log('[sync-library]', JSON.stringify(summary));
  return summary;
}

/**
 * Metadata cron entry point: refresh metadata (Store, schema, HLTB) for a
 * bounded set of games that are stale (missing or old `metadata_synced_at`).
 */
export async function runMetadataSync(cfg: BatchConfig = {}): Promise<MetadataSyncSummary> {
  const db = requireDb();
  const config: Required<BatchConfig> = { ...DEFAULT_CONFIG, ...cfg };

  const ids = await db
    .select({ appid: games.appid })
    .from(games)
    .where(isNull(games.metadataSyncedAt))
    .limit(config.maxMetadataApps);

  const appids = ids.map((g) => g.appid);
  const result = await syncMetadata(appids, { force: false });
  const summary: MetadataSyncSummary = { ok: true, ...result };
  console.log('[sync-metadata]', JSON.stringify(summary));
  return summary;
}

/**
 * Single-game manual refresh used by `api/games/[appid]/refresh.ts`.
 * Re-syncs metadata (Store, schema, HLTB) and this user's achievement
 * progress for one game, without re-running the whole library.
 */
export async function refreshGame(
  userId: string,
  appid: number,
): Promise<RefreshGameResult> {
  const metadataResult = await syncMetadata([appid], { force: true });
  const libraryResult = await syncUserGame(userId, appid);
  return { metadataResult, libraryResult };
}

export type { GameSyncResult, SyncMetadataResult };
