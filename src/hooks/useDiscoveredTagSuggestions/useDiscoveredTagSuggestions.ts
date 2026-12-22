'use client';

import { useEffect, useRef, useState } from 'react';
import type { DiscoveredTagSuggestion } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { toast } from '@/molecules/Toaster/toast';

function invalidateGeneration(generation: { current: number }, token: number) {
  if (generation.current === token) generation.current = token + 1;
}

export function useDiscoveredTagSuggestions(
  owner: string | null | undefined,
  targetUri: string | undefined,
  open: boolean,
  liveRecordId?: string,
) {
  const generation = useRef(0);
  const cache = useRef(new Map<string, DiscoveredTagSuggestion[]>());
  const wasOpen = useRef(false);
  const reverting = useRef(new Set<string>());
  const toastText = useAsyncTranslations('useDiscoveredTagSuggestions');
  const [suggestions, setSuggestions] = useState<DiscoveredTagSuggestion[]>([]);

  useEffect(() => {
    const token = ++generation.current;
    let cancelled = false;
    const isCurrent = () => !cancelled && generation.current === token;
    if (open && !wasOpen.current) cache.current.clear();
    wasOpen.current = open;
    if (!open || !owner || !targetUri || !isPubchiEnabled()) {
      setSuggestions([]);
      return;
    }
    const key = `${owner}\n${targetUri}\n${liveRecordId ?? ''}`;
    const cached = cache.current.get(key);
    if (cached) {
      setSuggestions(cached);
      return;
    }
    void PubchiController.discoverTagSuggestions(targetUri, isCurrent, liveRecordId)
      .then((next) => {
        if (!isCurrent()) return;
        cache.current.set(key, next);
        setSuggestions(next);
      })
      .catch(() => {
        if (isCurrent()) setSuggestions([]);
      });
    return () => {
      cancelled = true;
      invalidateGeneration(generation, token);
    };
  }, [liveRecordId, open, owner, targetUri]);

  const update = (next: DiscoveredTagSuggestion) => {
    if (!owner || !targetUri) return;
    const key = `${owner}\n${targetUri}\n${liveRecordId ?? ''}`;
    // The cached list, not the rendered one: another row can have changed since this action started.
    const values = (cache.current.get(key) ?? suggestions).map((suggestion) =>
      suggestion.applicationId === next.applicationId ? next : suggestion,
    );
    cache.current.set(key, values);
    setSuggestions(values);
  };

  const reconcile = async (applicationId: string) => {
    if (!open || !owner || !targetUri) return;
    const token = generation.current;
    const isCurrent = () => generation.current === token;
    try {
      const next = await PubchiController.reconcileDiscoveredTagSuggestion(targetUri, applicationId, isCurrent);
      if (isCurrent() && next) update(next);
    } catch {
      if (isCurrent()) toast({ variant: 'error', description: toastText('tagNotChecked') });
    }
  };

  const revert = async (applicationId: string) => {
    if (!open || !owner || !targetUri || reverting.current.has(applicationId)) return;
    const token = generation.current;
    reverting.current.add(applicationId);
    // The undo itself runs to the end when the panel closes. Only the row update depends on the panel.
    const next = await PubchiController.revertDiscoveredTagSuggestion(targetUri, applicationId).catch(() => undefined);
    reverting.current.delete(applicationId);
    if (generation.current !== token) return;
    if (next) update(next);
    else toast({ variant: 'error', description: toastText('tagNotRemoved') });
  };

  return { suggestions, revert, reconcile };
}
