'use client';

import { useEffect, useRef, useState } from 'react';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { type PubchiFailureCode, pubchiQueryErrorCode } from '@/libs/pubchi/error-copy';
import { isPubchiEnabled } from '@/libs/pubchi/flags';

/**
 * The state of one proposed post. `error` says why the last action did not fully go through, for `pubchiErrorCopy`:
 * after `PROPOSAL_EXPIRED` the draft can only be rejected, and `TAGS_NOT_ADDED` comes with the status `applied`.
 */
export function useDraftPostApplication(recordId?: string, visible = true) {
  const [status, setStatus] = useState<string>('proposed');
  const [error, setError] = useState<PubchiFailureCode>();
  const inFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let active = true;
    // An action the user started meanwhile owns the state, so a late load must not overwrite it.
    const show = (next: string) => {
      if (active && !inFlightRef.current) setStatus(next);
    };
    setError(undefined);
    if (!visible || !recordId || !isPubchiEnabled()) {
      setStatus('proposed');
      return;
    }
    void (async () => {
      try {
        const stored = (await PubchiController.getOrFetchDraftPostStatus(recordId)) ?? 'proposed';
        if (stored !== 'applying' && stored !== 'reconciliation-pending') {
          show(stored);
          return;
        }
        show('reconciling');
        show(await PubchiController.reconcileDraftPost(recordId));
      } catch {
        show('reconciliation-pending');
      }
    })();
    return () => {
      active = false;
    };
  }, [recordId, visible]);

  const runExclusive = (work: (id: string) => Promise<void>): Promise<void> => {
    if (!recordId) {
      setError('SCHEMA_INVALID');
      return Promise.resolve();
    }
    if (inFlightRef.current) return inFlightRef.current;
    setError(undefined);
    const run = work(recordId).finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = run;
    return run;
  };

  /** The stored state decides which buttons remain. `applying` means unfinished here: the action already ended. */
  const showRefusal = async (id: string, cause: unknown) => {
    setError(pubchiQueryErrorCode(cause));
    const stored = await PubchiController.getOrFetchDraftPostStatus(id).catch(() => undefined);
    setStatus(!stored || stored === 'applying' ? 'reconciliation-pending' : stored);
  };

  const approve = () =>
    runExclusive(async (id) => {
      setStatus('applying');
      try {
        const next = await PubchiController.applyDraftPost(id);
        setStatus(next === 'applied-without-tags' ? 'applied' : next);
        if (next === 'applied-without-tags') setError('TAGS_NOT_ADDED');
      } catch (cause) {
        await showRefusal(id, cause);
      }
    });

  const reject = () =>
    runExclusive(async (id) => {
      setStatus('rejecting');
      try {
        await PubchiController.rejectDraftPost(id);
        setStatus('rejected');
      } catch (cause) {
        await showRefusal(id, cause);
      }
    });

  const revert = () =>
    runExclusive(async (id) => {
      setStatus('reconciling');
      try {
        setStatus(await PubchiController.revertDraftPost(id));
      } catch {
        setStatus('reconciliation-pending');
      }
    });

  const reconcile = () =>
    runExclusive(async (id) => {
      setStatus('reconciling');
      setStatus(await PubchiController.reconcileDraftPost(id).catch(() => 'reconciliation-pending'));
    });

  return { status, error, approve, reject, revert, reconcile };
}
