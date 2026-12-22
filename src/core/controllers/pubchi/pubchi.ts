import type { Session } from '@synonymdev/pubky';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import type {
  CreatedPubchi,
  DiscoveredTagSuggestion,
  LoadedPubchi,
  OpenedPubchi,
  PubchiBindingRecordResult,
  PubchiQuerySuccess,
} from '@/application/pubchi/pubchi.types';
import { PUBCHI_CAPABILITIES } from '@/config/auth';
import { AuthController } from '@/controllers/auth/auth';
import { FeedController } from '@/controllers/feed/feed';
import { PostController } from '@/controllers/post/post';
import { TagController } from '@/controllers/tag/tag';
import { AuthErrorCode, ClientErrorCode, NetworkErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { isAppError, isDatabaseError, isRateLimitError, isRetryable } from '@/libs/error/error.utils';
import { Identity } from '@/libs/identity/identity';
import { commitContentForDraftPost } from '@/libs/pubchi/draft-post';
import { isPubchiEnabled, isPubchiPanelEnabled } from '@/libs/pubchi/flags';
import { isProactiveEnabled, persistDismissedId } from '@/libs/pubchi/proactive';
import { type PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { type PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { type FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { isPubkyId } from '@/libs/pubchi/schemas/pubky';
import { type PubchiSuggestionV1 } from '@/libs/pubchi/schemas/suggestion';
import { parsePubchiTarget } from '@/libs/pubchi/uri';
import { buildCompositeId } from '@/models/models.utils';
import type { TGenerateAuthUrlResult } from '@/services/homeserver/homeserver.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { type PubchiFlyoutPrefill, usePubchiStore } from '@/stores/pubchi/pubchi.store';
import type {
  TApplyFeedParams,
  TApplyFeedResult,
  TConfirmPubchiBackupParams,
  TCreatePubchiParams,
  TPubchiQueryParams,
} from './pubchi.types';
import { PUBCHI_SYNC_MAX_AGE_MS, publishPubchiSync, subscribeToPubchiSync } from './pubchi-sync';

export class PubchiController {
  private constructor() {}

  static openFlyout(prefill?: Omit<PubchiFlyoutPrefill, 'ownerPubky'>): void {
    usePubchiStore.getState().openFlyout(prefill, useAuthStore.getState().currentUserPubky);
  }

  static closeFlyout(): void {
    usePubchiStore.getState().closeFlyout();
  }

  static openFeedBuilder(proposal?: FeedProposalV2): void {
    usePubchiStore.getState().openFeedBuilder(proposal);
  }

  static closeFeedBuilder(): void {
    usePubchiStore.getState().closeFeedBuilder();
  }

  static consumePrefill(ownerPubky = useAuthStore.getState().currentUserPubky): PubchiFlyoutPrefill | undefined {
    return usePubchiStore.getState().consumePrefill(ownerPubky);
  }

  static async createPubchi(params: TCreatePubchiParams): Promise<CreatedPubchi> {
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'createPubchi',
      });
    }
    const auth = useAuthStore.getState();
    const owner = auth.selectCurrentUserPubky();
    const capabilities = auth.selectSession()?.info.capabilities ?? [];
    const created = await this.trackSave(() =>
      PubchiApplication.createPubchi({ owner, displayName: params.displayName, capabilities }),
    );
    const { phrase: _phrase, browserReady: _browserReady, ...loaded } = created;
    if (useAuthStore.getState().currentUserPubky === owner) {
      usePubchiStore.getState().setPubchi(loaded, owner);
    }
    publishPubchiSync(owner, 'created');
    // The creation registers this browser too, and Settings can have been opened again meanwhile.
    publishPubchiSync(owner, 'devices-changed');
    return created;
  }

  static async loadPubchi(): Promise<LoadedPubchi | undefined> {
    if (!isPubchiEnabled()) return undefined;
    const { currentUserPubky: owner, generation, isLoggingOut } = useAuthStore.getState();
    if (!owner || isLoggingOut) return undefined;
    const isLatest = this.captureSaveRevision(owner);
    const pubchi = await PubchiApplication.loadPubchi(owner);
    if (!this.isSetupSessionCurrent(owner, generation)) return undefined;
    this.showLoadedPubchi(pubchi, owner, isLatest());
    return pubchi;
  }

  /** The Pubchi, its config and this browser's permission. Openings that overlap share one pass. */
  static async openPubchi(): Promise<OpenedPubchi> {
    const { currentUserPubky: owner, generation, isLoggingOut } = useAuthStore.getState();
    if (!isPubchiEnabled() || !owner || isLoggingOut) return { pubchi: undefined, ready: false };
    const isLatest = this.captureSaveRevision(owner);
    const opened = await PubchiApplication.openPubchi(owner, generation, usePubchiStore.getState().saveRevision, () =>
      this.announceDevice(owner, generation),
    );
    if (!this.isSetupSessionCurrent(owner, generation)) return { pubchi: undefined, ready: false };
    this.showLoadedPubchi(opened.pubchi, owner, isLatest());
    if (opened.config !== undefined && isLatest()) usePubchiStore.getState().setConfig(opened.config, owner);
    return opened;
  }

  /** A read that a save overtook has the old name. It still counts while nothing else was loaded. */
  private static showLoadedPubchi(pubchi: LoadedPubchi | undefined, owner: string, isLatest: boolean): void {
    const store = usePubchiStore.getState();
    const known = store.ownerPubky === owner && store.pubchiLoaded ? store.pubchi : undefined;
    const keepName = !isLatest && known !== undefined && known.bot === pubchi?.bot;
    store.setPubchi(keepName ? { ...pubchi!, displayName: known.displayName } : pubchi, owner);
  }

  /** `owner:generation` whose saved settings were read once and had proactive suggestions off. */
  private static proactiveOffFor: string | null = null;

  static async runAppOpenProactive(): Promise<PubchiSuggestionV1[]> {
    if (!isPubchiEnabled() || !isPubchiPanelEnabled()) return [];
    const { currentUserPubky: owner, generation } = useAuthStore.getState();
    const store = usePubchiStore.getState();
    if (!owner || store.ownerPubky !== owner || !store.pubchi) return [];
    // Off is remembered, so returning to the tab sends no request. Turning it on in Settings updates the store.
    const key = `${owner}:${generation}`;
    const off = store.config ? !isProactiveEnabled(store.config) : this.proactiveOffFor === key;
    const isCurrent = this.captureQueryGeneration(owner);
    const suggestions = off ? null : await PubchiApplication.runAppOpenProactive(owner, isCurrent);
    if (!isCurrent()) return [];
    if (suggestions === null) this.proactiveOffFor = key;
    usePubchiStore.getState().setProactiveSuggestions(suggestions ?? [], owner);
    return suggestions ?? [];
  }

  static dismissProactiveSuggestion(suggestionId: string): void {
    const owner = useAuthStore.getState().currentUserPubky;
    if (!owner) return;
    persistDismissedId(owner, suggestionId);
    const store = usePubchiStore.getState();
    if (store.ownerPubky !== owner) return;
    store.setProactiveSuggestions(
      store.proactiveSuggestions.filter((item) => item.suggestion_id !== suggestionId),
      owner,
    );
  }

  static async confirmBackup(params: TConfirmPubchiBackupParams): Promise<LoadedPubchi> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const pubchi = await this.trackSave(() => PubchiApplication.confirmBackup({ owner, ...params }));
    if (useAuthStore.getState().currentUserPubky === owner) {
      usePubchiStore.getState().setPubchi(pubchi, owner);
    }
    publishPubchiSync(owner, 'config-saved');
    return pubchi;
  }

  static async commitDeleteBinding(params: { bot?: string } = {}): Promise<void> {
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'commitDeleteBinding',
      });
    }
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    if (params.bot !== undefined && !isPubkyId(params.bot.trim())) {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'INVALID_PUBKY', {
        service: ErrorService.Pubchi,
        operation: 'commitDeleteBinding',
      });
    }
    const requestedBot = params.bot?.trim();
    if (requestedBot) {
      await PubchiApplication.commitDeleteBinding({ owner: ownerAtStart, bot: requestedBot });
      if (useAuthStore.getState().currentUserPubky === ownerAtStart) usePubchiStore.getState().clear();
      publishPubchiSync(ownerAtStart, 'removed', requestedBot);
      return;
    }
    const binding = await PubchiApplication.getActiveBinding(ownerAtStart);
    const remote = await PubchiApplication.loadPubchi(ownerAtStart);
    const bot = remote?.bot ?? binding?.bot;
    if (!bot) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_NOT_FOUND', {
        service: ErrorService.Pubchi,
        operation: 'commitDeleteBinding',
      });
    }
    await PubchiApplication.commitDeleteBinding({ owner: ownerAtStart, bot });
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) usePubchiStore.getState().clear();
    publishPubchiSync(ownerAtStart, 'removed', bot);
  }

  /**
   * Network-only query. Signs `RequestObjectV2` with the non-extractable
   * device CryptoKey and POSTs to the Pubchi API. The service never receives
   * a session or the account key.
   */
  static async fetchPubchiQuery(params: TPubchiQueryParams): Promise<PubchiQuerySuccess> {
    if (!isPubchiPanelEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'fetchPubchiQuery',
      });
    }
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const isCurrent = this.captureQueryGeneration(owner);
    const { context, config } =
      params.purpose === 'who-tagged-me'
        ? { context: null, config: null }
        : await untilAborted(this.getRequestPreferences(owner), params.signal);
    params.signal?.throwIfAborted();
    return PubchiApplication.query({
      owner,
      isCurrent,
      ...(params.signal ? { signal: params.signal } : {}),
      question: params.question,
      purpose: params.purpose,
      ...(params.purpose === 'ask' && params.conversation?.turns.length ? { conversation: params.conversation } : {}),
      ...(params.proposalVersion ? { proposalVersion: params.proposalVersion } : {}),
      ...(params.targetFeedId ? { targetFeedId: params.targetFeedId } : {}),
      ...(params.currentFeed ? { currentFeed: params.currentFeed } : {}),
      ...(params.target ? { target: params.target } : {}),
      ...(context ? { context } : {}),
      ...(config ? { config } : {}),
    });
  }

  private static preferencesLoading: { key: string; done: Promise<void> } | null = null;

  /**
   * The rules the owner saved for answers. A question can be sent before the panel finished loading, and an
   * answer that silently ignores those rules is worse than a short wait, so a missing load is awaited here. Another
   * device can change them without telling this one, so they are read again when they are not recent: a question
   * must not carry private text the user has deleted.
   */
  private static async getRequestPreferences(owner: string): Promise<{
    context: PubchiOwnerContextV1 | null;
    config: PubchiConfigV1 | null;
  }> {
    const { generation } = useAuthStore.getState();
    const currentKey = () => `${owner}:${generation}:${usePubchiStore.getState().saveRevision}`;
    const isLoaded = () => {
      const loaded = usePubchiStore.getState().requestPreferencesFor;
      return loaded?.key === currentKey() && Date.now() - loaded.at <= PUBCHI_SYNC_MAX_AGE_MS;
    };
    const isCurrent = () => {
      const auth = useAuthStore.getState();
      return auth.currentUserPubky === owner && auth.generation === generation;
    };
    while (!isLoaded() && isCurrent()) {
      const key = currentKey();
      if (this.preferencesLoading?.key !== key) {
        const done = Promise.all([this.loadPubchiContext(), this.loadPubchiConfig()])
          .then(() => {
            if (usePubchiStore.getState().ownerPubky === owner) usePubchiStore.getState().setRequestPreferencesFor(key);
          })
          .finally(() => {
            if (this.preferencesLoading?.done === done) this.preferencesLoading = null;
          });
        this.preferencesLoading = { key, done };
      }
      await this.preferencesLoading.done;
      // Only a save during the read is a reason to read again.
      if (currentKey() === key) break;
    }
    const store = usePubchiStore.getState();
    return store.ownerPubky === owner
      ? { context: store.context, config: store.config }
      : { context: null, config: null };
  }

  /** Retain the original generation even if this owner signs out and back in. */
  private static captureQueryGeneration(owner: string): () => boolean {
    const generation = useAuthStore.getState().generation;
    return () => {
      const current = useAuthStore.getState();
      return (
        generation !== '' &&
        !current.isLoggingOut &&
        current.currentUserPubky === owner &&
        AuthController.isCurrentGeneration(generation)
      );
    };
  }

  /**
   * A receipt is opened before the write it describes. If the account changed in between, the write would land in
   * the next account's local cache before the homeserver refuses it.
   */
  private static assertSameSession(isCurrent: () => boolean, operation: string): void {
    if (isCurrent()) return;
    throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended before the approved write', {
      service: ErrorService.Pubchi,
      operation,
    });
  }

  static applyTagSuggestion(
    recordId: string,
    suggestionIndex: number,
  ): Promise<'applied' | 'superseded' | 'reconciliation-pending'> {
    return PubchiApplication.runTagSuggestionOperation(recordId, suggestionIndex, 'applyTagSuggestion', () =>
      this.applyTagSuggestionInternal(recordId, suggestionIndex),
    );
  }

  private static async applyTagSuggestionInternal(
    recordId: string,
    suggestionIndex: number,
  ): Promise<'applied' | 'superseded' | 'reconciliation-pending'> {
    const auth = useAuthStore.getState();
    const owner = auth.selectCurrentUserPubky();
    const isCurrent = this.captureQueryGeneration(owner);
    const prepared = await PubchiApplication.prepareTagSuggestionApplication(
      recordId,
      suggestionIndex,
      owner,
      auth.selectSession()?.info.capabilities ?? [],
    );
    let tag;
    let sent = false;
    try {
      this.assertSameSession(isCurrent, 'applyTagSuggestion');
      // Recorded before the write, so "Check again" can tell this tag from one the user had already.
      const result = await TagController.commitCreatePreservingExisting(
        prepared.tagParams,
        async (tagDocumentSha256) => {
          await PubchiApplication.recordTagSuggestionApplyOutcome(recordId, suggestionIndex, false, tagDocumentSha256);
          sent = true;
        },
      );
      tag = Array.isArray(result) ? result[0] : result;
      if (!tag) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag application did not return a result', {
          service: ErrorService.Pubchi,
          operation: 'applyTagSuggestion',
        });
      }
    } catch (cause) {
      // Without an answer the tag can be public already, and "Retry" would then take it for one that was there before.
      // The connection that lost the tag often loses the receipt too. "Check again" finds out what landed.
      const markPending = () =>
        PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex).catch(() => undefined);
      if (!sent || wasTagRefused(cause)) {
        await PubchiApplication.finalizeTagSuggestionApplication(
          recordId,
          suggestionIndex,
          prepared.applicationId,
          'failed',
        ).catch(markPending);
      } else {
        await markPending();
      }
      throw cause;
    }
    const status = tag.alreadyExisted ? 'superseded' : 'applied';
    try {
      await PubchiApplication.recordTagSuggestionApplyOutcome(
        recordId,
        suggestionIndex,
        tag.alreadyExisted,
        tag.tagDocumentSha256,
      );
    } catch {
      await PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex);
      return 'reconciliation-pending';
    }
    try {
      await PubchiApplication.finalizeTagSuggestionApplication(
        recordId,
        suggestionIndex,
        prepared.applicationId,
        status,
        tag.tagUrl,
        tag.alreadyExisted,
      );
      return status;
    } catch (cause) {
      await PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex);
      throw Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Tag was written but receipt needs reconciliation', {
        service: ErrorService.Pubchi,
        operation: 'applyTagSuggestion',
        cause,
      });
    }
  }

  static revertTagSuggestion(
    recordId: string,
    suggestionIndex: number,
  ): Promise<'reverted' | 'reconciliation-pending'> {
    return PubchiApplication.runTagSuggestionOperation(recordId, suggestionIndex, 'revertTagSuggestion', () =>
      this.revertTagSuggestionInternal(recordId, suggestionIndex),
    );
  }

  private static async revertTagSuggestionInternal(
    recordId: string,
    suggestionIndex: number,
  ): Promise<'reverted' | 'reconciliation-pending'> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const prepared = await PubchiApplication.prepareTagSuggestionRevert(recordId, suggestionIndex, owner);
    await PubchiApplication.recordTagSuggestionRevertOperation(recordId, suggestionIndex);
    if (!(await this.deleteTagSuggestion(prepared.tagParams, prepared.tagDocumentSha256))) {
      await PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex);
      return 'reconciliation-pending';
    }
    try {
      await PubchiApplication.finalizeTagSuggestionApplication(
        recordId,
        suggestionIndex,
        prepared.applicationId,
        'reverted',
      );
      return 'reverted';
    } catch (cause) {
      await PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex);
      throw Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Tag was removed but receipt needs reconciliation', {
        service: ErrorService.Pubchi,
        operation: 'revertTagSuggestion',
        cause,
      });
    }
  }

  static async reconcileTagSuggestion(
    recordId: string,
    suggestionIndex: number,
  ): Promise<'proposed' | 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted' | 'reconciliation-pending'> {
    return PubchiApplication.reconcileTagSuggestionApplication(
      recordId,
      suggestionIndex,
      useAuthStore.getState().selectCurrentUserPubky(),
    );
  }

  static async getTagSuggestionStatuses(recordId: string): Promise<Record<number, string>> {
    const record = await PubchiApplication.getTagApplication(recordId);
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    if (!record || record.owner !== owner) return {};
    return PubchiApplication.rehydrateTagSuggestionStatuses(recordId, owner);
  }

  /** `applied-without-tags`: the post is public, but at least one of its tags could not be written. */
  static applyDraftPost(recordId: string): Promise<'applied' | 'applied-without-tags' | 'reconciliation-pending'> {
    return PubchiApplication.runDraftPostOperation(recordId, 'applyDraftPost', () =>
      this.applyDraftPostInternal(recordId),
    );
  }

  private static async applyDraftPostInternal(
    recordId: string,
  ): Promise<'applied' | 'applied-without-tags' | 'reconciliation-pending'> {
    const auth = useAuthStore.getState();
    const owner = auth.selectCurrentUserPubky();
    const isCurrent = this.captureQueryGeneration(owner);
    const { applicationId, draft } = await PubchiApplication.prepareDraftPostApplication(
      recordId,
      owner,
      auth.selectSession()?.info.capabilities ?? [],
    );
    const post = { sent: false, live: false, recorded: false };
    let tagsWritten = true;
    try {
      const parentPostId = await this.loadDraftParent(draft.parent_uri);
      this.assertSameSession(isCurrent, 'applyDraftPost');
      post.sent = true;
      await PostController.commitCreate({
        authorId: owner,
        ...commitContentForDraftPost(draft),
        ...(draft.tags?.length ? { tags: draft.tags } : {}),
        ...(parentPostId ? { parentPostId } : {}),
        onPostSynced: async (synced) => {
          post.live = true;
          post.recorded = await PubchiApplication.recordDraftPostApplyOutcome(recordId, synced).then(
            () => true,
            () => false,
          );
        },
      });
    } catch (cause) {
      if (!post.live) {
        if (!post.sent || wasNotWritten(cause)) {
          await PubchiApplication.failDraftPostApplication(recordId, applicationId);
          throw cause;
        }
        // The post can exist, and nothing says which one it is. A matching text does not prove it.
        await PubchiApplication.markDraftPostReconciliationPending(recordId);
        return 'reconciliation-pending';
      }
      tagsWritten = false;
    }
    if (!post.recorded) {
      await PubchiApplication.markDraftPostReconciliationPending(recordId);
      return 'reconciliation-pending';
    }
    try {
      await PubchiApplication.finalizeDraftPostApplication(recordId, applicationId, 'applied');
      return tagsWritten ? 'applied' : 'applied-without-tags';
    } catch (cause) {
      await PubchiApplication.markDraftPostReconciliationPending(recordId);
      throw Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Post was written but receipt needs reconciliation', {
        service: ErrorService.Pubchi,
        operation: 'applyDraftPost',
        cause,
      });
    }
  }

  /** A reply needs its parent in the local cache, and Pubchi often answers a post this browser never opened. */
  private static async loadDraftParent(parentUri: string | undefined): Promise<string | undefined> {
    if (!parentUri) return undefined;
    const parent = parsePubchiTarget({ kind: 'post', uri: parentUri });
    if (parent?.kind !== 'post') {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'Invalid draft post parent', {
        service: ErrorService.Pubchi,
        operation: 'applyDraftPost',
      });
    }
    const compositeId = buildCompositeId({ pubky: parent.owner, id: parent.id });
    await PostController.getOrFetch({ compositeId });
    return compositeId;
  }

  static async rejectDraftPost(recordId: string): Promise<void> {
    await PubchiApplication.runDraftPostOperation(recordId, 'rejectDraftPost', async () => {
      const auth = useAuthStore.getState();
      await PubchiApplication.prepareDraftPostReject(
        recordId,
        auth.selectCurrentUserPubky(),
        auth.selectSession()?.info.capabilities ?? [],
      );
    });
  }

  static revertDraftPost(recordId: string): Promise<'reverted' | 'reconciliation-pending'> {
    return PubchiApplication.runDraftPostOperation(recordId, 'revertDraftPost', () =>
      this.revertDraftPostInternal(recordId),
    );
  }

  private static async revertDraftPostInternal(recordId: string): Promise<'reverted' | 'reconciliation-pending'> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const { applicationId, compositePostId, tags } = await PubchiApplication.prepareDraftPostRevert(recordId, owner);
    try {
      // Tags go first, because deleting the post also drops the local rows a tag delete starts from.
      for (const { tagParams, tagDocumentSha256 } of tags) {
        if (await this.deletePublishedTag(tagParams, tagDocumentSha256)) continue;
        await PubchiApplication.markDraftPostReconciliationPending(recordId);
        return 'reconciliation-pending';
      }
      // The post delete starts from the local cache, which can have been reset since the post was published.
      await PostController.getOrFetch({ compositeId: compositePostId });
      await PostController.commitDelete({ compositePostId });
    } catch (cause) {
      // "Not found" only says that this browser does not know the post. The homeserver has to confirm it is gone.
      const removed =
        isAppError(cause) &&
        cause.code === ClientErrorCode.NOT_FOUND &&
        (await PubchiApplication.isDraftPostRemoved(recordId));
      if (!removed) {
        await PubchiApplication.markDraftPostReconciliationPending(recordId);
        throw cause;
      }
    }
    try {
      await PubchiApplication.finalizeDraftPostApplication(recordId, applicationId, 'reverted');
      return 'reverted';
    } catch (cause) {
      await PubchiApplication.markDraftPostReconciliationPending(recordId);
      throw Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Post was removed but receipt needs reconciliation', {
        service: ErrorService.Pubchi,
        operation: 'revertDraftPost',
        cause,
      });
    }
  }

  /** Leaves a tag the user added again after publishing: its file is not the one this draft wrote. */
  private static async deletePublishedTag(
    tagParams: Parameters<typeof TagController.commitDelete>[0],
    tagDocumentSha256: string,
  ): Promise<boolean> {
    try {
      return await this.deleteTagSuggestion(tagParams, tagDocumentSha256);
    } catch (cause) {
      if (isAppError(cause) && cause.category === ErrorCategory.Validation) return true;
      throw cause;
    }
  }

  static async reconcileDraftPost(
    recordId: string,
  ): Promise<'proposed' | 'applying' | 'applied' | 'failed' | 'reverted' | 'rejected' | 'reconciliation-pending'> {
    return PubchiApplication.reconcileDraftPostApplication(recordId, useAuthStore.getState().selectCurrentUserPubky());
  }

  static async getDraftPostStatus(recordId: string): Promise<string | undefined> {
    const record = await PubchiApplication.getDraftPost(recordId);
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    if (!record || record.owner !== owner) return undefined;
    return PubchiApplication.rehydrateDraftPostStatus(recordId, owner);
  }

  static async discoverTagSuggestions(
    targetUri: string,
    isCurrent?: () => boolean,
    liveRecordId?: string,
  ): Promise<DiscoveredTagSuggestion[]> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const tokenIsCurrent = () => useAuthStore.getState().currentUserPubky === owner && (isCurrent?.() ?? true);
    const results = await PubchiApplication.discoverTagSuggestions(owner, targetUri, tokenIsCurrent, liveRecordId);
    return tokenIsCurrent() ? results : [];
  }

  static async reconcileDiscoveredTagSuggestion(
    targetUri: string,
    applicationId: string,
    isCurrent: () => boolean = () => true,
  ): Promise<DiscoveredTagSuggestion | undefined> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const tokenIsCurrent = () => useAuthStore.getState().currentUserPubky === owner && isCurrent();
    return PubchiApplication.reconcileDiscoveredTagSuggestion(owner, targetUri, applicationId, tokenIsCurrent);
  }

  /**
   * Runs to the end even when the panel that started it closes, so the receipt never says `applied` for a tag that
   * is gone. Resolves `undefined` when nothing was removed.
   */
  static async revertDiscoveredTagSuggestion(
    targetUri: string,
    applicationId: string,
  ): Promise<DiscoveredTagSuggestion | undefined> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const isCurrent = this.captureQueryGeneration(owner);
    const prepared = await PubchiApplication.prepareDiscoveredTagSuggestionRevert(owner, targetUri, applicationId);
    if (!isCurrent() || !(await this.deleteTagSuggestion(prepared.tagParams, prepared.tagDocumentSha256))) {
      return undefined;
    }
    return PubchiApplication.finalizeDiscoveredTagSuggestionRevert(
      owner,
      targetUri,
      applicationId,
      prepared.receipt,
      isCurrent,
    );
  }

  /** Resolves `false` when nothing was removed, for example because the session was replaced meanwhile. */
  private static async deleteTagSuggestion(
    tagParams: Parameters<typeof TagController.commitDelete>[0],
    tagDocumentSha256: string,
  ): Promise<boolean> {
    await TagController.materializeForDelete(tagParams);
    return TagController.commitDeleteIfUnchanged(tagParams, tagDocumentSha256);
  }

  static async loadPubchiCursor(): Promise<string | null> {
    return PubchiApplication.loadPubchiCursor(useAuthStore.getState().selectCurrentUserPubky());
  }

  static async savePubchiCursor(owner: string, cursor: string): Promise<void> {
    return PubchiApplication.savePubchiCursor(owner, cursor);
  }

  static async reconcileActiveBinding(): Promise<PubchiBindingRecordResult | undefined> {
    if (!isPubchiEnabled()) return undefined;
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    return PubchiApplication.reconcileActiveBinding(owner);
  }

  private static isSetupSessionCurrent(owner: string, generation: string): boolean {
    const auth = useAuthStore.getState();
    return auth.currentUserPubky === owner && auth.generation === generation && !auth.isLoggingOut;
  }

  static async ensureDeviceReady(): Promise<boolean> {
    return this.prepareDevice((...session) => PubchiApplication.ensureDeviceReady(...session));
  }

  /** An explicit user action. Unlike `ensureDeviceReady`, it may register a browser that was revoked. */
  static async setUpDevice(): Promise<boolean> {
    return this.prepareDevice((...session) => PubchiApplication.setUpDevice(...session));
  }

  private static async prepareDevice(
    prepare: (owner: string, generation: string, onRegistered: () => void) => Promise<boolean>,
  ): Promise<boolean> {
    if (!isPubchiEnabled()) return false;
    const auth = useAuthStore.getState();
    if (auth.isLoggingOut) return false;
    const owner = auth.selectCurrentUserPubky();
    const ready = await prepare(owner, auth.generation, () => this.announceDevice(owner, auth.generation));
    return ready && this.isSetupSessionCurrent(owner, auth.generation);
  }

  /** Every open page reads its list of browsers again, so this is sent only when that list changed. */
  private static announceDevice(owner: string, generation: string): void {
    if (this.isSetupSessionCurrent(owner, generation)) publishPubchiSync(owner, 'devices-changed');
  }

  /** The device key this browser signs with, if it is set up. */
  static async getCurrentDeviceSigner(): Promise<string | undefined> {
    if (!isPubchiEnabled()) return undefined;
    return PubchiApplication.getCurrentDeviceSigner(useAuthStore.getState().selectCurrentUserPubky());
  }

  /** Devices revoked here whose homeserver record still has to be deleted. */
  static getPendingRevocations(): string[] {
    const owner = useAuthStore.getState().currentUserPubky;
    return owner ? PubchiApplication.getPendingRevocations(owner) : [];
  }

  static async listDeviceKeys() {
    if (!isPubchiEnabled()) return [];
    return PubchiApplication.listDeviceDelegations(useAuthStore.getState().selectCurrentUserPubky());
  }

  static hadDeviceListingFailures(): boolean {
    return PubchiApplication.hadDeviceListingFailures();
  }

  static async loadPubchiConfig(): Promise<PubchiConfigV1 | null> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const isLatest = this.captureSaveRevision(ownerAtStart);
    const config = await PubchiApplication.loadPubchiConfig(ownerAtStart);
    if (isLatest()) usePubchiStore.getState().setConfig(config, ownerAtStart);
    return config;
  }

  /** `undefined` when the session may not read the private folder. That says nothing about what is saved there. */
  static async loadPubchiContext(): Promise<PubchiOwnerContextV1 | null | undefined> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const isLatest = this.captureSaveRevision(ownerAtStart);
    const context = await PubchiApplication.loadPubchiContext(ownerAtStart);
    // A session without the grant must not send text that an earlier one read.
    if (isLatest()) usePubchiStore.getState().setContext(context ?? null, ownerAtStart);
    return context;
  }

  /** False once the account changed or a save began, so a slow read cannot put the old values back. */
  private static captureSaveRevision(owner: string): () => boolean {
    const { saveRevision } = usePubchiStore.getState();
    return () =>
      useAuthStore.getState().currentUserPubky === owner && usePubchiStore.getState().saveRevision === saveRevision;
  }

  /** Reads that overlap a save can return either value, so both its start and its end make them old. */
  private static async trackSave<T>(save: () => Promise<T>): Promise<T> {
    usePubchiStore.getState().bumpSaveRevision();
    try {
      return await save();
    } finally {
      usePubchiStore.getState().bumpSaveRevision();
    }
  }

  static async savePubchiContext(
    partial: Pick<PubchiOwnerContextV1, 'about' | 'instructions'>,
  ): Promise<PubchiOwnerContextV1> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const context = await this.trackSave(() => PubchiApplication.savePubchiContext(ownerAtStart, partial));
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) {
      usePubchiStore.getState().setContext(context, ownerAtStart);
    }
    publishPubchiSync(ownerAtStart, 'config-saved');
    return context;
  }

  static async savePubchiConfig(partial: Partial<PubchiConfigV1>): Promise<PubchiConfigV1> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const config = await this.trackSave(() => PubchiApplication.savePubchiConfig(ownerAtStart, partial)).catch(
      (error: unknown) => {
        // The Pubchi was replaced on another device. Every open page has to read it again before a save can work.
        if (isAppError(error) && error.message === 'BOT_MISMATCH') publishPubchiSync(ownerAtStart, 'devices-changed');
        throw error;
      },
    );
    const store = usePubchiStore.getState();
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) {
      store.setConfig(config, ownerAtStart);
      if (store.pubchi) store.setPubchi({ ...store.pubchi, displayName: config.display_name }, ownerAtStart);
    }
    publishPubchiSync(ownerAtStart, 'config-saved');
    return config;
  }

  static getCapabilityApprovalUrl(
    capabilities = PUBCHI_CAPABILITIES.join(','),
  ): Promise<TGenerateAuthUrlResult | null> {
    return AuthController.requestCapabilities(capabilities.split(','));
  }

  /** The official capability flow already adopted its same-account, generation-fenced approval. */
  static async adoptCapabilityApproval(session: Session): Promise<void> {
    const auth = useAuthStore.getState();
    if (
      auth.isLoggingOut ||
      auth.session !== session ||
      Identity.z32FromSession({ session }) !== auth.currentUserPubky
    ) {
      throw Err.auth(AuthErrorCode.FORBIDDEN, 'PUBCHI_SESSION_IDENTITY_MISMATCH', {
        service: ErrorService.Pubchi,
        operation: 'adoptCapabilityApproval',
      });
    }
  }

  /** Runs without the panel or Settings open, where nothing else hears that another tab changed the saved rules. */
  static subscribeSavedRulesChanged(): () => void {
    return subscribeToPubchiSync(({ owner, kind }) => {
      if (kind !== 'devices-changed' && owner === useAuthStore.getState().currentUserPubky) {
        usePubchiStore.getState().bumpSaveRevision();
      }
    });
  }

  static subscribeDatabaseBlocked(): () => void {
    return PubchiApplication.subscribeDatabaseBlocked((blocked) =>
      usePubchiStore.getState().setDatabaseBlocked(blocked),
    );
  }

  static fetchBuiltFeedProvenance() {
    return PubchiApplication.fetchBuiltFeedProvenance(useAuthStore.getState().selectCurrentUserPubky());
  }

  /**
   * Saves a feed the user approved in the Pubchi builder. Without a `proposal` they built it by hand: an ordinary
   * feed, with no Pubchi record. `provenanceSaved` is false only when a record was due and could not be saved.
   * `feed` is null when the account changed meanwhile, as in `FeedController`.
   */
  static async commitApplyFeed({ params, existingFeedId, proposal }: TApplyFeedParams): Promise<TApplyFeedResult> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    const isCurrent = this.captureQueryGeneration(owner);
    if (proposal && proposal.owner !== owner) {
      throw Err.auth(AuthErrorCode.FORBIDDEN, 'PUBCHI_SESSION_IDENTITY_MISMATCH', {
        service: ErrorService.Pubchi,
        operation: 'commitApplyFeed',
      });
    }
    await PubchiApplication.assertAssisted(owner);
    if (!isCurrent()) return { feed: null, provenanceSaved: false };
    const feed = existingFeedId
      ? await FeedController.commitUpdate({ feedId: existingFeedId, changes: params })
      : await FeedController.commitCreate(params);
    if (!feed || !isCurrent()) return { feed: null, provenanceSaved: false };
    if (!proposal) return { feed, provenanceSaved: true };
    const provenanceSaved = await PubchiApplication.recordBuiltFeed(owner, proposal, feed, existingFeedId).catch(
      () => false,
    );
    return { feed, provenanceSaved };
  }

  static async revokeDevice(signer: string): Promise<void> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    if (!isPubkyId(owner) || !isPubkyId(signer)) {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'INVALID_PUBKY', {
        service: ErrorService.Pubchi,
        operation: 'revokeDevice',
      });
    }
    await PubchiApplication.revokeDevice(owner, signer);
    publishPubchiSync(owner, 'devices-changed');
  }

  static async revokeAllDevices(): ReturnType<typeof PubchiApplication.revokeAllDevices> {
    const owner = useAuthStore.getState().selectCurrentUserPubky();
    if (!isPubkyId(owner)) {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'INVALID_PUBKY', {
        service: ErrorService.Pubchi,
        operation: 'revokeAllDevices',
      });
    }
    const result = await PubchiApplication.revokeAllDevices(owner);
    publishPubchiSync(owner, 'devices-changed');
    return result;
  }
}

/** Stops waiting when the user cancels. The read itself goes on, because the next question can use it. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/**
 * Like `wasNotWritten`, for a tag whose write was sent. The local cache is updated after it, and a session that ends
 * in between stops the check of a lost answer, so neither error says that the tag is missing.
 */
function wasTagRefused(error: unknown): boolean {
  if (!isAppError(error) || isDatabaseError(error) || error.code === AuthErrorCode.SESSION_EXPIRED) return false;
  return wasNotWritten(error);
}

/** The homeserver refused the write, or the App did before sending it. An unanswered request or a server error can still have written it. */
function wasNotWritten(error: unknown): boolean {
  return isAppError(error) && (!isRetryable(error) || isRateLimitError(error));
}
