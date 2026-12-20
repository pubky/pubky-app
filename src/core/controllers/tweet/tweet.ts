import type { Tweet } from 'react-tweet/api';
import { TweetApplication } from '@/application/tweet/tweet';
import { HttpStatusCode } from '@/libs/http/http.types';
import { isTweetId } from '@/pipes/tweet/tweet';

export type TTweetControllerResult =
  | { ok: true; tweet: Tweet }
  | { ok: false; message: string; statusCode: HttpStatusCode.BAD_REQUEST | HttpStatusCode.NOT_FOUND };

/**
 * Controller for reading one X post. Entry point for the `/api/tweet/<id>` route.
 */
export class TweetController {
  private constructor() {}

  /**
   * @param params.id - Raw post ID from the route segment
   * @returns The post, a 400 for an ID that is not one (nothing is read), or a 404 when X has no such post
   * @throws AppError when X cannot be read
   */
  static async fetch(params: { id: string | null }): Promise<TTweetControllerResult> {
    if (!isTweetId(params.id)) {
      return { ok: false, message: 'Invalid tweet id', statusCode: HttpStatusCode.BAD_REQUEST };
    }
    const tweet = await TweetApplication.fetch(params.id);
    if (!tweet) return { ok: false, message: 'Tweet not found', statusCode: HttpStatusCode.NOT_FOUND };
    return { ok: true, tweet };
  }
}
