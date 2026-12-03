'use client';

import { type MouseEvent, type ReactNode, useState } from 'react';
import { Loader2, RotateCw } from 'lucide-react';
import { Button } from '@/atoms/Button/Button';
import { CardContent } from '@/atoms/Card/Card';
import { Typography } from '@/atoms/Typography/Typography';
import { PostController } from '@/controllers/post/post';
import { useLocalPostNotLoaded } from '@/hooks/useLocalIndexFacts/useLocalIndexFacts';

interface NetworkPostMissingProps {
  /** Composite id of the post the app could not get. */
  postId: string;
  /** What shows otherwise: the post is proven gone, or Nexus is the source. */
  children: ReactNode;
}

/**
 * In place of "Post not found" for a post the local index only has not loaded, such as a reply's or a quote's target
 * on a homeserver that did not answer: says so, and offers to read it again.
 */
export function NetworkPostMissing({ postId, children }: NetworkPostMissingProps) {
  const notLoaded = useLocalPostNotLoaded(postId);
  const [loading, setLoading] = useState(false);
  if (!notLoaded) return children;
  const load = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setLoading(true);
    void PostController.fetch({ compositeId: postId })
      .catch(() => null)
      .finally(() => setLoading(false));
  };
  return (
    <CardContent
      className="flex flex-1 flex-col items-center justify-center gap-3 py-2"
      data-testid="network-post-missing"
    >
      <Typography size="sm" className="text-center font-normal text-muted-foreground">
        {'Not loaded from their homeserver yet'}
      </Typography>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={loading}
        aria-busy={loading}
        onClick={load}
        onAuxClick={(event) => event.stopPropagation()}
        data-testid="network-post-load"
      >
        {loading ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RotateCw aria-hidden="true" />}
        {'Load'}
      </Button>
    </CardContent>
  );
}
