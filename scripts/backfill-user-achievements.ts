// Forced achievement re-sync of one user: re-fetches every game's achievement
// list even if its unlocked count has not changed (one Steam call per game).
// Idempotent and safely re-runnable.
// Usage:
//   node --env-file=.env.local --import tsx scripts/backfill-user-achievements.ts [steamId]
//   node --env-file=.env.local --import tsx scripts/backfill-user-achievements.ts --retry-only
// `--retry-only`: only games never synced or flagged with `library_sync_error`
// (failed attempts, e.g. after the profile was private) get re-fetched.
import { eq } from 'drizzle-orm';
import { requireDb } from '../src/lib/db/client';
import { users } from '../src/lib/db/schema';
import { syncLibraryIncremental } from '../src/lib/sync/syncLibrary';

async function main() {
  const db = requireDb();

  const args = process.argv.slice(2);
  const retryOnly = args.includes('--retry-only');
  const steamIdArg = args.find((a) => a !== '--retry-only');

  const user = steamIdArg
    ? await db
        .select({ id: users.id, steamId: users.steamId })
        .from(users)
        .where(eq(users.steamId, steamIdArg))
        .limit(1)
    : await db
        .select({ id: users.id, steamId: users.steamId })
        .from(users)
        .orderBy(users.createdAt)
        .limit(1);
  if (!user[0]) throw new Error('No user found');

  const mode = retryOnly ? 'retry-only' : 'force';
  console.log(`Backfilling user_achievements for ${user[0].steamId} (${mode} library sync)...`);
  // Fixed cut-off, so games synced by this run are not picked up again.
  const startedAt = new Date();
  let done = false;
  while (!done) {
    const result = await syncLibraryIncremental(user[0].id, {
      maxGames: 50,
      refreshBefore: retryOnly ? undefined : startedAt,
      retryErrorsBefore: startedAt,
      checkCounts: false,
    });
    console.log('[backfill-user-achievements]', JSON.stringify(result));
    done = result.done;
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });