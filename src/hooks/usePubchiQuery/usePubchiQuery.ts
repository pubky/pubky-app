'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { useLocalizedForm } from '@/i18n/useLocalizedFormResolver';
import { Logger } from '@/libs/logger/logger';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import { readLocalCursor, writeLocalCursor } from '@/libs/pubchi/capabilities-v1';
import { MAX_CONVERSATION_TURN_CODE_POINTS } from '@/libs/pubchi/conversation-limits';
import { correctedSummary } from '@/libs/pubchi/corrected-summary';
import { isCutCatchUp, parsePubchiCursor } from '@/libs/pubchi/cursor';
import { pubchiErrorCopy, pubchiQueryErrorCode } from '@/libs/pubchi/error-copy';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { parseTagQuestion, PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import { isPubchiKnownAnswerBasis, type PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import type { Conversation, PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import { receivedTagsReply } from '@/libs/pubchi/who-tagged-me';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { type PubchiLastAnswer, type StoredConversationTurn, usePubchiStore } from '@/stores/pubchi/pubchi.store';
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
 * start of an answer, because that is where it names its subject. The service refuses any other field.
 */
function conversationForRequest(turns: StoredConversationTurn[]): Conversation {
  return {
    turns: turns.map(({ role, text, basis, citations }) =>
      role === 'user'
        ? { role, text }
        : {
            role,
            text: Array.from(text).slice(0, MAX_CONVERSATION_TURN_CODE_POINTS).join(''),
            ...(basis && isPubchiKnownAnswerBasis(basis) ? { basis } : {}),
            ...(citations ? { citations } : {}),
          },
    ),
  };
}

type AnswerSuccess = PubchiLastAnswer['success'];
type FeedSuccess = Exclude<PubchiQuerySuccess, AnswerSuccess>;

function isAnswer(success: PubchiQuerySuccess): success is AnswerSuccess {
  return success.kind === 'answer' || success.kind === 'query';
}

/** The catch-up place is kept on the homeserver when the sign-in allows it, and otherwise in this browser. */
function savesPlaceRemotely(): boolean {
  const capabilities = useAuthStore.getState().selectSession()?.info.capabilities ?? [];
  return sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY);
}

/** Never moves a saved place back. */
async function savePlace(owner: string, until: string, remote: boolean): Promise<void> {
  if (remote) return PubchiController.commitUpdatePubchiCursor(owner, until);
  const latest = parsePubchiCursor(readLocalCursor(owner));
  if (!latest || Date.parse(until) > Date.parse(latest)) writeLocalCursor(owner, until);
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
  const [skipping, setSkipping] = useState<PubchiAnswerV1 | undefined>(undefined);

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
        // The panel's other hook opens the Pubchi at the same time, and both take the same pass.
        const { pubchi, ready } = explicit
          ? { pubchi: await PubchiController.fetchPubchi(), ready: false }
          : await PubchiController.openPubchi();
        if (!setup.isCurrent()) return false;
        const available = Boolean(pubchi?.verified);
        setPubchiAvailable(available);
        if (!available) return false;
        return explicit ? await PubchiController.setUpDevice() : ready;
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
    options: {
      /**
       * The text of a button. Without it the question comes from the field. A draft in the field stays there, and an
       * empty field gets this text when the request fails.
       */
      question?: string;
      proposalVersion?: 2;
      targetFeedId?: string;
      currentFeed?: unknown;
      target?: PubchiTarget;
      /** Go on with the newest catch-up from here. The saved place stays where it is. */
      since?: string;
    } = {},
  ): Promise<boolean> => {
    if (!isPubchiPanelEnabled()) return false;
    const setup = deviceSetupRef.current;
    const auth = useAuthStore.getState();
    if (!setup?.isCurrent() || auth.currentUserPubky !== owner || auth.generation !== generation) return false;
    const { question: buttonQuestion, ...requestOptions } = options;
    const submittedQuestion = buttonQuestion ?? form.getValues(QUERY_FORM_FIELDS.QUESTION);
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
    const fail = (code: string) => {
      setErrorCode(code);
      // The quick question that failed is nowhere on screen. In an empty field, Ask can send it again. The next part of
      // a catch-up has its own button, and without its start it would be another question.
      const isFieldEmpty = !form.getValues(QUERY_FORM_FIELDS.QUESTION).trim();
      if (buttonQuestion && !requestOptions.since && isFieldEmpty) {
        form.setValue(QUERY_FORM_FIELDS.QUESTION, buttonQuestion, { shouldValidate: true });
      }
    };
    const send = async (rawQuestion: string) => {
      if (!isCurrent()) return;
      const tagQuestion = purpose === 'ask' ? parseTagQuestion(rawQuestion) : undefined;
      if (tagQuestion && requestOptions.target?.kind !== tagQuestion.kind) {
        setErrorCode(tagQuestion.kind === 'post' ? 'TAG_POST_MISSING' : 'TAG_PROFILE_MISSING');
        return;
      }
      try {
        const ready = setup.pending ? await setup.pending : setup.ready;
        if (!isCurrent()) return;
        if (!ready) {
          fail('BROWSER_NOT_SET_UP');
          return;
        }
        const catchUp = purpose === 'ask' && rawQuestion === PUBCHI_QUESTIONS.missed;
        const { since, ...bodyOptions } = requestOptions;
        // Only a catch-up from the saved place may move that place. The next part of it is one too, but the next
        // part of a typed question is not: that one began later, and nobody saw what came before.
        const savesPlace =
          catchUp && (since === undefined || usePubchiStore.getState().lastAnswer?.savesPlace === true);
        const remoteCursorAvailable = Boolean(owner && savesPlace && savesPlaceRemotely());
        const requestOwner = owner;
        const remoteCursor = remoteCursorAvailable
          ? parsePubchiCursor(await PubchiController.fetchPubchiCursor())
          : null;
        if (!isCurrent()) return;
        const savedCursor = remoteCursor ?? (owner && savesPlace ? parsePubchiCursor(readLocalCursor(owner)) : null);
        const cursor = (catchUp && parsePubchiCursor(since)) || savedCursor;
        const { turns } = usePubchiStore.getState().conversation;
        // An approval compares the question with the answer, and the service answers a tag question by its fixed text.
        const sentQuestion = tagQuestion
          ? PUBCHI_QUESTIONS[tagQuestion.kind === 'post' ? 'suggestPostTags' : 'suggestUserTags']
          : rawQuestion;
        const next = await PubchiController.fetchPubchiQuery({
          question: cursor ? `What did I miss since ${new Date(cursor).toISOString()}` : sentQuestion,
          purpose,
          signal: controller.signal,
          ...(purpose === 'ask' ? { conversation: conversationForRequest(turns) } : {}),
          ...(purpose === 'build-feed' ? { proposalVersion: 2 as const } : {}),
          ...bodyOptions,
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
            ? {
                role: 'assistant',
                text: receivedTagsReply(next.result.items),
                basis: 'graph',
                receivedTags: next.result,
              }
            : {
                role: 'assistant',
                text: correctedSummary(next.result),
                ...(next.result.basis ? { basis: next.result.basis } : {}),
                ...(next.result.citations ? { citations: next.result.citations } : {}),
              },
          requestOwner,
        );
        setLastAnswer(
          { success: next, cursorSource: remoteCursor ? 'remote' : savedCursor ? 'device' : 'none', savesPlace },
          requestOwner,
        );
        const nextUntil = next.kind === 'answer' ? parsePubchiCursor(next.result.continuation?.until) : null;
        if (
          !savesPlace ||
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
          await savePlace(requestOwner, nextUntil, remoteCursorAvailable);
        } catch (error) {
          if (!isCurrent()) return;
          Logger.warn('Failed to save Pubchi catch-up position', { error });
          toast({ variant: 'warning', title: toastText('positionNotSaved'), dismissButton: true });
        }
      } catch (error) {
        if (!isCurrent() || isAbortError(error)) return;
        const code = pubchiQueryErrorCode(error);
        fail(code);
        toast({ variant: 'error', title: errorText(pubchiErrorCopy(code).messageKey), dismissButton: true });
      }
    };
    try {
      if (buttonQuestion === undefined) {
        await form.handleSubmit(
          (values) => send(values[QUERY_FORM_FIELDS.QUESTION]),
          () => {
            if (isCurrent()) document.getElementById(QUERY_FORM_FIELDS.QUESTION)?.focus();
          },
        )();
      } else {
        // The field takes no part in this request, so an earlier complaint about it goes and none is added.
        form.clearErrors(QUERY_FORM_FIELDS.QUESTION);
        await send(buttonQuestion);
      }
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

  const lastResult = lastAnswer?.success.kind === 'answer' ? lastAnswer.success.result : undefined;
  const canSkip = lastAnswer?.savesPlace === true;
  const isSkipping = lastResult !== undefined && skipping === lastResult;
  const skip: 'saving' | 'saved' | undefined = lastAnswer?.skipped ? 'saved' : isSkipping ? 'saving' : undefined;

  /**
   * Leave out the rest of the newest catch-up answer, if it was cut. Only this request of the user may save a place
   * past an incomplete answer: anything else would drop events without a word.
   */
  const skipToNow = async (): Promise<void> => {
    const until = parsePubchiCursor(lastResult?.continuation?.until);
    if (!owner || !lastAnswer || !lastResult || !until || !canSkip || skip) return;
    if (lastResult.owner !== owner || !isCutCatchUp(lastResult)) return;
    const isCurrent = () => {
      const auth = useAuthStore.getState();
      return auth.currentUserPubky === owner && auth.generation === generation;
    };
    if (!isCurrent()) return;
    setSkipping(lastResult);
    try {
      await savePlace(owner, until, savesPlaceRemotely());
      // In the store, so the panel does not offer the same part again after it was closed.
      if (usePubchiStore.getState().lastAnswer === lastAnswer) setLastAnswer({ ...lastAnswer, skipped: true }, owner);
    } catch (error) {
      setSkipping(undefined);
      if (!isCurrent()) return;
      Logger.warn('Failed to save Pubchi catch-up position', { error });
      toast({ variant: 'warning', title: toastText('positionNotSaved'), dismissButton: true });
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
    canSkip,
    skip,
    skipToNow,
  };
}
