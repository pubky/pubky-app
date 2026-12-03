import { z } from 'zod';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { parseResponseOrThrow } from '@/libs/http/response.utils';
import { getXPostRouteUrl, type TXPost, X_POST_ROUTE } from '@/pipes/x-post/x-post';

/** The route has no answer for now (it is busy or X fails: 502, 503): a later read may pass. */
export const X_POST_VIDEO_NOT_NOW = 'not-now';

/** An X post's video, `null` when there is none to read, or `X_POST_VIDEO_NOT_NOW`. */
type TXPostVideoRead = TXPost | null | typeof X_POST_VIDEO_NOT_NOW;

const OPERATION = 'fetchXPostVideo';

/** The route's answer for a post (`TXPost`). */
const xPostSchema = z.object({
  id: z.string(),
  video: z.string().nullable(),
  videoAspect: z.number().nullable(),
});

/**
 * An X post's video as the app's own route reads it (`X_POST_ROUTE`), asked by the viewer's browser:
 * nothing is asked from X by it. The route's own answers are states, handled before an error is built:
 * 404 (X has no such post, or the app has no Pinakes) is no post, 502 and 503 (X failing, the route's
 * budget spent) a read that may pass later. Anything else is unexpected and thrown as any read's
 * failure is: no answer at all (`safeFetch`), another status, or a body that is no post.
 */
export class XPostVideoService {
  private constructor() {}

  /**
   * The post `id` (`isXPostId`), from the app's own origin.
   *
   * @throws AppError when the route does not answer, or answers what it never should
   */
  static async fetchPost(id: string): Promise<TXPostVideoRead> {
    const response = await safeFetch(
      getXPostRouteUrl(id),
      { method: HttpMethod.GET },
      ErrorService.NextJsServer,
      OPERATION,
    );
    if (response.status === HttpStatusCode.NOT_FOUND) return null;
    if (response.status === HttpStatusCode.BAD_GATEWAY || response.status === HttpStatusCode.SERVICE_UNAVAILABLE) {
      return X_POST_VIDEO_NOT_NOW;
    }
    if (!response.ok) throw httpResponseToError(response, ErrorService.NextJsServer, OPERATION, X_POST_ROUTE);

    const body = await parseResponseOrThrow<unknown>(response, ErrorService.NextJsServer, OPERATION, X_POST_ROUTE);
    const post = xPostSchema.safeParse(body);
    if (!post.success) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'x-post route response is no post', {
        service: ErrorService.NextJsServer,
        operation: OPERATION,
        cause: post.error,
      });
    }
    return post.data;
  }
}
