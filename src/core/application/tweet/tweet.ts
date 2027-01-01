import type { Tweet } from 'react-tweet/api';
import { NextJsTweetService } from '@/services/nextjs/tweet/tweet';

/**
 * Tweet application service: reads one X post for the `/api/tweet/<id>` route.
 */
export class TweetApplication {
  private constructor() {}

  /**
   * In-flight coalescing: the route is CDN-cached, but a timeline full of the same post still reaches
   * this handler with several concurrent requests before any answer is cacheable. They share one read.
   */
  private static readonly inFlight = new Map<string, Promise<Tweet | null>>();

  /**
   * @param id - A validated X post ID (`isTweetId`)
   * @returns The post, or `null` when X has none
   * @throws AppError when X cannot be read
   */
  static async fetch(id: string): Promise<Tweet | null> {
    const existing = TweetApplication.inFlight.get(id);
    if (existing) return existing;

    const promise = NextJsTweetService.fetch(id).finally(() => {
      TweetApplication.inFlight.delete(id);
    });
    TweetApplication.inFlight.set(id, promise);
    return promise;
  }
}
