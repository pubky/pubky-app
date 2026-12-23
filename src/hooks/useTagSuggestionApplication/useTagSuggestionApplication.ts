'use client';

import { useEffect, useRef, useState } from 'react';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { type PubchiFailureCode, pubchiQueryErrorCode } from '@/libs/pubchi/error-copy';
import { isPubchiEnabled } from '@/libs/pubchi/flags';

/**
 * The state of each tag suggestion in one answer, keyed by its position. `errors` says why an approval did not go
 * through, for `pubchiErrorCopy`: after `PROPOSAL_EXPIRED` or `TARGET_CHANGED` the user has to ask again.
 */
export function useTagSuggestionApplication(recordId?: string, visible = true) {
  const [statuses, setStatuses] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<number, PubchiFailureCode | undefined>>({});
  const inFlightRef = useRef(new Map<number, Promise<void>>());

  const setStatus = (index: number, status: string) => setStatuses((current) => ({ ...current, [index]: status }));

  useEffect(() => {
    let active = true;
    const inFlight = inFlightRef.current;
    setStatuses({});
    setErrors({});
    if (!visible || !recordId || !isPubchiEnabled()) return;
    // An action the user started meanwhile owns that suggestion's state, so a late load must not overwrite it.
    const show = (index: number, status: string) => {
      if (active && !inFlight.has(index)) setStatus(index, status);
    };
    const reconcileStored = async (index: number) => {
      show(index, 'reconciling');
      show(index, await PubchiController.reconcileTagSuggestion(recordId, index).catch(() => 'reconciliation-pending'));
    };
    void (async () => {
      const stored = await PubchiController.getOrFetchTagSuggestionStatuses(recordId).catch(() => ({}));
      if (!active) return;
      setStatuses((current) => ({ ...stored, ...current }));
      for (const [key, status] of Object.entries(stored)) {
        if (!active) return;
        if (status === 'applying' || status === 'reconciliation-pending') await reconcileStored(Number(key));
      }
    })();
    return () => {
      active = false;
    };
  }, [recordId, visible]);

  const runExclusive = (index: number, work: (id: string) => Promise<void>): Promise<void> => {
    if (!recordId) {
      setErrors((current) => ({ ...current, [index]: 'SCHEMA_INVALID' }));
      return Promise.resolve();
    }
    const running = inFlightRef.current.get(index);
    if (running) return running;
    setErrors((current) => ({ ...current, [index]: undefined }));
    const run = work(recordId).finally(() => {
      inFlightRef.current.delete(index);
    });
    inFlightRef.current.set(index, run);
    return run;
  };

  const approve = (index: number) =>
    runExclusive(index, async (id) => {
      setStatus(index, 'applying');
      try {
        setStatus(index, await PubchiController.applyTagSuggestion(id, index));
      } catch (cause) {
        setErrors((current) => ({ ...current, [index]: pubchiQueryErrorCode(cause) }));
        const { [index]: stored } = await PubchiController.getOrFetchTagSuggestionStatuses(id).catch(
          (): Record<number, string> => ({}),
        );
        // `applying` means unfinished here: the action already ended.
        setStatus(index, !stored || stored === 'applying' ? 'reconciliation-pending' : stored);
      }
    });

  const revert = (index: number) =>
    runExclusive(index, async (id) => {
      setStatus(index, 'reconciling');
      try {
        setStatus(index, await PubchiController.revertTagSuggestion(id, index));
      } catch {
        setStatus(index, 'reconciliation-pending');
      }
    });

  const reconcile = (index: number) =>
    runExclusive(index, async (id) => {
      setStatus(index, 'reconciling');
      setStatus(index, await PubchiController.reconcileTagSuggestion(id, index).catch(() => 'reconciliation-pending'));
    });

  return { statuses, errors, approve, revert, reconcile };
}
