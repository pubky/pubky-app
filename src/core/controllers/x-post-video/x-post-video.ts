import { XPostVideoApplication } from '@/application/x-post-video/x-post-video';
import type { TXPost } from '@/pipes/x-post/x-post';

/**
 * Entry point for an X post's video in the viewer's browser, read from the app's own route
 * (`/api/tweet/<id>`) for the app's player when a post's card names no video file: nothing is asked
 * from X by the browser.
 */
export class XPostVideoController {
  private constructor() {}

  /**
   * One X post's video, read once per page load.
   *
   * @param params.id - The post's ID (`getXPostId`)
   * @returns The post, or `null` when there is none to show (X has none, or it could not be read for now)
   */
  static fetchPost({ id }: { id: string }): Promise<TXPost | null> {
    return XPostVideoApplication.fetchPost(id);
  }

  /**
   * A post already read in this page load (ahead of its preview, or by another one), without a request.
   *
   * @param params.id - The post's ID (`getXPostId`)
   * @returns The post, `null` when there is none to show, `undefined` when it was not read
   */
  static getPost({ id }: { id: string }): TXPost | null | undefined {
    return XPostVideoApplication.getPost(id);
  }
}
