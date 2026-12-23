/**
 * An X post as the app's own `/api/tweet/<id>` route serves it to `react-tweet`. Pure transforms only:
 * the read itself is `NextJsTweetService`'s.
 */

/** The app's own route that reads one X post from X's syndication API. */
export const TWEET_ROUTE = '/api/tweet';
const MAX_TWEET_ID = '9223372036854775807';

/** An X post ID is a positive signed 64-bit integer written without leading zeros. */
export function isTweetId(value: string | null | undefined): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) return false;
  // Equal-length digit strings compare exactly, even beyond Number.MAX_SAFE_INTEGER.
  return value.length < MAX_TWEET_ID.length || value <= MAX_TWEET_ID;
}

/** The app's own address for one X post (`/api/tweet/<id>`), handed to `react-tweet`'s `useTweet`. */
export function getTweetRouteUrl(id: string): string {
  return `${TWEET_ROUTE}/${encodeURIComponent(id)}`;
}
