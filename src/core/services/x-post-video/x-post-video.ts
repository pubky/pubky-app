import type { Tweet } from 'react-tweet/api';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { parseResponseOrThrow } from '@/libs/http/response.utils';
import { getTweetRouteUrl, TWEET_ROUTE } from '@/pipes/tweet/tweet';
import { isRenderableTweet } from '@/services/nextjs/tweet/tweet.schema';

/** The route could not read X for now (502, 503): a later read may pass. */
export const X_POST_VIDEO_NOT_NOW = 'not-now';

/** An X post, `null` when X has none, or `X_POST_VIDEO_NOT_NOW`. */
type TXPostRead = Tweet | null | typeof X_POST_VIDEO_NOT_NOW;

const OPERATION = 'fetchXPostVideo';

/**
 * An X post as the app's own route serves it (`TWEET_ROUTE`, the read X's own embed makes too), asked by
 * the viewer's browser for the post's video: nothing is asked from X by it. The route's own answers are
 * states, handled before an error is built: 404 (X has no such post) is no post, 502 and 503 (X failing)
 * a read that may pass later. Anything else is unexpected and thrown as any read's failure is: no answer
 * at all (`safeFetch`), another status, or a body that is no post.
 */
export class XPostVideoService {
  private constructor() {}

  /**
   * The post `id` (`isTweetId`), from the app's own origin.
   *
   * @throws AppError when the route does not answer, or answers what it never should
   */
  static async fetchPost(id: string): Promise<TXPostRead> {
    const response = await safeFetch(
      getTweetRouteUrl(id),
      { method: HttpMethod.GET },
      ErrorService.NextJsServer,
      OPERATION,
    );
    if (response.status === HttpStatusCode.NOT_FOUND) return null;
    if (response.status === HttpStatusCode.BAD_GATEWAY || response.status === HttpStatusCode.SERVICE_UNAVAILABLE) {
      return X_POST_VIDEO_NOT_NOW;
    }
    if (!response.ok) throw httpResponseToError(response, ErrorService.NextJsServer, OPERATION, TWEET_ROUTE);

    const body = await parseResponseOrThrow<{ data?: unknown } | null>(
      response,
      ErrorService.NextJsServer,
      OPERATION,
      TWEET_ROUTE,
    );
    const post = body?.data;
    if (!isRenderableTweet(post)) {
      throw Err.server(ServerErrorCode.INVALID_RESPONSE, 'The tweet route answered with no post', {
        service: ErrorService.NextJsServer,
        operation: OPERATION,
        context: { endpoint: TWEET_ROUTE, statusCode: response.status },
      });
    }
    return post;
  }
}
