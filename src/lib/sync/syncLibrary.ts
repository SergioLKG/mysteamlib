import { and, eq, inArray, isNotNull, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { requireDb } from '../db/client';
import { achievements, games, users, userAchievements, userGames } from '../db/schema';
import {
  getOwnedGames,
  getPlayerAchievements,
  getTopAchievementsForGames,
  TOP_ACHIEVEMENTS_MAX_APPS,
  type OwnedGame,
} from '../steam/webApi';
import './steamBudget';
import { diffAchievementCounts } from './achievementCounts';
import { capturePlaytimeBaseline } from './playtimeBaseline';
import { capturePlaytimeDay } from './playtimeDay';
import { RateLimiter } from './rateLimiter';
import { fetchProfileExtras } from './profileExtras';

/** Outcome of re-syncing one game: exactly one of the two is 1. */
export interface GameSyncResult {
  achievementSynced: number;
  skipped: number;
}

/** Rows per INSERT when upserting the owned games. */
const UPSERT_CHUNK = 500;
/**
 * A failed game is retried once its last attempt is this old. Without the wait,
 * a game Steam always refuses (403) would stay pending and no sync would finish.
 */
const RETRY_ERRORS_AFTER_MS = 6 * 60 * 60 * 1000;

const steamLimiter = new RateLimiter(400); // ~2.5 requests/s for the achievements loop

interface OwnedGameLike {
  appid: number;
  name?: string | null;
  has_community_visible_stats?: boolean;
}

/**
 * Sync one game's achievement progress for a user: marks it synced if the game
 * has no visible stats, otherwise pulls GetPlayerAchievements, upserts the
 * schema into the shared catalog (idempotent) and stores the user's unlock
 * state. Used by the incremental batched sync and by the single-game refresh.
 */
async function syncOneGame(
  user: { id: string; steamId: string },
  g: OwnedGameLike,
): Promise<GameSyncResult> {
  const db = requireDb();
  const appid = g.appid;

  // No visible stats → nothing to sync per-game; mark done and move on.
  if (!g.has_community_visible_stats) {
    await db
      .update(userGames)
      .set({ librarySyncedAt: new Date(), librarySyncError: null })
      .where(and(eq(userGames.userId, user.id), eq(userGames.appid, appid)));
    return { achievementSynced: 1, skipped: 0 };
  }

  let attemptError: string | null = null;
  await steamLimiter.next();
  const res = await getPlayerAchievements(user.steamId, appid).catch((e) => {
    // Steam can return 403 for games where the user has no stats (e.g. never
    // played) or while the profile is private. Don't let one failing game
    // poison the run: log it and record the error so the next sync retries it.
    attemptError = (e as Error).message;
    console.warn(`[syncLibrary] GetPlayerAchievements failed for appid=${appid} (${user.steamId}); marking for retry. ${attemptError}`);
    return null;
  });
  if (!res?.playerstats?.success) {
    attemptError ??= 'GetPlayerAchievements: no playerstats';
    await db
      .update(userGames)
      .set({ librarySyncedAt: new Date(), librarySyncError: attemptError.slice(0, 300) })
      .where(and(eq(userGames.userId, user.id), eq(userGames.appid, appid)));
    return { achievementSynced: 0, skipped: 1 };
  }

  const ach = res.playerstats.achievements ?? [];
  const unlockedCount = ach.filter((a) => a.achieved === 1).length;

  // Fase 3 (owner decision 09 sep 2026): populate per-user achievement state.
  // GetPlayerAchievements returns the full schema list with the achieved flag,
  // so we upsert each row into the shared catalog (idempotent via the
  // (appid, api_name) unique index — self-heals games whose metadata sync
  // hasn't run yet).
  // Fase 9 (decision A8): user_achievements stores ONLY unlocked achievements
  // (~10 % of the rows). "Locked" is derived as catalog minus unlocked, which is
  // what the rarity query already does (no row = not unlocked).
  const withApiName = ach.filter((a) => a.apiname);

  if (withApiName.length) {
    await db
      .insert(achievements)
      .values(
        withApiName.map((a) => ({
          appid,
          apiName: a.apiname as string,
          displayName: a.name,
        })),
      )
      .onConflictDoNothing();

    const catalog = await db
      .select({ id: achievements.id, apiName: achievements.apiName })
      .from(achievements)
      .where(eq(achievements.appid, appid));
    const catalogByApi = new Map(catalog.map((c) => [c.apiName, c.id]));

    const unlockRows = withApiName
      .filter((a) => a.achieved === 1 && catalogByApi.has(a.apiname as string))
      .map((a) => ({
        userId: user.id,
        achievementId: catalogByApi.get(a.apiname as string) as string,
        unlocked: true,
        unlockedAt: a.unlocktime ? new Date(a.unlocktime * 1000) : null,
      }));

    if (unlockRows.length) {
      await db
        .insert(userAchievements)
        .values(unlockRows)
        .onConflictDoUpdate({
          target: [userAchievements.userId, userAchievements.achievementId],
          set: { unlockedAt: sql`excluded.unlocked_at` },
        });
    }

    // Drop rows that are no longer unlocked (e.g. the user reset their stats).
    await db.delete(userAchievements).where(
      and(
        eq(userAchievements.userId, user.id),
        sql`${userAchievements.achievementId} IN (SELECT id FROM achievements WHERE appid = ${appid})`,
        unlockRows.length
          ? notInArray(
              userAchievements.achievementId,
              unlockRows.map((r) => r.achievementId),
            )
          : undefined,
      ),
    );
  }

  await db
    .update(userGames)
    .set({ achievementsUnlocked: unlockedCount, librarySyncedAt: new Date(), librarySyncError: null })
    .where(and(eq(userGames.userId, user.id), eq(userGames.appid, appid)));

  return { achievementSynced: 1, skipped: 0 };
}

async function getSyncUser(userId: string): Promise<{ id: string; steamId: string }> {
  const [user] = await requireDb()
    .select({ id: users.id, steamId: users.steamId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw new Error(`User not found: ${userId}`);
  return user;
}

/** Re-sync one owned game's achievements. `null` if the user does not have it. */
export async function syncUserGame(userId: string, appid: number): Promise<GameSyncResult | null> {
  const user = await getSyncUser(userId);
  const [row] = await requireDb()
    .select({ hasStats: games.hasAchievements })
    .from(userGames)
    .innerJoin(games, eq(games.appid, userGames.appid))
    .where(and(eq(userGames.userId, userId), eq(userGames.appid, appid)))
    .limit(1);
  if (!row) return null;
  return syncOneGame(user, { appid, has_community_visible_stats: row.hasStats });
}

/**
 * Upsert the owned games in bulk (catalog stub + per-user playtime) and return
 * the appids that are new to the catalog. Leaves `library_sync_error` alone: a
 * playtime refresh says nothing about whether the achievements were read.
 */
async function upsertOwnedGames(userId: string, owned: OwnedGame[]): Promise<number[]> {
  const db = requireDb();
  // ON CONFLICT cannot touch the same row twice in one statement.
  const unique = [...new Map(owned.map((g) => [g.appid, g])).values()];
  const newAppids: number[] = [];

  for (let i = 0; i < unique.length; i += UPSERT_CHUNK) {
    const chunk = unique.slice(i, i + UPSERT_CHUNK);

    const inserted = await db
      .insert(games)
      .values(
        chunk.map((g) => ({
          appid: g.appid,
          name: g.name ?? String(g.appid),
          hasAchievements: !!g.has_community_visible_stats,
        })),
      )
      .onConflictDoNothing()
      .returning({ appid: games.appid });
    newAppids.push(...inserted.map((r) => r.appid));

    await db
      .insert(userGames)
      .values(
        chunk.map((g) => ({
          userId,
          appid: g.appid,
          playtimeMinutes: g.playtime_forever,
          playtime2weeksMinutes: g.playtime_2weeks ?? null,
          lastPlayedAt: g.rtime_last_played ? new Date(g.rtime_last_played * 1000) : null,
        })),
      )
      .onConflictDoUpdate({
        target: [userGames.userId, userGames.appid],
        set: {
          playtimeMinutes: sql`excluded.playtime_minutes`,
          playtime2weeksMinutes: sql`excluded.playtime_2weeks_minutes`,
          // Steam omits rtime_last_played for some profiles: keep what we had.
          lastPlayedAt: sql`coalesce(excluded.last_played_at, ${userGames.lastPlayedAt})`,
        },
      });
  }
  return newAppids;
}

/**
 * Unlocked achievements per game, 100 games per Steam call. A game missing from
 * the map is unknown. The endpoint is not in Valve's official docs, so a failure
 * only means the remaining games go through GetPlayerAchievements one by one.
 */
async function fetchUnlockedCounts(steamId: string, appids: number[]): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  for (let i = 0; i < appids.length; i += TOP_ACHIEVEMENTS_MAX_APPS) {
    try {
      await steamLimiter.next();
      const res = await getTopAchievementsForGames(steamId, appids.slice(i, i + TOP_ACHIEVEMENTS_MAX_APPS));
      for (const g of res.response?.games ?? []) counts.set(g.appid, g.achievements?.length ?? 0);
    } catch (e) {
      console.warn(`[syncLibrary] batch achievement counts failed for ${steamId}; falling back to per-game calls. ${(e as Error).message}`);
      break;
    }
  }
  return counts;
}

async function markSynced(userId: string, appids: number[]): Promise<void> {
  if (appids.length === 0) return;
  await requireDb()
    .update(userGames)
    .set({ librarySyncedAt: new Date(), librarySyncError: null })
    .where(and(eq(userGames.userId, userId), inArray(userGames.appid, appids)));
}

/** A library synced longer ago than this is pulled again when its owner asks for it. */
export const REFRESH_OLDER_THAN_MS = 6 * 60 * 60 * 1000;

export interface IncrementalSyncOptions {
  /** Max per-game achievement calls in this chunk (default 12). */
  maxGames?: number;
  /** Refresh mode: also re-check games last synced before this date. */
  refreshBefore?: Date;
  /** Retry failed games whose last attempt is before this date (default: 6 h ago). */
  retryErrorsBefore?: Date;
  /** `false` re-pulls every pending game even if its unlocked count has not changed. */
  checkCounts?: boolean;
}

export interface IncrementalSyncResult {
  /** The library is fully up to date (no pending games left this round). */
  done: boolean;
  /** How many games were pending at the start of this chunk. */
  totalPending: number;
  /** How many pending games were settled in this chunk. */
  processed: number;
  /** Games still pending after this chunk. */
  remainingPending: number;
  /** Appids new to the catalog discovered by the owned-games fetch. */
  needsMetadata: number[];
}

function pendingCondition(userId: string, retryErrorsBefore: Date, refreshBefore?: Date): SQL | undefined {
  return and(
    eq(userGames.userId, userId),
    or(
      isNull(userGames.librarySyncedAt),
      and(isNotNull(userGames.librarySyncError), lt(userGames.librarySyncedAt, retryErrorsBefore)),
      refreshBefore ? lt(userGames.librarySyncedAt, refreshBefore) : undefined,
    ),
  );
}

/**
 * Incremental, serverless-safe sync for one user.
 *
 * Runs one bounded chunk and returns how much work remains, so a client (the
 * first-load pasarela or an on-demand refresh) can keep calling it until `done`.
 * Resumable: pending games are those with `library_synced_at` NULL, an error old
 * enough to retry or, in refresh mode, a last sync before `refreshBefore`.
 *
 * Pending games are first compared in bulk with Steam's unlocked counts. Those
 * that did not change are settled right away; only the rest (at most `maxGames`
 * per chunk) cost one GetPlayerAchievements call each, which is the only source
 * of unlock dates. Known limit: losing one achievement and gaining another
 * between two syncs leaves the count equal and goes unnoticed.
 */
export async function syncLibraryIncremental(
  userId: string,
  opts: IncrementalSyncOptions = {},
): Promise<IncrementalSyncResult> {
  const db = requireDb();
  const { maxGames = 12, refreshBefore, checkCounts = true } = opts;
  const retryErrorsBefore = opts.retryErrorsBefore ?? new Date(Date.now() - RETRY_ERRORS_AFTER_MS);

  const user = await getSyncUser(userId);

  // One API call per chunk keeps playtime and ownership fresh.
  const owned = await getOwnedGames(user.steamId, { includePlayedFreeGames: true });
  const ownedGames = owned.response.games ?? [];
  const needsMetadata = await upsertOwnedGames(user.id, ownedGames);
  // A private profile answers with no games: the stored minutes may be months
  // old, and a baseline taken from them would be wrong for the whole year.
  if (ownedGames.length > 0) {
    await capturePlaytimeBaseline(user.id);
    await capturePlaytimeDay(user.id);
  }

  const pending = await db
    .select({
      appid: userGames.appid,
      hasStats: games.hasAchievements,
      unlocked: userGames.achievementsUnlocked,
    })
    .from(userGames)
    .innerJoin(games, eq(games.appid, userGames.appid))
    .where(pendingCondition(user.id, retryErrorsBefore, refreshBefore))
    // Least recently synced first (never synced = first) so a capped run
    // rotates through the library instead of re-pulling the lowest appids.
    .orderBy(sql`${userGames.librarySyncedAt} asc nulls first`, userGames.appid);

  const withStats = pending.filter((g) => g.hasStats);
  const counts = checkCounts
    ? await fetchUnlockedCounts(user.steamId, withStats.map((g) => g.appid))
    : new Map<number, number>();
  const { unchanged, changed } = diffAchievementCounts(withStats, counts);

  const settled = [...pending.filter((g) => !g.hasStats).map((g) => g.appid), ...unchanged];
  await markSynced(user.id, settled);

  const batch = changed.slice(0, maxGames);
  for (const appid of batch) {
    await syncOneGame(user, { appid, has_community_visible_stats: true });
  }

  const processed = settled.length + batch.length;
  const remaining = pending.length - processed;
  const done = remaining === 0;
  if (done) {
    // Once per completed sync (2 Steam calls); a failed fetch keeps the stored values.
    const extras = await fetchProfileExtras(user.steamId);
    await db.update(users).set({ lastSyncedAt: new Date(), ...extras }).where(eq(users.id, userId));
  }

  console.log(
    `[syncLibraryIncremental] user=${user.steamId} mode=${refreshBefore ? 'refresh' : 'fill'} unchanged=${settled.length} fetched=${batch.length} totalPending=${pending.length} remaining=${remaining} done=${done} newMeta=${needsMetadata.length}`,
  );
  return { done, totalPending: pending.length, processed, remainingPending: remaining, needsMetadata };
}
