import { sql } from 'drizzle-orm';
import { requireDb } from '../db/client';
import { playtimeBaselines, userGames } from '../db/schema';
import { productYear } from '../year/calendar';

/**
 * Store the minutes each game has at the user's first sync of the year. Later
 * calls only add games that appeared since, starting at 0: they were not in the
 * library when the year's count began. A failure is logged and never stops the sync.
 */
export async function capturePlaytimeBaseline(userId: string, now: Date = new Date()): Promise<void> {
  const year = productYear(now);
  try {
    await requireDb().execute(sql`
      INSERT INTO ${playtimeBaselines} (user_id, appid, year, minutes)
      SELECT ug.user_id, ug.appid, ${year}::int,
        CASE WHEN EXISTS (
          SELECT 1 FROM ${playtimeBaselines} b WHERE b.user_id = ug.user_id AND b.year = ${year}::int
        ) THEN 0 ELSE ug.playtime_minutes END
      FROM ${userGames} ug
      WHERE ug.user_id = ${userId}
      ON CONFLICT DO NOTHING
    `);
  } catch (e) {
    console.error(`[playtimeBaseline] could not store the ${year} baseline`, e);
  }
}
