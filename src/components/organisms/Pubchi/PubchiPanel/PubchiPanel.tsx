'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useWatch } from 'react-hook-form';
import { Button } from '@/atoms/Button/Button';
import { Link } from '@/atoms/Link/Link';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/atoms/Sheet/Sheet';
import { Typography } from '@/atoms/Typography/Typography';
import type { TFeedCreateParams } from '@/controllers/feed/feed.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useDiscoveredTagSuggestions } from '@/hooks/useDiscoveredTagSuggestions/useDiscoveredTagSuggestions';
import { useEnterSubmit } from '@/hooks/useEnterSubmit/useEnterSubmit';
import { usePubchiEnrollment } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment';
import { usePubchiFeedSession } from '@/hooks/usePubchiFeedSession/usePubchiFeedSession';
import { usePubchiFollowsNobody } from '@/hooks/usePubchiFollowsNobody/usePubchiFollowsNobody';
import { usePubchiQuery } from '@/hooks/usePubchiQuery/usePubchiQuery';
import { pubchiQueryFormDefaults, QUERY_FORM_FIELDS } from '@/hooks/usePubchiQuery/usePubchiQuery.types';
import { parsePostReference } from '@/libs/pubchi/capabilities-v1';
import { type EffectiveTier, effectiveTier } from '@/libs/pubchi/effective-tier';
import { pubchiErrorCopy } from '@/libs/pubchi/error-copy';
import { feedToDraftV2, type InterpretedFeed } from '@/libs/pubchi/feed-map';
import { isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { PUBCHI_QUESTION_MAX_LENGTH } from '@/libs/pubchi/limits';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import { isSamePageLinkClick } from '@/libs/pubchi/same-page-link';
import type { PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import type { Phase0Purpose } from '@/libs/pubchi/schemas/request';
import { pubkyUriToAppHref } from '@/libs/pubchi/uri';
import { cn } from '@/libs/utils/utils';
import { ControlledTextareaField } from '@/molecules/ControlledTextareaField/ControlledTextareaField';
import { RingApprovalDialog } from '@/organisms/RingApprovalDialog/RingApprovalDialog';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiAnswerCard } from '../PubchiAnswerCard/PubchiAnswerCard';
import { PubchiAppliedTagSuggestions } from '../PubchiAppliedTagSuggestions/PubchiAppliedTagSuggestions';
import { PubchiConversation } from '../PubchiConversation/PubchiConversation';
import { PubchiFeedBuilder } from '../PubchiFeedBuilder/PubchiFeedBuilder';
import { PubchiFlyoutHeader } from '../PubchiFlyoutHeader/PubchiFlyoutHeader';
import { PubchiPanelActions } from '../PubchiPanelActions/PubchiPanelActions';
import { PubchiProactiveSuggestions } from '../PubchiProactiveSuggestions/PubchiProactiveSuggestions';
import { PubchiReceivedTags } from '../PubchiReceivedTags/PubchiReceivedTags';
import { PubchiAnswerSkeleton } from './PubchiAnswer.skeleton';
import { PubchiNotice } from './PubchiNotice';
import { PubchiScrollArea } from './PubchiScrollArea';

export const PUBCHI_PANEL_SURFACE = 'pubchi-panel';

const STILL_WORKING_AFTER_MS = 15_000;
const DATABASE_BLOCKED_NOTICE_DELAY_MS = 5_000;

export type PubchiPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PubchiPanel({ open, onOpenChange }: PubchiPanelProps) {
  const ui = useTranslations('PubchiPanel');
  const errorText = useTranslations('PubchiErrors');
  const format = useFormatter();
  const {
    form,
    submit,
    cancel,
    reset,
    result,
    errorCode,
    loading,
    elapsedMs,
    enabled,
    pubchiAvailable,
    signingAvailable,
    setupDevice,
    setupLoading,
    cursorSource,
    canSkip,
    skip,
    skipToNow,
  } = usePubchiQuery();
  const {
    needsReapproval,
    reapprove,
    loading: reapprovalLoading,
    pubchi,
    config,
    loadState,
    retryLoad,
    syncStatus,
    retrySync,
  } = usePubchiEnrollment();
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const prefill = usePubchiStore((state) => state.flyout.prefill);
  const quickQuestionsOpen = usePubchiStore((state) => state.quickQuestionsOpen);
  const conversation = usePubchiStore((state) => state.conversation);
  const conversationGeneration = usePubchiStore((state) => state.conversationGeneration);
  const proactiveSuggestions = usePubchiStore((state) => state.proactiveSuggestions);
  const clearConversation = usePubchiStore((state) => state.clearConversation);
  const setQuickQuestionsOpen = usePubchiStore((state) => state.setQuickQuestionsOpen);
  const showDatabaseBlockedNotice = useDatabaseBlockedNotice();
  const question = useWatch({ control: form.control, name: QUERY_FORM_FIELDS.QUESTION }) ?? '';
  const questionOverLimit = question.length > PUBCHI_QUESTION_MAX_LENGTH;
  const postReference = parsePostReference(question);
  const [suggestionTarget, setSuggestionTarget] = useState<PubchiTarget | undefined>();
  const [prefilledQuestion, setPrefilledQuestion] = useState<string>();
  const [approvalOpen, setApprovalOpen] = useState(false);
  // The builder mounts again for every proposal, so what the last request was about is kept here.
  const [interpretedFrom, setInterpretedFrom] = useState<InterpretedFeed>();
  const [settingUpBrowser, setSettingUpBrowser] = useState(false);
  const preparedPrefillRef = useRef<{ prefill: typeof prefill; generation: number } | undefined>(undefined);
  // The last text that was sent or filled in by a button. Only other text is a draft the user wrote.
  const usedQuestionRef = useRef('');
  const latestExchangeRef = useRef<HTMLElement>(null);

  const isOwnPrefill = prefill?.ownerPubky === currentUserPubky;
  const editFeedId = open && isOwnPrefill ? prefill?.feedId : undefined;
  const builder = usePubchiFeedSession({ editFeedId, result, onOpened: () => onOpenChange(false) });

  const answer = result?.kind === 'answer' || result?.kind === 'query' ? result : undefined;
  const followsNobody = usePubchiFollowsNobody(
    open && answer?.kind === 'answer' && answer.result.evidence.length === 0,
  );
  const {
    suggestions: discoveredSuggestions,
    revert: revertDiscoveredSuggestion,
    reconcile: reconcileDiscoveredSuggestion,
  } = useDiscoveredTagSuggestions(
    currentUserPubky,
    suggestionTarget?.uri,
    open,
    answer?.kind === 'answer' ? answer.binding?.recordId : undefined,
  );

  // Without settings that were really read, the level is unknown, and "Read-only" would be a guess.
  const currentTier: EffectiveTier | undefined =
    needsReapproval || config || loadState === 'ready'
      ? effectiveTier({
          desired: config?.tier ?? 'read-only',
          ceiling: 'assisted',
          sessionCoversPubchi: !needsReapproval,
        })
      : undefined;
  // A reload can empty the settings for a moment. The level the user already saw stays until the new one is known.
  const [knownTier, setKnownTier] = useState(currentTier);
  const tier = config || needsReapproval ? currentTier : (knownTier ?? currentTier);

  useEffect(() => {
    if (config || needsReapproval) setKnownTier(currentTier);
  }, [config, currentTier, needsReapproval]);

  useEffect(() => {
    if (!open) {
      if (prefill) PubchiController.consumePrefill(currentUserPubky);
      preparedPrefillRef.current = undefined;
      setSuggestionTarget(undefined);
      setPrefilledQuestion(undefined);
      return;
    }
    if (!prefill) return;
    if (!isOwnPrefill) {
      PubchiController.consumePrefill(currentUserPubky);
      return;
    }
    // The feed session opens the builder and closes the panel, which also drops this prefill.
    if (prefill.feedId) return;
    if (preparedPrefillRef.current?.prefill !== prefill) {
      preparedPrefillRef.current = { prefill, generation: conversationGeneration };
      usedQuestionRef.current = prefill.question;
      setSuggestionTarget(prefill.target);
      setPrefilledQuestion(prefill.question);
      form.setValue(QUERY_FORM_FIELDS.QUESTION, prefill.question, { shouldValidate: true });
      document.getElementById(QUERY_FORM_FIELDS.QUESTION)?.focus();
    } else if (
      preparedPrefillRef.current.generation !== conversationGeneration ||
      form.getValues(QUERY_FORM_FIELDS.QUESTION) !== prefill.question
    ) {
      // Editing the question or resetting its context cancels the queued action.
      PubchiController.consumePrefill(currentUserPubky);
      return;
    }
    // A freshly mounted query hook prepares its signer asynchronously. Keep the
    // action in the store until it can submit, and consume it before submitting
    // so a readiness rerender cannot start a duplicate request.
    const send = prefill.submit || prefill.source === 'post-menu';
    if (send && !signingAvailable) return;
    const next = PubchiController.consumePrefill(currentUserPubky);
    if (!next || !send) return;
    void submit(next.purpose ?? 'ask', next.target ? { target: next.target } : undefined);
  }, [conversationGeneration, currentUserPubky, form, isOwnPrefill, open, prefill, question, signingAvailable, submit]);

  useEffect(() => {
    const isAboutTarget =
      suggestionTarget?.kind === 'user'
        ? question === PUBCHI_QUESTIONS.suggestUserTags
        : suggestionTarget?.kind === 'post' &&
          (question === PUBCHI_QUESTIONS.suggestPostTags || question === PUBCHI_QUESTIONS.summarizeThread);
    if (!prefilledQuestion || !question || question === prefilledQuestion || isAboutTarget) return;
    setSuggestionTarget(undefined);
    setPrefilledQuestion(undefined);
  }, [prefilledQuestion, question, suggestionTarget]);

  const actionsDisabled = loading || setupLoading || !signingAvailable || questionOverLimit;

  const fillQuestion = (text: string) => {
    usedQuestionRef.current = text;
    form.setValue(QUERY_FORM_FIELDS.QUESTION, text, { shouldValidate: true });
  };
  const sendQuestion = (purpose: Phase0Purpose, target?: PubchiTarget): Promise<boolean> => {
    PubchiController.consumePrefill(currentUserPubky);
    return submit(purpose, target ? { target } : undefined);
  };
  const askTypedQuestion = async () => {
    usedQuestionRef.current = question.trim();
    // The target belongs to the question it was selected for. A selected profile is only for tag suggestions.
    const keepsTarget = suggestionTarget?.kind === 'post' || question === PUBCHI_QUESTIONS.suggestUserTags;
    await sendQuestion('ask', keepsTarget ? suggestionTarget : undefined);
  };
  const askAboutTarget = (target: PubchiTarget, text: string) => {
    setSuggestionTarget(target);
    setPrefilledQuestion(text);
    fillQuestion(text);
    void sendQuestion('ask', target);
  };
  const showNewer = (since: string) => {
    PubchiController.consumePrefill(currentUserPubky);
    fillQuestion(PUBCHI_QUESTIONS.missed);
    void submit('ask', { since });
  };
  const startConversation = () => {
    PubchiController.consumePrefill(currentUserPubky);
    setSuggestionTarget(undefined);
    setPrefilledQuestion(undefined);
    usedQuestionRef.current = '';
    form.reset(pubchiQueryFormDefaults);
    reset();
    clearConversation();
  };
  const setUpBrowser = async () => {
    setSettingUpBrowser(true);
    await setupDevice(true);
    setSettingUpBrowser(false);
  };
  const openFeedBuilder = () => {
    const typed = question.trim();
    reset();
    builder.start(typed === usedQuestionRef.current ? '' : typed);
  };
  const interpretFeed = async (description: string, onScreen?: TFeedCreateParams) => {
    const { existingFeed } = builder;
    const previousQuestion = question;
    // The service reads a current feed only together with its id, so a new feed is described from scratch each time.
    const change =
      existingFeed && onScreen
        ? {
            targetFeedId: existingFeed.id,
            currentFeed: feedToDraftV2(onScreen, { name: existingFeed.name, request: description }),
          }
        : undefined;
    setInterpretedFrom(change && onScreen ? { draft: change.currentFeed, layout: onScreen.layout } : undefined);
    builder.setDescription(description);
    form.setValue(QUERY_FORM_FIELDS.QUESTION, description, { shouldValidate: true });
    const interpreted = await submit('build-feed', {
      proposalVersion: 2,
      ...change,
    });
    if (!interpreted) form.setValue(QUERY_FORM_FIELDS.QUESTION, previousQuestion, { shouldValidate: true });
  };
  const handleKeyDown = useEnterSubmit(() => !actionsDisabled, askTypedQuestion, { requireModifier: true });

  if (!enabled || !isPubchiPanelEnabled()) {
    return null;
  }

  const contextTarget: PubchiTarget | undefined =
    suggestionTarget ?? (postReference ? { kind: 'post', uri: postReference.uri } : undefined);
  const contextHref = contextTarget ? pubkyUriToAppHref(contextTarget.uri, currentUserPubky) : null;
  const queryError = errorCode ? pubchiErrorCopy(errorCode) : undefined;
  const queryErrorText = queryError ? errorText(queryError.messageKey) : undefined;
  const builderErrorText = loading
    ? undefined
    : result?.kind === 'feed'
      ? ui('oldFeedFormat')
      : result?.kind === 'feed-unsupported'
        ? errorText(pubchiErrorCopy(result.code).messageKey)
        : queryErrorText;
  const workingText = ui(elapsedMs >= STILL_WORKING_AFTER_MS ? 'stillWorking' : 'working');
  // The first check runs by itself and usually succeeds, so ask for help only after it has settled.
  const browserChecked = settingUpBrowser || (!setupLoading && (pubchiAvailable || loadState === 'ready'));
  const browserNotSetUp = browserChecked && !signingAvailable && !needsReapproval && pubchiAvailable !== false;
  const latestAnswer =
    answer?.kind === 'answer' ? (
      <PubchiAnswerCard
        answer={answer.result}
        binding={answer.binding}
        currentUserPubky={currentUserPubky}
        cursorSource={cursorSource}
        catchUp={{
          canAsk: !loading && !setupLoading && signingAvailable,
          skip,
          onShowNewer: showNewer,
          onSkip: canSkip ? () => void skipToNow() : undefined,
        }}
        visible={open}
        tier={tier}
        showSources={config?.summary.include_sources !== false}
        followsNobody={followsNobody}
      />
    ) : answer ? (
      <PubchiReceivedTags
        result={answer.result}
        currentUserPubky={currentUserPubky}
        showSources={config?.summary.include_sources !== false}
      />
    ) : undefined;

  return (
    <>
      <Sheet
        open={open && !editFeedId}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) cancel();
          onOpenChange(nextOpen);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col p-0 outline-none sm:max-w-md"
          onOpenAutoFocus={(event) => {
            // The default is the first button. That one is above the newest answer, so focusing it scrolls away from
            // the answer. The question field would open the keyboard over it on a phone.
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <div
            data-surface={PUBCHI_PANEL_SURFACE}
            data-testid={PUBCHI_PANEL_SURFACE}
            className="flex min-h-0 min-w-0 flex-1 flex-col wrap-anywhere"
            onClick={(event) => {
              if (isSamePageLinkClick(event)) onOpenChange(false);
            }}
          >
            <div className="flex max-h-[50dvh] shrink-0 flex-col gap-3 overflow-y-auto border-b px-4 pt-4 pb-3">
              <SheetHeader className="space-y-1 pr-8 text-left">
                <SheetTitle className="flex items-center gap-2">
                  <Bot aria-hidden="true" className="size-5" />
                  Pubchi
                </SheetTitle>
                <SheetDescription>
                  {ui(tier === 'assisted' ? 'subtitleAssisted' : tier ? 'subtitleReadOnly' : 'subtitle')}
                </SheetDescription>
              </SheetHeader>
              {pubchi || loadState !== 'error' ? (
                <PubchiFlyoutHeader
                  pubchi={pubchi}
                  loading={loadState === 'loading' && pubchiAvailable !== false}
                  tier={tier}
                  missedCount={proactiveSuggestions.length}
                />
              ) : null}
              {showDatabaseBlockedNotice ? <PubchiNotice text={ui('databaseBlocked')} /> : null}
              {loadState === 'error' ? (
                <PubchiNotice
                  testId="pubchi-load-error"
                  text={ui('loadFailed')}
                  action={ui('retry')}
                  onAction={() => {
                    retryLoad();
                    void setupDevice();
                  }}
                />
              ) : null}
              {needsReapproval ? (
                <PubchiNotice
                  testId="pubchi-degraded-session"
                  text={ui('approvalNeeded')}
                  action={ui('reapprove')}
                  disabled={reapprovalLoading}
                  onAction={() => setApprovalOpen(true)}
                />
              ) : null}
              {browserNotSetUp ? (
                <PubchiNotice
                  testId="pubchi-signing-unavailable"
                  text={ui('browserNotSetUp')}
                  action={ui(settingUpBrowser ? 'settingUp' : 'setUpBrowser')}
                  actionTestId="pubchi-setup-device"
                  disabled={settingUpBrowser}
                  onAction={() => void setUpBrowser()}
                />
              ) : null}
              {syncStatus === 'error' ? (
                <PubchiNotice text={ui('syncFailed')} action={ui('retrySync')} onAction={retrySync} />
              ) : syncStatus === 'rate-limited' ? (
                <PubchiNotice text={ui('syncPaused')} />
              ) : null}
            </div>

            <PubchiScrollArea latestRef={latestExchangeRef} newest={answer} showEnd={loading || Boolean(errorCode)}>
              <PubchiProactiveSuggestions
                suggestions={proactiveSuggestions}
                currentUserPubky={currentUserPubky}
                onDismiss={(suggestionId) => PubchiController.dismissProactiveSuggestion(suggestionId)}
              />
              {conversation.turns.length > 0 || latestAnswer ? (
                <PubchiConversation
                  turns={conversation.turns}
                  generation={conversationGeneration}
                  latestAnswer={latestAnswer}
                  latestRef={latestExchangeRef}
                  currentUserPubky={currentUserPubky}
                  onNew={startConversation}
                />
              ) : loading ? null : (
                <Typography size="sm" data-testid="pubchi-empty-conversation" className="text-muted-foreground">
                  {ui('empty')}
                </Typography>
              )}
              {suggestionTarget ? (
                <PubchiAppliedTagSuggestions
                  suggestions={discoveredSuggestions}
                  onRevert={(applicationId) => void revertDiscoveredSuggestion(applicationId)}
                  onReconcile={(applicationId) => void reconcileDiscoveredSuggestion(applicationId)}
                />
              ) : null}
              {loading ? <PubchiAnswerSkeleton status={workingText} elapsedMs={elapsedMs} onCancel={cancel} /> : null}
              {queryError ? (
                <div
                  data-testid="pubchi-error"
                  role="alert"
                  className="flex flex-col gap-1 rounded-lg border border-destructive/40 bg-destructive/10 p-3"
                >
                  <Typography size="sm">{queryErrorText}</Typography>
                  {queryError.settingsLink ? (
                    <Link href={queryError.settingsLink} className="underline">
                      {ui('openSettings')}
                    </Link>
                  ) : null}
                  {queryError.supportCode ? (
                    <Typography size="xs" className="text-muted-foreground">
                      {ui('supportCode', { code: queryError.supportCode })}
                    </Typography>
                  ) : null}
                </div>
              ) : null}
            </PubchiScrollArea>
            <div role="status" className="sr-only" data-testid="pubchi-live-region">
              {loading ? workingText : answer && !queryError ? ui('answerReady') : null}
            </div>

            <form
              className="flex shrink-0 flex-col gap-2 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
              onKeyDown={handleKeyDown}
              onSubmit={(event) => {
                event.preventDefault();
                void askTypedQuestion();
              }}
            >
              {contextTarget ? (
                <div className="flex flex-wrap items-center gap-2" data-testid="pubchi-context">
                  {contextHref ? (
                    <Link href={contextHref} className="mr-auto py-1 underline">
                      {ui(contextTarget.kind === 'post' ? 'selectedThread' : 'selectedProfile')}
                    </Link>
                  ) : (
                    <Typography size="sm" className="mr-auto">
                      {ui(contextTarget.kind === 'post' ? 'selectedThread' : 'selectedProfile')}
                    </Typography>
                  )}
                  {contextTarget.kind === 'post' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="pubchi-summarize-thread"
                      disabled={actionsDisabled}
                      onClick={() => askAboutTarget(contextTarget, PUBCHI_QUESTIONS.summarizeThread)}
                    >
                      {ui('summarizeThread')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="pubchi-suggest-tags"
                    disabled={actionsDisabled}
                    onClick={() =>
                      askAboutTarget(
                        contextTarget,
                        contextTarget.kind === 'post'
                          ? PUBCHI_QUESTIONS.suggestPostTags
                          : PUBCHI_QUESTIONS.suggestUserTags,
                      )
                    }
                  >
                    {ui('suggestTags')}
                  </Button>
                </div>
              ) : null}
              <div className="relative">
                <ControlledTextareaField
                  name={QUERY_FORM_FIELDS.QUESTION}
                  control={form.control}
                  label={ui('question')}
                  placeholder={ui('questionPlaceholder')}
                  rows={2}
                  textareaClassName="h-16 px-3 py-2"
                />
                <Typography
                  size="xs"
                  data-testid="pubchi-question-count"
                  className={cn(
                    'absolute top-0 right-0',
                    questionOverLimit ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {format.number(question.length)}/{format.number(PUBCHI_QUESTION_MAX_LENGTH)}
                </Typography>
              </div>
              {questionOverLimit ? (
                <Typography size="sm" data-testid="pubchi-question-over-limit" className="text-destructive">
                  {ui('questionTooLong', { max: PUBCHI_QUESTION_MAX_LENGTH })}
                </Typography>
              ) : null}
              <PubchiPanelActions
                disabled={actionsDisabled}
                onSelect={(text, purpose) => {
                  fillQuestion(text);
                  void sendQuestion(purpose);
                }}
                quickQuestionsOpen={quickQuestionsOpen}
                onQuickQuestionsOpenChange={setQuickQuestionsOpen}
                onBuildFeed={openFeedBuilder}
              />
            </form>
          </div>
        </SheetContent>
      </Sheet>
      <RingApprovalDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        onApproved={(session) => reapprove(session)}
      />
      {builder.open ? (
        <PubchiFeedBuilder
          key={builder.revision}
          proposal={builder.proposal}
          interpreting={loading}
          interpretationError={builderErrorText}
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) builder.close();
          }}
          existingFeed={builder.existingFeed}
          interpretedFrom={interpretedFrom}
          initialDescription={builder.description}
          onInterpret={interpretFeed}
          tier={tier}
        />
      ) : null}
    </>
  );
}

/** Another tab can hold the Pubchi database during an upgrade. Short waits are normal and stay silent. */
function useDatabaseBlockedNotice(): boolean {
  const blocked = usePubchiStore((state) => state.databaseBlocked);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!blocked) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), DATABASE_BLOCKED_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [blocked]);
  return visible;
}
