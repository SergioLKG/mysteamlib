// Pure calendar helpers shared by the sync and the yearly features.

/** Time zone that decides which day and year something belongs to. */
export const PRODUCT_TIME_ZONE = 'Europe/Madrid';

const yearFormat = new Intl.DateTimeFormat('en-US', { timeZone: PRODUCT_TIME_ZONE, year: 'numeric' });

/** Calendar year of a date in the product's time zone. */
export function productYear(date: Date): number {
  return Number(yearFormat.format(date));
}

// `sv-SE` writes dates as YYYY-MM-DD.
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: PRODUCT_TIME_ZONE, dateStyle: 'short' });

/** ISO date (YYYY-MM-DD) in the product's time zone. */
export function productDay(date: Date): string {
  return dayFormat.format(date);
}
