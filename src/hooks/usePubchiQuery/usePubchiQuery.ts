'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { useLocalizedForm } from '@/i18n/useLocalizedFormResolver';
import { Logger } from '@/libs/logger/logger';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import { readLocalCursor, writeLocalCursor } from '@/libs/pubchi/capabilities-v1';
import { parsePubchiCursor } from '@/libs/pubchi/cursor';
import { pubchiErrorCopy, pubchiQueryErrorCode } from '@/libs/pubchi/error-copy';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import { isPubchiKnownAnswerBasis } from '@/libs/pubchi/schemas/answer';
import {
  type Conversation,
  MAX_CONVERSATION_TURN_CODE_POINTS,
  type PubchiTarget,
} from '@/libs/pubchi/schemas/ask-body';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import { receivedTagsReply } from '@/libs/pubchi/who-tagged-me';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { type PubchiLastAnswer, usePubchiStore } from '@/stores/pubchi/pubchi.store';
import {
  type PubchiQueryFormData,
  pubchiQueryFormDefaults,
  pubchiQueryFormSchema,
  QUERY_FORM_FIELDS,
} from './usePubchiQuery.types';

function isAbortError(error: unknown): boolean {
  return (error instanceof DOMException || error instanceof Error) && error.name === 'AbortError';
}

/**
 * Display answers in full. Follow-up requests accept shorter turns and only known basis values. The cut keeps the
 * start of an answer, because that is where it names its subject.
 */
function conversationForRequest({ turns }: Conversation): Conversation {
  return {
    turns: turns.map((turn) => {
      if (turn.role !== 'assistant') return turn;
      const { basis, text, ...rest } = turn;
      return {
        ...rest,
        text: Array.from(text).slice(0, MAX_CONVERSATION_TURN_CODE_POINTS).join(''),
        ...(basis && isPubchiKnownAnswerBasis(basis) ? { basis } : {}),
      };
    }),
  };
}

type AnswerSuccess = PubchiLastAnswer['success'];
type FeedSuccess = Exclude<PubchiQuerySuccess, AnswerSuccess>;

function isAnswer(success: PubchiQuerySuccess): success is AnswerSuccess {
  return success.kind === 'answer' || success.kind === 'query';
}

