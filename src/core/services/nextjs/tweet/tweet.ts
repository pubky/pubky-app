import type { Tweet } from 'react-tweet/api';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { readResponseBody } from '../nextjs.utils';
import { isRenderableTweet } from './tweet.schema';

/** Time to receive the response headers. The body read has its own deadline. */
const TWEET_HEADER_TIMEOUT_MS = 6_000;

const OPERATION = 'fetchTweet';
const SYNDICATION_URL = 'https://cdn.syndication.twimg.com/tweet-result';

/**
 * X's syndication API answers 403 unless the request carries the `Origin` of X's own embed widget. Only a
 * server can set it, which is why the app reads posts here and not from the browser.
 */
const EMBED_ORIGIN = 'https://platform.twitter.com';

/** The `features` list `react-tweet` 3.3.1 sends (`dist/api/fetch-tweet.js`), so the answer has the shape it renders. */
const SYNDICATION_FEATURES = [
  'tfw_timeline_list:',
  'tfw_follower_count_sunset:true',
  'tfw_tweet_edit_backend:on',
  'tfw_refsrc_session:on',
  'tfw_fosnr_soft_interventions_enabled:on',
  'tfw_show_birdwatch_pivots_enabled:on',
  'tfw_show_business_verified_badge:on',
  'tfw_duplicate_scribes_to_settings:on',
  'tfw_use_profile_image_shape_enabled:on',
  'tfw_show_blue_verified_badge:on',
  'tfw_legacy_timeline_sunset:true',
  'tfw_show_gov_verified_badge:on',
  'tfw_show_business_affiliate_badge:on',
  'tfw_tweet_edit_frontend:on',
].join(';');

/** The token X's syndication API asks with a post's ID, as `react-tweet` makes it. */
function getToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(6 ** 2).replace(/(0+|\.)/g, '');
}

/**
 * The extra id-derived query parameters X's syndication API has required since December 2026, generated
 * the way X's embed widget does. Taken from the fix proposed upstream in
 * https://github.com/vercel/react-tweet/pull/229. Once the library can read posts again, replace
 * the custom fetch here and keep the app's route so embeds stay independent of the hosted demo.
 */
export function getTweetSignature(id: string): Record<string, string> {
  let seed = 9;
  for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 9 ** 9);
  seed ^= seed >>> 9;
  const rand = () => {
    let h = (seed += 0x6d2b79f5);
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 2 ** 32;
  };
  const byte = () => Math.floor(rand() * 256);
  const range = (lo: number, hi: number) => Number(((byte() * (hi - lo)) / 255 + lo).toFixed(2));

  const params: Record<string, string> = {};
  for (let i = 0; i < range(4, 10); i++) {
    const name = rand().toString(36).slice(2, 8);
    const digits =
      String(Number(id) * byte())
        .slice(-range(7, 15))
        .split('e')[0] || '-1';
    const reversed = [...digits].reverse().join('').replace(/0/g, '');
    params[name] = (Number(reversed) * Math.PI).toString(36).replace('.', '8');
  }
  return params;
}

/** The one address a post is read from: X's syndication API, the post's ID, the token and the signature. */
export function getTweetSource(id: string): string {
  const url = new URL(SYNDICATION_URL);
  url.searchParams.set('id', id);
  url.searchParams.set('lang', 'en');
  url.searchParams.set('features', SYNDICATION_FEATURES);
  url.searchParams.set('token', getToken(id));
  for (const [name, value] of Object.entries(getTweetSignature(id))) url.searchParams.set(name, value);
  return url.href;
}

function unreadableAnswer(statusCode: number, reason: string) {
  return Err.server(ServerErrorCode.INVALID_RESPONSE, 'X syndication answer is not a readable post', {
    service: ErrorService.NextJsServer,
    operation: OPERATION,
    context: { endpoint: SYNDICATION_URL, statusCode, reason },
  });
}

/**
 * Next.js tweet service: reads one X post from X's syndication API for the `/api/tweet/<id>` route.
 * Nothing of the viewer's request is sent: no cookie, credential or referrer; no redirect is followed.
 */
export class NextJsTweetService {
  private constructor() {}

  /**
   * The post `id` as X answers it, or `null` when X has no such post (a 404, an empty answer, a tombstone
   * or any answer that is no post).
   *
   * @throws AppError when X cannot be reached, refuses the read (403, 429, 5xx) or returns an unreadable post
   */
  static async fetch(id: string): Promise<Tweet | null> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TWEET_HEADER_TIMEOUT_MS);
    let response: Response;
    try {
      response = await safeFetch(
        getTweetSource(id),
        {
          method: HttpMethod.GET,
          headers: { Origin: EMBED_ORIGIN, Accept: 'application/json' },
          redirect: 'error',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          signal: controller.signal,
        },
        ErrorService.NextJsServer,
        OPERATION,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === HttpStatusCode.NOT_FOUND) return null;
      throw httpResponseToError(response, ErrorService.NextJsServer, OPERATION, SYNDICATION_URL);
    }

    const body = await readResponseBody(response);
    if (!body.ok) throw unreadableAnswer(response.status, body.reason);

    let data: unknown;
    try {
      data = JSON.parse(body.body);
    } catch {
      throw unreadableAnswer(response.status, 'not JSON');
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      throw unreadableAnswer(response.status, 'not an object');
    }
    if (!('__typename' in data) || data.__typename !== 'Tweet') return null;
    if (!isRenderableTweet(data)) throw unreadableAnswer(response.status, 'invalid tweet');
    return data;
  }
}
