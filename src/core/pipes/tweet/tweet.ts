/**
 * An X post as the app's own `/api/tweet/<id>` route serves it to `react-tweet`. Pure transforms only:
 * the read itself is `NextJsTweetService`'s.
 */

/** The app's own route that reads one X post from X's syndication API. */
export const TWEET_ROUTE = '/api/tweet';

/** An X post ID as X writes it: digits, no leading zero, at most 19 of them (a signed 64-bit number). */
export function isTweetId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
}

/** The app's own address for one X post (`/api/tweet/<id>`), handed to `react-tweet`'s `useTweet`. */
export function getTweetRouteUrl(id: string): string {
  return `${TWEET_ROUTE}/${encodeURIComponent(id)}`;
}
