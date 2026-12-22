import { toXPost, type TXPost } from '@/pipes/x-post/x-post';
import { X_POST_VIDEO_NOT_NOW, XPostVideoService } from '@/services/x-post-video/x-post-video';

/** How long after a read that failed for now a later preview may ask once more. */
export const X_POST_VIDEO_RETRY_AFTER_MS = 30_000;

/**
 * The X posts' videos the viewer's browser reads from the app's own route (`XPostVideoService`), once
 * per page load, only what the player needs of each kept (`toXPost`: its videos' MP4, shape and still): a post X has
 * none of is `null` (the caller keeps its own way out to the post). A read that may pass later (X failing,
 * or a read that threw) is `null` too, and not kept: a read asked `X_POST_VIDEO_RETRY_AFTER_MS` later asks
 * once more, never again after that. Network only: nothing is written to IndexedDB.
 */
export class XPostVideoApplication {
  private constructor() {}

  /** One post's read: the post, or `null` when there is none to show. */
  private static readonly reads = new Map<string, Promise<TXPost | null>>();
  /** The reads that have answered, so a preview mounted after (a post opened by its Play) shows at once. */
  private static readonly answers = new Map<string, TXPost | null>();
  /** When a post's read last failed for now (epoch ms), and how often it did. */
  private static readonly failures = new Map<string, { at: number; count: number }>();

  /** The post `id` (`isTweetId`), read once per page load; `null` when there is none to show. */
  static fetchPost(id: string): Promise<TXPost | null> {
    const { reads, answers, failures } = XPostVideoApplication;
    let read = reads.get(id);
    const failed = failures.get(id);
    if (!read && failed && (failed.count > 1 || Date.now() - failed.at < X_POST_VIDEO_RETRY_AFTER_MS)) {
      return Promise.resolve(null);
    }
    if (!read) {
      // A read that threw (no answer, an answer the route should never give) is reported where its error
      // is built (`XPostVideoService`); here it is a read that may pass later.
      const answer = XPostVideoService.fetchPost(id)
        .then((tweet) => {
          if (tweet === X_POST_VIDEO_NOT_NOW) return tweet;
          const post = toXPost(tweet);
          // An answer for another post than the one asked for is none.
          return post?.id === id ? post : null;
        })
        .catch((): typeof X_POST_VIDEO_NOT_NOW => X_POST_VIDEO_NOT_NOW);
      read = answer.then((post) => {
        if (post === X_POST_VIDEO_NOT_NOW) {
          reads.delete(id);
          failures.set(id, { at: Date.now(), count: (failures.get(id)?.count ?? 0) + 1 });
          return null;
        }
        answers.set(id, post);
        return post;
      });
      reads.set(id, read);
    }
    return read;
  }

  /** A post already read in this page load, without a request: `undefined` when it was not. */
  static getPost(id: string): TXPost | null | undefined {
    return XPostVideoApplication.answers.get(id);
  }

  /** Forgets the posts read (tests: one page load each). */
  static clearReads(): void {
    XPostVideoApplication.reads.clear();
    XPostVideoApplication.answers.clear();
    XPostVideoApplication.failures.clear();
  }
}
