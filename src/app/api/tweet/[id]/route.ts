import { NextRequest, NextResponse } from 'next/server';
import { TweetController } from '@/controllers/tweet/tweet';
import { handleApiError } from '@/libs/api/route-error-handler';
import { AppError } from '@/libs/error/error';
import { HttpStatusCode } from '@/libs/http/http.types';

/**
 * One X post, read by the app's server for `react-tweet`'s `useTweet` (`ProviderTwitter`).
 *
 * X returned 403 without its widget's Origin and query parameters. The hosted demo returned 400
 * to the browser (#3399). This route returns `{ data }`, the shape `useTweet` reads. Cache a post
 * for an hour in the browser and a day at the CDN, a missing post for five minutes and an invalid ID for a day.
 */
const TWEET_CACHE = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';
const FAILURE_CACHE = {
  [HttpStatusCode.BAD_REQUEST]: 'public, max-age=86400, s-maxage=86400',
  [HttpStatusCode.NOT_FOUND]: 'public, max-age=300, s-maxage=300',
} as const;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const result = await TweetController.fetch({ id });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: result.statusCode, headers: { 'Cache-Control': FAILURE_CACHE[result.statusCode] } },
      );
    }

    return NextResponse.json({ data: result.tweet }, { headers: { 'Cache-Control': TWEET_CACHE } });
  } catch (error) {
    // Keep upstream failures out of HTTP caches so a subsequent request can retry.
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: 'Tweet unavailable' },
        { status: HttpStatusCode.BAD_GATEWAY, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return handleApiError(error, 'api.tweet.GET', { unknownErrorMessage: 'Internal server error' });
  }
}
