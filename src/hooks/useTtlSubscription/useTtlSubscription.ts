'use client';

import { useCallback, useRef } from 'react';
import { TtlCoordinator } from '@/coordinators/ttl/ttl';
import type { Pubky } from '@/models/models.types';
import type { UseTtlSubscriptionOptions, UseTtlSubscriptionResult } from './useTtlSubscription.types';

/** 200px above and below the viewport, so an entity subscribes just before it shows. */
const DEFAULT_ROOT_MARGIN = '200px 0px 200px 0px';

/**
 * Unified hook for TTL-based data freshness tracking.
 *
 * Keeps an entity subscribed to the TtlCoordinator while its element is in or near the viewport, so stale entities
 * refresh in the background. Supports both posts and users via a discriminated union type parameter.
 *
 * The observer lives in the ref callback and subscribes from its own callback, with no state: attaching the element
 * and entering the viewport render nothing.
 *
 * @param options - Configuration options with type discriminator
 * @returns Object containing the ref callback to attach to the element
 */
export function useTtlSubscription(options: UseTtlSubscriptionOptions): UseTtlSubscriptionResult {
  const { type, id, enabled = true, rootMargin = DEFAULT_ROOT_MARGIN, threshold = 0 } = options;

  // A new callback per option change: React detaches the old one (null) before it attaches the new one.
  const detachRef = useRef<(() => void) | null>(null);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      detachRef.current?.();
      detachRef.current = null;
      if (!node || !id || !enabled) return;
      const coordinator = TtlCoordinator.getInstance();
      let subscribed = false;
      const setSubscribed = (subscribe: boolean) => {
        if (subscribe === subscribed) return;
        subscribed = subscribe;
        if (type === 'post') {
          if (subscribe) coordinator.subscribePost({ compositePostId: id });
          else coordinator.unsubscribePost({ compositePostId: id });
        } else if (subscribe) coordinator.subscribeUser({ pubky: id as Pubky });
        else coordinator.unsubscribeUser({ pubky: id as Pubky });
      };
      const observer = new IntersectionObserver(([entry]) => setSubscribed(entry.isIntersecting), {
        root: null,
        rootMargin,
        threshold,
      });
      observer.observe(node);
      detachRef.current = () => {
        observer.disconnect();
        setSubscribed(false);
      };
    },
    [type, id, enabled, rootMargin, threshold],
  );

  return { ref };
}
