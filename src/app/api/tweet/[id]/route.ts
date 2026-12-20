import { NextRequest, NextResponse } from 'next/server';
import { TweetController } from '@/controllers/tweet/tweet';
import { handleApiError } from '@/libs/api/route-error-handler';
import { AppError } from '@/libs/error/error';
import { HttpStatusCode } from '@/libs/http/http.types';

/**
 * One X post, read by the app's server for `react-tweet`'s `useTweet` (`ProviderTwitter`).
 *
 * X's syndication API refuses a read without the `Origin` of its embed widget, which a browser cannot
 * set, and `react-tweet`'s hosted default (`react-tweet.vercel.app`) has answered every post with 403
 * since December 2026. The body is `{ data }`, the shape `useTweet` reads. A post is cached for an
 * hour in the browser and a day at the CDN; X having none, five minutes; an ID that is not one, a day.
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
    // X refusing, limiting or failing the read (already reported by `Err.*`) is a bad gateway to the
    // browser, never X's own status, and never cached: the next view tries again.
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: 'Tweet unavailable' },
        { status: HttpStatusCode.BAD_GATEWAY, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return handleApiError(error, 'api.tweet.GET', { unknownErrorMessage: 'Internal server error' });
  }
}
