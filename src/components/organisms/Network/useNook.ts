'use client';

import { useEffect, useRef, useState } from 'react';
import { IndexerController } from '@/controllers/indexer/indexer';

/** How often the account's `hot` is read while the user approves, and how long before the link is taken as lapsed. */
export const NOOK_POLL_MS = 5_000;
export const NOOK_WAIT_MS = 10 * 60_000;

/**
 * Where the user stands with the deploy's Nook: `checking` its saved copy, `off` with no Nook in it, `starting` an
 * enrollment, `approve` while the link waits for Pubky Ring, `lapsed` once it waited too long, `busy` or `unavailable`
 * when the Nook could not start one, `on` once a Nook's writer folded the user's saved copy.
 */
type NookState =
  | { kind: 'checking' }
  | { kind: 'off' }
  | { kind: 'starting' }
  | { kind: 'approve'; url: string }
  | { kind: 'lapsed'; url: string }
  | { kind: 'busy' }
  | { kind: 'unavailable' }
  | { kind: 'on'; writer: string };

/** A read of the saved copy that fails counts as no Nook yet: the next poll, or the next visit, reads again. */
const nookWriter = () => IndexerController.fetchNookWriter().catch(() => null);

/**
 * The Nook section's state. It reads the account's `hot` once on mount, then every `NOOK_POLL_MS` while a link waits
 * for approval: the Nook names its writer there with its first fold, a few seconds after the user approves.
 */
export function useNook(): { state: NookState; connect: () => void } {
  const [state, setState] = useState<NookState>({ kind: 'checking' });
  const mounted = useRef(true);
  const attempt = useRef(0);
  // One read of the saved copy at a time: a slow homeserver skips polls instead of stacking reads.
  const reading = useRef(false);

  useEffect(() => {
    mounted.current = true;
    void nookWriter().then((writer) => {
      if (!mounted.current) return;
      setState((now) => (now.kind === 'checking' ? (writer === null ? { kind: 'off' } : { kind: 'on', writer }) : now));
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  const url = state.kind === 'approve' ? state.url : null;
  useEffect(() => {
    if (url === null) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started >= NOOK_WAIT_MS) {
        setState((now) => (now.kind === 'approve' && now.url === url ? { kind: 'lapsed', url } : now));
        return;
      }
      if (reading.current) return;
      reading.current = true;
      void nookWriter().then((writer) => {
        reading.current = false;
        if (writer === null || !mounted.current) return;
        setState((now) => (now.kind === 'approve' && now.url === url ? { kind: 'on', writer } : now));
      });
    }, NOOK_POLL_MS);
    return () => clearInterval(timer);
  }, [url]);

  const connect = () => {
    const mine = ++attempt.current;
    setState({ kind: 'starting' });
    void IndexerController.startNookEnrollment().then((answer) => {
      if (!mounted.current || attempt.current !== mine) return;
      setState(answer.status === 'ready' ? { kind: 'approve', url: answer.url } : { kind: answer.status });
    });
  };

  return { state, connect };
}