export function usePubchiQuery() {
  const toastText = useAsyncTranslations('usePubchiQuery');
  const errorText = useAsyncTranslations('PubchiErrors');
  const owner = useAuthStore((state) => state.currentUserPubky);
  const generation = useAuthStore((state) => state.generation);
  const isLoggingOut = useAuthStore((state) => state.isLoggingOut);
  const addConversationTurn = usePubchiStore((state) => state.addConversationTurn);
  const setLastAnswer = usePubchiStore((state) => state.setLastAnswer);
  const lastAnswer = usePubchiStore((state) => (owner && state.ownerPubky === owner ? state.lastAnswer : undefined));
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRequestIdRef = useRef(0);
  const inFlightRequestKeyRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const deviceSetupRef = useRef<{
    isCurrent: () => boolean;
    pending?: Promise<boolean>;
    ready: boolean;
  } | null>(null);
  const [signingAvailable, setSigningAvailable] = useState(false);
  const [pubchiAvailable, setPubchiAvailable] = useState<boolean | undefined>(undefined);
  const [setupLoading, setSetupLoading] = useState(false);
  // Answers live in the store so they survive closing the panel. Feed proposals go straight to the builder.
  const [feedResult, setFeedResult] = useState<FeedSuccess | undefined>(undefined);
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const form = useLocalizedForm<PubchiQueryFormData>(pubchiQueryFormSchema, {
    defaultValues: pubchiQueryFormDefaults,
  });

  // The React Compiler skips this hook because of its `try`/`finally`, so the setup effect needs a stable callback.
  const setupDevice = useCallback((explicit = false): Promise<boolean> => {
    const setup = deviceSetupRef.current;
    if (!setup?.isCurrent()) return Promise.resolve(false);
    if (setup.pending) return setup.pending;
    setSetupLoading(true);
    const checkReadiness = async () => {
      try {
        const pubchi = await PubchiController.loadPubchi();
        if (!setup.isCurrent()) return false;
        const available = Boolean(pubchi?.verified);
        setPubchiAvailable(available);
        if (!available) return false;
        return explicit ? await PubchiController.setUpDevice() : await PubchiController.ensureDeviceReady();
      } catch {
        return false;
      }
    };
    setup.pending = checkReadiness().then((ready) => {
      setup.pending = undefined;
      if (!setup.isCurrent()) return false;
      setup.ready = ready;
      setSigningAvailable(ready);
      setSetupLoading(false);
      return ready;
    });
    return setup.pending;
  }, []);

  useEffect(() => {
    const setup = {
      isCurrent: (): boolean => {
        const auth = useAuthStore.getState();
        return (
          deviceSetupRef.current === setup &&
          !!owner &&
          !auth.isLoggingOut &&
          auth.currentUserPubky === owner &&
          auth.generation === generation
        );
      },
      ready: false,
    };
    deviceSetupRef.current = setup;
    setSigningAvailable(false);
    setPubchiAvailable(undefined);
    setSetupLoading(false);
    setFeedResult(undefined);
    setErrorCode(undefined);
    if (owner && !isLoggingOut) void setupDevice();
    return () => {
      deviceSetupRef.current = null;
    };
  }, [owner, generation, isLoggingOut, setupDevice]);

  useEffect(() => {
    if (!loading) {
      setElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, [loading]);

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRequestIdRef.current = 0;
    inFlightRequestKeyRef.current = null;
    setLoading(false);
  };

  useEffect(() => {
    setLoading(false);
    const unsubscribe = usePubchiStore.subscribe((state, previous) => {
      if (state.conversationGeneration !== previous.conversationGeneration) {
        cancel();
      }
    });
    return () => {
      unsubscribe();
      abortRef.current?.abort();
      abortRef.current = null;
      inFlightRequestIdRef.current = 0;
      inFlightRequestKeyRef.current = null;
    };
  }, [owner, generation, isLoggingOut]);

  const submit = async (
    purpose: Phase0Purpose,
    requestOptions: { proposalVersion?: 2; targetFeedId?: string; currentFeed?: unknown; target?: PubchiTarget } = {},
  ): Promise<boolean> => {
    if (!isPubchiPanelEnabled()) return false;
    const setup = deviceSetupRef.current;
    const auth = useAuthStore.getState();
    if (!setup?.isCurrent() || auth.currentUserPubky !== owner || auth.generation !== generation) return false;
    const submittedQuestion = form.getValues(QUERY_FORM_FIELDS.QUESTION);
    const requestGeneration = usePubchiStore.getState().conversationGeneration;
    const requestKey = JSON.stringify({
      owner,
      authGeneration: generation,
      requestGeneration,
      question: submittedQuestion.trim(),
      purpose,
      ...requestOptions,
    });
    if (inFlightRequestKeyRef.current === requestKey && !abortRef.current?.signal.aborted) return false;

    // Claim the request before asynchronous form validation, so cancel and duplicate submits also cover that wait.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestIdRef.current;
    inFlightRequestIdRef.current = requestId;
    inFlightRequestKeyRef.current = requestKey;
    const isCurrent = () =>
      !controller.signal.aborted &&
      setup.isCurrent() &&
      inFlightRequestIdRef.current === requestId &&
      usePubchiStore.getState().conversationGeneration === requestGeneration;
    setLoading(true);
    setFeedResult(undefined);
    setErrorCode(undefined);
    let ok = false;
    try {
      await form.handleSubmit(
        async (values) => {
          if (!isCurrent()) return;
          try {
            const ready = setup.pending ? await setup.pending : setup.ready;
            if (!isCurrent()) return;
            if (!ready) {
              setErrorCode('BROWSER_NOT_SET_UP');
              return;
            }
            const rawQuestion = values[QUERY_FORM_FIELDS.QUESTION];
            const catchUp = purpose === 'ask' && rawQuestion === PUBCHI_QUESTIONS.missed;
            const remoteCursorAvailable = Boolean(
              owner &&
              catchUp &&
              sessionCovers(useAuthStore.getState().selectSession()?.info.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY),
            );
            const requestOwner = owner;
            const remoteCursor = remoteCursorAvailable
              ? parsePubchiCursor(await PubchiController.loadPubchiCursor())
              : null;
            if (!isCurrent()) return;
            const cursor = remoteCursor ?? (owner && catchUp ? parsePubchiCursor(readLocalCursor(owner)) : null);
            const conversation = usePubchiStore.getState().conversation;
            const next = await PubchiController.fetchPubchiQuery({
              question: cursor ? `What did I miss since ${new Date(cursor).toISOString()}` : rawQuestion,
              purpose,
              signal: controller.signal,
              ...(purpose === 'ask' ? { conversation: conversationForRequest(conversation) } : {}),
              ...(purpose === 'build-feed' ? { proposalVersion: 2 as const } : {}),
              ...requestOptions,
            });
            if (!isCurrent()) return;
            if (form.getValues(QUERY_FORM_FIELDS.QUESTION) === submittedQuestion) {
              form.setValue(QUERY_FORM_FIELDS.QUESTION, '', { shouldDirty: false });
            }
            ok = true;
            if (!isAnswer(next)) {
              setFeedResult(next);
              return;
            }
            if (!requestOwner) return;
            addConversationTurn({ role: 'user', text: rawQuestion }, requestOwner);
            addConversationTurn(
              next.kind === 'query'
                ? { role: 'assistant', text: receivedTagsReply(next.result.items), basis: 'graph' }
                : {
                    role: 'assistant',
                    text: next.result.summary,
                    ...(next.result.basis ? { basis: next.result.basis } : {}),
                    ...(next.result.citations ? { citations: next.result.citations } : {}),
                  },
              requestOwner,
            );
            setLastAnswer(
              { success: next, cursorSource: remoteCursor ? 'remote' : cursor ? 'device' : 'none' },
              requestOwner,
            );
            const nextUntil = next.kind === 'answer' ? parsePubchiCursor(next.result.continuation?.until) : null;
            if (
              !catchUp ||
              next.kind !== 'answer' ||
              next.result.owner !== requestOwner ||
              !next.result.continuation?.complete ||
              !nextUntil ||
              (cursor !== null && Date.parse(nextUntil) <= Date.parse(cursor))
            ) {
              return;
            }
            // The answer is on screen. Saving the position must not look like more waiting.
            setLoading(false);
            try {
              if (remoteCursorAvailable) await PubchiController.savePubchiCursor(requestOwner, nextUntil);
              else {
                const latest = parsePubchiCursor(readLocalCursor(requestOwner));
                if (!latest || Date.parse(nextUntil) > Date.parse(latest)) writeLocalCursor(requestOwner, nextUntil);
              }
            } catch (error) {
              if (!isCurrent()) return;
              Logger.warn('Failed to save Pubchi catch-up position', { error });
              toast({ variant: 'warning', title: toastText('positionNotSaved'), dismissButton: true });
            }
          } catch (error) {
            if (!isCurrent() || isAbortError(error)) return;
            const code = pubchiQueryErrorCode(error);
            setErrorCode(code);
            toast({ variant: 'error', title: errorText(pubchiErrorCopy(code).messageKey), dismissButton: true });
          }
        },
        () => {
          if (isCurrent()) document.getElementById(QUERY_FORM_FIELDS.QUESTION)?.focus();
        },
      )();
      return ok && isCurrent();
    } finally {
      if (inFlightRequestIdRef.current === requestId) {
        inFlightRequestIdRef.current = 0;
        inFlightRequestKeyRef.current = null;
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  /** Forget the previous failure and any feed proposal. The newest answer goes with its conversation. */
  const reset = () => {
    setFeedResult(undefined);
    setErrorCode(undefined);
  };

  return {
    form,
    submit,
    cancel,
    reset,
    result: feedResult ?? lastAnswer?.success,
    errorCode,
    loading,
    elapsedMs,
    enabled: isPubchiPanelEnabled(),
    pubchiAvailable,
    signingAvailable,
    setupDevice,
    setupLoading,
    cursorSource: lastAnswer?.cursorSource ?? 'none',
  };
}
