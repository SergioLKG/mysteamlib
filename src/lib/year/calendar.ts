// Pure calendar helpers shared by the sync and the yearly features.

/** Time zone that decides which day and year something belongs to. */
export const PRODUCT_TIME_ZONE = 'Europe/Madrid';

const yearFormat = new Intl.DateTimeFormat('en-US', { timeZone: PRODUCT_TIME_ZONE, year: 'numeric' });

/** Calendar year of a date in the product's time zone. */
export function productYear(date: Date): number {
  return Number(yearFormat.format(date));
}
