import { sql } from 'drizzle-orm';
import { requireDb } from '../db/client';
import { playtimeDays, userGames } from '../db/schema';
import { productDay } from '../year/calendar';

/**
 * Store the user's total minutes at the first sync of the day; later syncs of
 * the same day change nothing. A total of 0 is not stored: Steam also answers 0
 * when the playtime is hidden. A failure is logged and never stops the sync.
 */
export async function capturePlaytimeDay(userId: string, now: Date = new Date()): Promise<void> {
  const day = productDay(now);
  try {
    await requireDb().execute(sql`
      INSERT INTO ${playtimeDays} (user_id, day, total_minutes)
      SELECT ${userId}::uuid, ${day}::date, sum(ug.playtime_minutes)::int
      FROM ${userGames} ug
      WHERE ug.user_id = ${userId}
      HAVING sum(ug.playtime_minutes) > 0
      ON CONFLICT DO NOTHING
    `);
  } catch (e) {
    console.error(`[playtimeDay] could not store the minutes of ${day}`, e);
  }
}
