import type { Session } from '@synonymdev/pubky';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import type {
  CreatedPubchi,
  DiscoveredTagSuggestion,
  LoadedPubchi,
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
import { isAppError, isRateLimitError, isRetryable } from '@/libs/error/error.utils';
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
import { publishPubchiSync } from './pubchi-sync';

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
    const created = await PubchiApplication.createPubchi({ owner, displayName: params.displayName, capabilities });
    const { phrase: _phrase, browserReady: _browserReady, ...loaded } = created;
    if (useAuthStore.getState().currentUserPubky === owner) {
      usePubchiStore.getState().setPubchi(loaded, owner);
    }
    publishPubchiSync(owner, 'created');
    return created;
  }

  static async loadPubchi(): Promise<LoadedPubchi | undefined> {
    if (!isPubchiEnabled()) return undefined;
    const { currentUserPubky: owner, generation, isLoggingOut } = useAuthStore.getState();
    if (!owner || isLoggingOut) return undefined;
    const pubchi = await PubchiApplication.loadPubchi(owner);
    if (!this.isSetupSessionCurrent(owner, generation)) return undefined;
    usePubchiStore.getState().setPubchi(pubchi, owner);
    return pubchi;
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
    const pubchi = await PubchiApplication.confirmBackup({ owner, ...params });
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
      publishPubchiSync(ownerAtStart, 'removed');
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
    publishPubchiSync(ownerAtStart, 'removed');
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
      params.purpose === 'who-tagged-me' ? { context: null, config: null } : await this.getRequestPreferences(owner);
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
   * answer that silently ignores those rules is worse than a short wait, so a missing load is awaited here.
   */
  private static async getRequestPreferences(owner: string): Promise<{
    context: PubchiOwnerContextV1 | null;
    config: PubchiConfigV1 | null;
  }> {
    const key = `${owner}:${useAuthStore.getState().generation}`;
    if (usePubchiStore.getState().requestPreferencesFor !== key) {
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
    try {
      this.assertSameSession(isCurrent, 'applyTagSuggestion');
      const result = await TagController.commitCreatePreservingExisting(prepared.tagParams);
      tag = Array.isArray(result) ? result[0] : result;
      if (!tag) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag application did not return a result', {
          service: ErrorService.Pubchi,
          operation: 'applyTagSuggestion',
        });
      }
    } catch (cause) {
      // The connection that lost the tag often loses the receipt too. "Check again" then finds out which one landed.
      await PubchiApplication.finalizeTagSuggestionApplication(
        recordId,
        suggestionIndex,
        prepared.applicationId,
        'failed',
      )
        .catch(() => PubchiApplication.markTagSuggestionReconciliationPending(recordId, suggestionIndex))
        .catch(() => undefined);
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
    return this.prepareDevice((owner, generation) => PubchiApplication.ensureDeviceReady(owner, generation));
  }

  /** An explicit user action. Unlike `ensureDeviceReady`, it may register a browser that was revoked. */
  static async setUpDevice(): Promise<boolean> {
    return this.prepareDevice((owner, generation) => PubchiApplication.setUpDevice(owner, generation));
  }

  private static async prepareDevice(
    prepare: (owner: string, generation: string) => Promise<boolean>,
  ): Promise<boolean> {
    if (!isPubchiEnabled()) return false;
    const auth = useAuthStore.getState();
    if (auth.isLoggingOut) return false;
    const owner = auth.selectCurrentUserPubky();
    const ready = await prepare(owner, auth.generation);
    if (!ready || !this.isSetupSessionCurrent(owner, auth.generation)) return false;
    publishPubchiSync(owner, 'devices-changed');
    return true;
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
    const config = await PubchiApplication.loadPubchiConfig(ownerAtStart);
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) {
      usePubchiStore.getState().setConfig(config, ownerAtStart);
    }
    return config;
  }

  static async loadPubchiContext(): Promise<PubchiOwnerContextV1 | null> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const context = await PubchiApplication.loadPubchiContext(ownerAtStart);
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) {
      usePubchiStore.getState().setContext(context, ownerAtStart);
    }
    return context;
  }

  static async savePubchiContext(
    partial: Pick<PubchiOwnerContextV1, 'about' | 'instructions'>,
  ): Promise<PubchiOwnerContextV1> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const context = await PubchiApplication.savePubchiContext(ownerAtStart, partial);
    if (useAuthStore.getState().currentUserPubky === ownerAtStart) {
      usePubchiStore.getState().setContext(context, ownerAtStart);
    }
    publishPubchiSync(ownerAtStart, 'config-saved');
    return context;
  }

  static async savePubchiConfig(partial: Partial<PubchiConfigV1>): Promise<PubchiConfigV1> {
    const ownerAtStart = useAuthStore.getState().selectCurrentUserPubky();
    const config = await PubchiApplication.savePubchiConfig(ownerAtStart, partial);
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

/** The homeserver refused the write, or the App did before sending it. An unanswered request or a server error can still have written it. */
function wasNotWritten(error: unknown): boolean {
  return isAppError(error) && (!isRetryable(error) || isRateLimitError(error));
}
