import { eq, sql } from 'drizzle-orm';
import { requireDb } from '../client';
import { users } from '../schema';
import { PRODUCT_TIME_ZONE } from '../../year/calendar';
import type { RarestAchievement, YearDay, YearGame } from '../../year/recap';

export interface YearData {
  /** In date order. */
  days: YearDay[];
  /** Most achievements in the year first. */
  games: YearGame[];
  rarest: RarestAchievement | null;
  /** Every year with at least one achievement, newest first. */
  years: number[];
}

export async function getRecapOwner(userId: string) {
  const rows = await requireDb()
    .select({
      personaName: users.personaName,
      profileVisibility: users.profileVisibility,
      lastSyncedAt: users.lastSyncedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** Achievements a user unlocked in a calendar year (product time zone). Undated ones are left out. */
export async function getYearData(userId: string, year: number): Promise<YearData> {
  const db = requireDb();
  const tz = PRODUCT_TIME_ZONE;
  const yearStart = sql`make_timestamptz(${year}::int, 1, 1, 0, 0, 0, ${tz}::text)`;
  const yearEnd = sql`make_timestamptz(${year + 1}::int, 1, 1, 0, 0, 0, ${tz}::text)`;
  const inYear = sql`(ua.unlocked_at >= ${yearStart} AND ua.unlocked_at < ${yearEnd})`;
  const mine = sql`ua.user_id = ${userId} AND ua.unlocked`;

  const [days, games, rarest, years] = await Promise.all([
    db.execute<{ day: string; count: number; games: string[] }>(sql`
      SELECT (ua.unlocked_at AT TIME ZONE ${tz}::text)::date::text AS day,
        count(*)::int AS count,
        array_agg(DISTINCT g.name) AS games
      FROM user_achievements ua
      JOIN achievements a ON a.id = ua.achievement_id
      JOIN games g ON g.appid = a.appid
      WHERE ${mine} AND ${inYear}
      GROUP BY 1
      ORDER BY 1
    `),
    db.execute<{
      appid: number;
      name: string;
      header_image_url: string | null;
      count: number;
      total: number;
      minutes: number;
      completed: boolean;
    }>(sql`
      WITH per_game AS (
        SELECT a.appid,
          count(*) FILTER (WHERE ${inYear})::int AS count,
          max(ua.unlocked_at) < ${yearEnd} AS last_in_year
        FROM user_achievements ua
        JOIN achievements a ON a.id = ua.achievement_id
        WHERE ${mine}
        GROUP BY a.appid
      )
      SELECT g.appid, g.name, g.header_image_url, p.count,
        g.total_achievements AS total,
        coalesce(ug.playtime_minutes, 0) AS minutes,
        (p.last_in_year AND g.total_achievements > 0
          AND coalesce(ug.achievements_unlocked, 0) >= g.total_achievements) AS completed
      FROM per_game p
      JOIN games g ON g.appid = p.appid
      LEFT JOIN user_games ug ON ug.appid = p.appid AND ug.user_id = ${userId}
      WHERE p.count > 0
      ORDER BY p.count DESC, minutes DESC, g.name COLLATE "C"
    `),
    // A rounded 0 % is not a real figure, so it does not compete.
    db.execute<{ name: string | null; game: string; header_image_url: string | null; percent: number }>(sql`
      SELECT a.display_name AS name, g.name AS game, g.header_image_url, a.global_percent::float8 AS percent
      FROM user_achievements ua
      JOIN achievements a ON a.id = ua.achievement_id
      JOIN games g ON g.appid = a.appid
      WHERE ${mine} AND ${inYear} AND a.global_percent > 0
      ORDER BY a.global_percent, ua.unlocked_at
      LIMIT 1
    `),
    db.execute<{ year: number }>(sql`
      SELECT DISTINCT extract(year FROM ua.unlocked_at AT TIME ZONE ${tz}::text)::int AS year
      FROM user_achievements ua
      WHERE ${mine} AND ua.unlocked_at IS NOT NULL
      ORDER BY 1 DESC
    `),
  ]);

  const rare = rarest.rows[0];
  return {
    days: days.rows,
    games: games.rows.map((g) => ({
      appid: g.appid,
      name: g.name,
      headerImageUrl: g.header_image_url,
      count: g.count,
      totalAchievements: g.total,
      playtimeMinutes: g.minutes,
      completed: g.completed,
    })),
    rarest: rare
      ? { name: rare.name, game: rare.game, headerImageUrl: rare.header_image_url, percent: rare.percent }
      : null,
    years: years.rows.map((r) => r.year),
  };
}
