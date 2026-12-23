'use client';

import { useEffect, useState } from 'react';
import { XPostVideoController } from '@/controllers/x-post-video/x-post-video';
import { getXPostId, type TXPost } from '@/pipes/x-post/x-post';

/**
 * Starts reading the post of an X link now (`getXPostId`), ahead of its preview: as the viewer reaches for
 * a post's Play (its pointer down or its focus), so its MP4 is known by the time the press opens it.
 */
export function prefetchXPost(link: string): void {
  const id = getXPostId(link);
  if (id) void XPostVideoController.fetchPost({ id });
}

/**
 * An X post read by the app's own server (`/api/tweet/<id>`), for a post its Pinakes card cannot tell:
 * nothing is asked from X by the viewer's browser. `post` is `null` until read, and when there is none
 * to show; `pending` while it is read. Nothing is read without an `id`. The read is one per post per
 * page load, and when it is asked again after a failure is the application's
 * (`XPostVideoController.fetchPost`).
 *
 * @param id - The post's ID (`getXPostId`), or `null`
 */
export function useXPost(id: string | null): { post: TXPost | null; pending: boolean } {
  const [read, setRead] = useState<{ id: string; post: TXPost | null } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    XPostVideoController.fetchPost({ id }).then((post) => {
      if (!cancelled) setRead({ id, post });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!id) return { post: null, pending: false };
  if (read?.id === id) return { post: read.post, pending: false };
  // Read before this preview mounted (`prefetchXPost`, another preview): known at once.
  const known = XPostVideoController.getPost({ id });
  return known !== undefined ? { post: known, pending: false } : { post: null, pending: true };
}
