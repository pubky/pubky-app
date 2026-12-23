import { buildUri, decodeObject } from 'pubky-social-specs';
import type { TSyncedPost } from '@/application/post/post.types';
import { TagKind } from '@/application/tag/tag.types';
import { AppError } from '@/libs/error/error';
import { AuthErrorCode, ClientErrorCode, DatabaseErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { hasHttpStatus } from '@/libs/error/error.utils';
import { HttpMethod, HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { getPubchiAudience } from '@/libs/pubchi/audience';
import { mintBotKey, phraseToBot } from '@/libs/pubchi/bot-key-custody';
import { clearBrowserRevoked, isBrowserRevoked, markBrowserRevoked } from '@/libs/pubchi/browser-revocation';
import {
  capabilitiesCoverPubchiWrite,
  PUBCHI_HOMESERVER_DIRECTORY,
  PUBCHI_PRIVATE_DIRECTORY,
  sessionCovers,
} from '@/libs/pubchi/capabilities';
import { clearLocalCursors } from '@/libs/pubchi/capabilities-v1';
import { parsePubchiCursor } from '@/libs/pubchi/cursor';
import {
  deleteDeviceKey,
  DEVICE_DELEGATION_MAX_SECONDS,
  DEVICE_DELEGATION_REFRESH_SECONDS,
  getCurrentDeviceKey,
  getDeviceKeys,
  getLastDeviceKey,
  listDeviceKeysNotOwnedBy,
  loadOrGenerateDeviceKey,
  markDeviceKeyPublished,
  updateDeviceKeyExpiry,
} from '@/libs/pubchi/device-key';
import {
  canRejectDraftPost,
  draftPostBinding,
  draftPostPublishProblem,
  truncateDraftPostReceiptContent,
} from '@/libs/pubchi/draft-post';
import { effectiveTier } from '@/libs/pubchi/effective-tier';
import { extractPubchiErrorCode, pubchiValidationError } from '@/libs/pubchi/errors';
import { listPubchiFeedProvenance, recordPubchiBuiltFeed } from '@/libs/pubchi/feed-provenance';
import { isPubchiEnabled, isPubchiPanelEnabled, pubchiEndpointFor } from '@/libs/pubchi/flags';
import { PUBCHI_QUESTION_MAX_LENGTH } from '@/libs/pubchi/limits';
import { buildRequestContext, privateContextProblem } from '@/libs/pubchi/owner-context';
import {
  parsePendingEntry,
  type PendingDelegationDelete,
  readPendingDelegationDeletes,
  rememberPendingDelegationDeletes,
  rememberPendingDelegationDeletesPreservingOwner,
  replacePendingDelegationDeletesForOwner,
} from '@/libs/pubchi/pending-delegation-deletes';
import {
  claimProactiveDay,
  decideProactiveAsk,
  DEFAULT_PROACTIVE,
  DEFAULT_QUIET_HOURS,
  hasProactiveDayClaim,
  isAppForeground,
  isProactiveEnabled,
  PROACTIVE_PURPOSE,
  PROACTIVE_QUESTION,
  proactiveSuggestionId,
  quietHoursConfig,
  quietHoursFromConfig,
  visibleProactiveSuggestions,
  withProactiveDayLock,
} from '@/libs/pubchi/proactive';
import { PUBCHI_QUESTIONS } from '@/libs/pubchi/questions';
import { parsePubchiAnswerV1, type PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { parseConversation, type PubchiTarget } from '@/libs/pubchi/schemas/ask-body';
import { parsePubchiBotV1, type PubchiBotV1 } from '@/libs/pubchi/schemas/bot';
import { bodySha256, canonicalJson, SHA256_HEX_RE, sha256Hex } from '@/libs/pubchi/schemas/canonical';
import type { ParseResult } from '@/libs/pubchi/schemas/codes';
import {
  DEFAULT_SEND_PUBLIC_WEB_CONTEXT,
  parsePubchiConfigV1,
  type PubchiConfigV1,
} from '@/libs/pubchi/schemas/config';
import { parsePubchiOwnerContextV1, type PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import {
  delegationUri,
  type DeviceDelegationV1,
  parseDeviceDelegationV1,
  signDeviceDelegationV1,
  type UnsignedDeviceDelegationV1,
} from '@/libs/pubchi/schemas/delegation';
import { parsePubchiDocumentText, validatePubchiDocumentSize } from '@/libs/pubchi/schemas/document';
import { parsePubchiDraftPostReceipt, type PubchiDraftPostReceipt } from '@/libs/pubchi/schemas/draft-post';
import { parseFeedProposal } from '@/libs/pubchi/schemas/feed';
import { scanForbiddenPublicState, validatePublicRootReferences } from '@/libs/pubchi/schemas/forbidden';
import { botUri, ownerBindingsUri, ownerBindingUri } from '@/libs/pubchi/schemas/paths';
import { isPubkyId } from '@/libs/pubchi/schemas/pubky';
import { parseQueryResultV1 } from '@/libs/pubchi/schemas/query';
import {
  CLOCK_SKEW_SECONDS,
  REQUEST_TTL_SECONDS,
  signRequestObjectV2,
  type UnsignedRequestObjectV2,
} from '@/libs/pubchi/schemas/request';
import { projectTargetSnapshot } from '@/libs/pubchi/schemas/snapshot';
import {
  parsePubchiSuggestionV1,
  type PubchiSuggestionV1,
  suggestionFromAnswer,
} from '@/libs/pubchi/schemas/suggestion';
import { parsePubchiTagApplication, type PubchiTagApplication } from '@/libs/pubchi/schemas/tag-application';
import { type OwnerBindingV1, parseOwnerBindingV1, PHASE0_BRAIN } from '@/libs/pubchi/schemas/tenant';
import { tagApplicationBinding, tagSuggestionApplyProblem } from '@/libs/pubchi/tag-application';
import { parsePubchiTarget } from '@/libs/pubchi/uri';
import { buildCompositeId, parseCompositeId } from '@/models/models.utils';
import { bindingRecordId } from '@/models/pubchi/binding.schema';
import type { PubchiDraftPostRecord } from '@/models/pubchi/draft-post.schema';
import type { PubchiTagApplicationRecord, PubchiTagSuggestionChange } from '@/models/pubchi/tag-application.schema';
import { pickHeadVersion } from '@/pipes/post/post.head';
import { TagNormalizer } from '@/pipes/tag/tag.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { endFenceWhen, retryHomeserverWriteAfterReread } from '@/services/homeserver/write-retry';
import { LocalPubchiBindingService } from '@/services/local/pubchi/binding';
import { LocalPubchiRecordService } from '@/services/local/pubchi/records';
import { PubchiService } from '@/services/pubchi/pubchi';
import { awaitBounded } from '@/utils/bounded-read';
import { withSyncLock } from '@/utils/sync-lock';
import type {
  ConfirmPubchiBackupParams,
  CreatedPubchi,
  CreatePubchiParams,
  DiscoveredTagSuggestion,
  LoadedPubchi,
  OpenedPubchi,
  PubchiAskBody,
  PubchiBindingRecordResult,
  PubchiBindingWriteParams,
  PubchiConfigChange,
  PubchiQueryApplicationParams,
  PubchiQuerySuccess,
} from './pubchi.types';

// exported for tests
export const PUBCHI_DELEGATION_DELETE_TIMEOUT_MS = 4_000;
/** The recovery words wait for these steps, so neither may take long. */
const CREATION_FINISH_WAIT_MS = 10_000;
const LEFTOVER_BINDINGS_WAIT_MS = 4_000;
/** A record is only useful while its answer can be approved or undone. It also holds the user's question. */
const RECORD_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
/** Records are aged from here. An answer on screen is newer, so its Undo keeps working in a tab that stays open for weeks. */
const PAGE_LOADED_AT = Date.now();
/** Suggestions live for seven days, so the newest eight daily files hold every current one. */
const CURRENT_SUGGESTION_FILES = 8;

type UnpublishOptions = {
  attemptRemote: boolean;
  includeLocalKeys?: boolean;
};

type TagSuggestionReceiptStatus = 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted';
type TagSuggestionPublicState = 'absent' | 'present-canonical' | 'indeterminate';
type DraftPostReceiptStatus = 'applying' | 'applied' | 'failed' | 'reverted' | 'rejected';
type DraftPostPublicState = 'absent' | 'present' | 'indeterminate';
type TagSuggestionReconciliation = {
  status: Exclude<DiscoveredTagSuggestion['status'], 'applying'>;
  receiptStatus?: Exclude<TagSuggestionReceiptStatus, 'applying'>;
};

function reconcileTagSuggestionState({
  receiptStatus,
  tagState,
  operation,
  alreadyExisted,
  reportOutsideRemoval,
}: {
  receiptStatus: TagSuggestionReceiptStatus;
  tagState: TagSuggestionPublicState;
  operation: 'apply' | 'revert';
  alreadyExisted: boolean | null | undefined;
  reportOutsideRemoval: boolean;
}): TagSuggestionReconciliation {
  if (receiptStatus === 'superseded') return { status: 'superseded' };
  if (receiptStatus === 'reverted') return { status: 'reverted' };
  if (tagState === 'indeterminate') return { status: 'reconciliation-pending' };
  if (receiptStatus === 'applied' && tagState === 'present-canonical') return { status: 'applied' };
  if (receiptStatus === 'applied' && operation === 'revert') return { status: 'reverted', receiptStatus: 'reverted' };
  if (receiptStatus === 'applied' && reportOutsideRemoval) return { status: 'reverted-outside' };
  if (receiptStatus === 'failed' && tagState === 'absent') return { status: 'failed' };
  if (
    (receiptStatus === 'failed' || receiptStatus === 'applying') &&
    tagState === 'present-canonical' &&
    alreadyExisted !== null &&
    alreadyExisted !== undefined
  ) {
    const status = alreadyExisted ? 'superseded' : 'applied';
    return { status, receiptStatus: status };
  }
  if (receiptStatus === 'applying' && tagState === 'absent') return { status: 'failed', receiptStatus: 'failed' };
  return { status: 'reconciliation-pending' };
}

function reconcileDraftPostState({
  receiptStatus,
  postState,
  published,
}: {
  receiptStatus: DraftPostReceiptStatus;
  postState: DraftPostPublicState;
  /** The post write returned its own ID, so an absent post was removed since. */
  published: boolean;
}): {
  status: 'applied' | 'failed' | 'reverted' | 'rejected' | 'reconciliation-pending';
  receiptStatus?: 'applied' | 'failed' | 'reverted';
} {
  if (receiptStatus === 'rejected' || receiptStatus === 'reverted') return { status: receiptStatus };
  if (postState === 'indeterminate') return { status: 'reconciliation-pending' };
  const status = postState === 'present' ? 'applied' : published ? 'reverted' : 'failed';
  return receiptStatus === status ? { status } : { status, receiptStatus: status };
}

const TIMED_OUT = Symbol('timed out');

/** Another tab can hold the local database, so running out of time here is expected and not reported as an error. */
async function withinTime<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function randomNonce(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class PubchiApplication {
  private static readonly deviceReadiness = new Map<
    string,
    { explicit: boolean; revision: number | undefined; done: Promise<OpenedPubchi> }
  >();
  private static readonly approvalOperationsInFlight = new Set<string>();
  private static deviceListingHadFailures = false;
  private static deviceListingUnlistedSigners: string[] = [];
  private static deviceListingUnlistedCount = 0;

  private constructor() {}

  static runTagSuggestionOperation<T>(
    recordId: string,
    suggestionIndex: number,
    operation: string,
    work: () => Promise<T>,
  ): Promise<T> {
    return this.runApprovalOperation(`${recordId}:${suggestionIndex}`, operation, work);
  }

  static runDraftPostOperation<T>(recordId: string, operation: string, work: () => Promise<T>): Promise<T> {
    return this.runApprovalOperation(recordId, operation, work);
  }

  /** One approval, rejection or undo at a time, so a second click cannot repeat a write or undo half of one. */
  private static async runApprovalOperation<T>(key: string, operation: string, work: () => Promise<T>): Promise<T> {
    if (this.approvalOperationsInFlight.has(key)) {
      throw Err.client(ClientErrorCode.CONFLICT, 'This suggestion is already being handled', {
        service: ErrorService.Pubchi,
        operation,
      });
    }
    this.approvalOperationsInFlight.add(key);
    try {
      return await work();
    } finally {
      this.approvalOperationsInFlight.delete(key);
    }
  }

  /**
   * Refuses an approval unless the owner's saved permission level is Assisted. The saved config decides, not the
   * store, which can be empty or behind another tab or device. No config, or one the App cannot parse, grants
   * nothing. A failed read refuses too and keeps its own reason.
   */
  static async assertAssisted(owner: string): Promise<void> {
    let config: PubchiConfigV1 | null;
    try {
      config = await this.loadPubchiConfig(owner, false);
    } catch (error) {
      if (!(error instanceof AppError) || error.category !== ErrorCategory.Validation) throw error;
      config = null;
    }
    const tier = effectiveTier({
      desired: config?.tier ?? 'read-only',
      ceiling: 'assisted',
      sessionCoversPubchi: sessionCanWritePubchi(owner),
    });
    if (tier !== 'assisted') throw pubchiValidationError('PUBCHI_READ_ONLY', 'assertAssisted');
  }

  static subscribeDatabaseBlocked(listener: (blocked: boolean) => void) {
    return LocalPubchiRecordService.subscribeDatabaseBlocked(listener);
  }

  static async clearOwnerData(owner: string, isCurrent: () => boolean = () => true): Promise<void> {
    await this.unpublishKnownDelegations(owner, { attemptRemote: false });
    await LocalPubchiRecordService.clearOwnerData(owner, isCurrent);
  }

  /** The records are private. Without that grant the homeserver refuses the request. */
  static async fetchBuiltFeedProvenance(owner: string) {
    if (!sessionCanWritePrivatePubchi(owner)) throw pubchiValidationError('PATH_FORBIDDEN', 'fetchBuiltFeedProvenance');
    return listPubchiFeedProvenance(owner);
  }

  static recordBuiltFeed(...args: Parameters<typeof recordPubchiBuiltFeed>) {
    return recordPubchiBuiltFeed(...args);
  }

  static getTagApplication(recordId: string) {
    return LocalPubchiRecordService.getTagApplication(recordId);
  }

  static getDraftPost(recordId: string) {
    return LocalPubchiRecordService.getDraftPost(recordId);
  }

  /**
   * The Pubchi, its config and this browser's permission in one pass. The panel and Settings need all of it when they
   * open, often together, so calls that overlap take the same pass. `onRegistered` runs when the permission of this
   * browser was written, and not when it was already there. `revision` grows with every save. A pass that began under
   * another one can have read the config before that save, so the config is left out.
   */
  static async openPubchi(
    owner: string,
    generation: string,
    revision: number,
    onRegistered?: () => void,
  ): Promise<OpenedPubchi> {
    const running = this.deviceReadiness.get(`${owner}:${generation}`);
    const opened = await this.checkDevice(owner, generation, false, onRegistered, revision);
    return running && running.revision !== revision ? { ...opened, config: undefined } : opened;
  }

  static async ensureDeviceReady(owner: string, generation: string, onRegistered?: () => void): Promise<boolean> {
    return deviceReady(await this.checkDevice(owner, generation, false, onRegistered));
  }

  /** The user asked for this browser to be set up, so an earlier revocation no longer applies. */
  static async setUpDevice(owner: string, generation: string, onRegistered?: () => void): Promise<boolean> {
    // An automatic check that is still running can mark this browser revoked, so it has to end first.
    const automatic = () => {
      const running = this.deviceReadiness.get(`${owner}:${generation}`);
      return running?.explicit ? undefined : running;
    };
    for (let running = automatic(); running; running = automatic()) await running.done.catch(() => undefined);
    clearBrowserRevoked(owner);
    return deviceReady(await this.checkDevice(owner, generation, true, onRegistered));
  }

  private static checkDevice(
    owner: string,
    generation: string,
    explicit: boolean,
    onRegistered: (() => void) | undefined,
    revision?: number,
  ): Promise<OpenedPubchi> {
    const key = `${owner}:${generation}`;
    const running = this.deviceReadiness.get(key);
    if (running) return running.done;
    const done = this.openPubchiOnce(owner, explicit, onRegistered).finally(() => this.deviceReadiness.delete(key));
    this.deviceReadiness.set(key, { explicit, revision, done });
    return done;
  }

  private static async openPubchiOnce(
    owner: string,
    explicit: boolean,
    onRegistered: (() => void) | undefined,
  ): Promise<OpenedPubchi> {
    const operationFence = HomeserverService.createWriteFence({ guardFirstPass: true });
    if (!isPubchiEnabled()) return { pubchi: undefined, ready: false };
    // Otherwise the last draft or tag answer stays until another one is stored. Not awaited: the opening does not need it.
    void this.dropOldRecords(owner);
    await wipeLocalStateFromOtherIdentities(owner);
    const pointer = await readBotIfPresent(owner);
    if (!pointer) return { pubchi: undefined, ready: false };
    const binding = await readOwnerBindingIfPresent(owner, pointer.bot);
    const verified = isActiveBindingOf(pointer, binding);
    const pubchi = toLoadedPubchi(pointer, verified);
    if (!verified) return { pubchi, ready: false };
    await replaceLocalActiveBinding(binding, operationFence.assertCurrent);
    if (!sessionCanWritePubchi(owner)) return { pubchi, ready: false };
    if (isBrowserRevoked(owner)) return { pubchi, ready: false };
    const now = Math.floor(Date.now() / 1000);
    try {
      if (!explicit && (await wasRevokedBeforeRenewal(owner, now, operationFence))) return { pubchi, ready: false };
      operationFence.assertCurrent();
    } catch {
      // The file could not be read, which says nothing about a revocation. The next check tries again.
      return { pubchi, ready: false };
    }
    let device: Awaited<ReturnType<typeof loadTrustedDeviceKey>>;
    try {
      device = await loadTrustedDeviceKey(owner, now);
    } catch (setupError) {
      // The Pubchi itself was read. A browser that cannot keep a key must not hide it.
      return { pubchi, ready: false, setupError };
    }
    let config: PubchiConfigV1 | null | undefined;
    try {
      operationFence.assertCurrent();
      config = await alignConfigWithBot(owner, binding.bot);
      operationFence.assertCurrent();
      const permission = await publishDeviceDelegation(owner, binding.bot, device, { explicit });
      if (permission === 'published') onRegistered?.();
      return { pubchi, config, ready: permission !== 'revoked' };
    } catch {
      return { pubchi, config, ready: false };
    }
  }

  static async loadPubchiConfig(owner: string, refreshDelegation = true): Promise<PubchiConfigV1 | null> {
    const config = await readPublicDocument(pubchiConfigUri(owner), parsePubchiConfigV1, 'loadPubchiConfig');
    if (!config) return null;
    if (refreshDelegation) await refreshPublishedDelegation(owner);
    return config;
  }

  /** `shownBot` is the Pubchi this tab shows. The local binding is shared by all tabs and can already name a newer one. */
  static async savePubchiConfig(
    owner: string,
    partial: PubchiConfigChange,
    shownBot?: string,
  ): Promise<PubchiConfigV1> {
    // Taken before the wait for the lock, so a save that waited across a session change writes nothing.
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    assertPubchiCapability(owner);
    // Also read before the wait: it names the bot whose settings the user changed.
    const binding = await LocalPubchiBindingService.readActive(owner);
    if (!binding || (shownBot !== undefined && shownBot !== binding.bot)) {
      throw pubchiValidationError('BOT_MISMATCH', 'savePubchiConfig');
    }
    const url = pubchiConfigUri(owner);
    const saved = await withSyncLock(pubchiConfigLock(owner), 'exclusive', () =>
      retryHomeserverWriteAfterReread(fence, async () => {
        const existing = await this.loadPubchiConfig(owner, false);
        const now = Math.floor(Date.now() / 1000);
        const currentBot = await readBotIfPresent(owner);
        // Another device replaced the Pubchi, so these changes, a permission level included, were meant for the old one.
        if (!currentBot || currentBot.bot !== binding.bot) {
          throw pubchiValidationError('BOT_MISMATCH', 'savePubchiConfig');
        }
        const requestedDisplayName = partial.display_name?.trim();
        const displayName = requestedDisplayName ?? currentBot.display_name;
        const candidate = {
          ...withConfigChange(
            existing ? configForBot(existing, currentBot.bot) : defaultPubchiConfig(owner, currentBot.bot, now),
            partial,
          ),
          owner,
          bot: currentBot.bot,
          display_name: displayName,
          updated_at: now,
        };
        const parsed = parsePubchiConfigV1(candidate);
        if (!parsed.ok) throw pubchiValidationError(parsed.code, 'savePubchiConfig');
        const forbidden = scanForbiddenPublicState(candidate);
        if (!forbidden.ok) throw pubchiValidationError(forbidden.code, 'savePubchiConfig');
        const root = validatePublicRootReferences(candidate);
        if (!root.ok) throw pubchiValidationError(root.code, 'savePubchiConfig');
        const size = validatePubchiDocumentSize(candidate);
        if (!size.ok) throw pubchiValidationError(size.code, 'savePubchiConfig');
        if (displayName !== currentBot.display_name) {
          await putAndVerifyBot(owner, { ...currentBot, display_name: displayName }, currentBot);
        }
        await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: parsed.value });
        const readBack = await this.loadPubchiConfig(owner, false);
        if (!readBack || !deepEqual(readBack, parsed.value)) {
          throw pubchiValidationError('SCHEMA_INVALID', 'savePubchiConfig');
        }
        return readBack;
      }),
    );
    // Not awaited: saves have to end in the order they were made, or an older one would be shown last.
    refreshPublishedDelegation(owner).catch(() => undefined);
    return saved;
  }

  private static async loadPubchiSuggestion(
    owner: string,
    suggestionId: string,
  ): Promise<PubchiSuggestionV1 | undefined> {
    const url = pubchiSuggestionUri(owner, suggestionId);
    const suggestion = await readPrivateDocument(url, parsePubchiSuggestionV1, 'loadPubchiSuggestion');
    if (suggestion && (suggestion.owner !== owner || suggestion.suggestion_id !== suggestionId)) {
      throw pubchiValidationError('SCHEMA_INVALID', 'loadPubchiSuggestion');
    }
    return suggestion;
  }

  static async listProactiveSuggestions(
    owner: string,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): Promise<PubchiSuggestionV1[]> {
    // File names carry the date, so the newest ones come first in reverse order.
    const files = await HomeserverService.list({
      baseDirectory: pubchiSuggestionsDirectory(owner),
      reverse: true,
      limit: CURRENT_SUGGESTION_FILES,
    });
    const loaded = await Promise.all(
      files.sort().map(async (file) => {
        const text = await HomeserverService.requestRawText(file, { notFoundAsNull: true });
        const parsed = text === null ? undefined : parsePubchiDocumentText(text, parsePubchiSuggestionV1);
        if (!parsed?.ok || parsed.value.owner !== owner) return [];
        return file === pubchiSuggestionUri(owner, parsed.value.suggestion_id) ? [parsed.value] : [];
      }),
    );
    return visibleProactiveSuggestions(loaded.flat(), owner, nowSeconds);
  }

  static async savePubchiSuggestion(owner: string, candidate: PubchiSuggestionV1): Promise<PubchiSuggestionV1> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      if (!sessionCanWritePrivatePubchi(owner)) throw pubchiValidationError('PATH_FORBIDDEN', 'savePubchiSuggestion');
      if (candidate.owner !== owner) throw pubchiValidationError('SCHEMA_INVALID', 'savePubchiSuggestion');
      const parsed = parsePubchiSuggestionV1(candidate);
      if (!parsed.ok) throw pubchiValidationError(parsed.code, 'savePubchiSuggestion');
      const size = validatePubchiDocumentSize(candidate);
      if (!size.ok) throw pubchiValidationError(size.code, 'savePubchiSuggestion');
      const existing = await this.loadPubchiSuggestion(owner, parsed.value.suggestion_id);
      if (existing) return existing;
      const url = pubchiSuggestionUri(owner, parsed.value.suggestion_id);
      await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: parsed.value });
      const readBack = await this.loadPubchiSuggestion(owner, parsed.value.suggestion_id);
      if (!readBack || !deepEqual(readBack, parsed.value)) {
        throw pubchiValidationError('SCHEMA_INVALID', 'savePubchiSuggestion');
      }
      return readBack;
    });
  }

  /** Resolves `null` when the owner has proactive suggestions turned off. */
  static async runAppOpenProactive(
    owner: string,
    isCurrent: () => boolean,
    nowMs = Date.now(),
    visible = isAppForeground(),
  ): Promise<PubchiSuggestionV1[] | null> {
    // Suggestions are private files. Without that grant the homeserver refuses every request below.
    if (!isCurrent() || !sessionCanWritePrivatePubchi(owner)) return [];
    const config = await this.loadPubchiConfig(owner, false);
    if (!isCurrent()) return [];
    if (!isProactiveEnabled(config)) return null;
    const nowSeconds = Math.floor(nowMs / 1000);
    const list = () => this.listProactiveSuggestions(owner, nowSeconds);
    const listed = await list();
    if (!isCurrent()) return [];
    const suggestionId = proactiveSuggestionId(nowMs);
    const gate = decideProactiveAsk({
      quietHours: quietHoursFromConfig(config, nowMs),
      nowMs,
      visible,
      askedToday: hasProactiveDayClaim(owner, nowMs),
      existingSuggestionId: listed.find((item) => item.suggestion_id === suggestionId)?.suggestion_id ?? null,
    });
    if (!gate.ok) return listed;
    // A browser that cannot sign yet must not use up the day. The next time the App is opened tries again.
    if (!(await getCurrentDeviceKey(owner, nowSeconds))) return listed;

    const locked = await withProactiveDayLock(nowMs, async () => {
      if (!isCurrent()) return [];
      // Another device can have asked since the list was read.
      if (await this.loadPubchiSuggestion(owner, suggestionId)) return list();
      if (!isCurrent()) return [];
      if (!claimProactiveDay(owner, nowMs)) return list();
      let result: PubchiQuerySuccess;
      try {
        result = await this.query({
          owner,
          isCurrent,
          question: PROACTIVE_QUESTION,
          purpose: PROACTIVE_PURPOSE,
          nowSeconds,
        });
      } catch (error) {
        if (!isCurrent()) return [];
        Logger.warn('Pubchi app-open proactive query failed', { error, owner });
        return listed;
      }
      if (!isCurrent()) return [];
      const built = result.kind === 'answer' && suggestionFromAnswer(result.result, { suggestionId, nowSeconds });
      if (!built) return listed;
      await this.savePubchiSuggestion(owner, built);
      return list();
    });
    return locked.acquired ? locked.value : listed;
  }

  /** `null` when nothing is saved. `undefined` when this session may not read it, which says nothing about the text. */
  static async loadPubchiContext(owner: string): Promise<PubchiOwnerContextV1 | null | undefined> {
    if (!sessionCanWritePrivatePubchi(owner)) return undefined;
    try {
      const url = pubchiContextUri(owner);
      // Every question waits for this read, and the SDK has no time limit of its own.
      const raw = await awaitBounded(
        HomeserverService.request<unknown>({ method: HttpMethod.GET, url, notFoundAsNull: true }),
        { operation: 'loadPubchiContext', context: { url } },
      );
      if (raw === null) return null;
      const size = validatePubchiDocumentSize(raw);
      const parsed = size.ok ? parsePubchiOwnerContextV1(raw) : size;
      if (!parsed.ok) {
        // The service refuses this text too. Failing here would block every question and the save that replaces it.
        Logger.warn('The saved Pubchi context is not valid and is ignored', { code: parsed.code });
        return null;
      }
      return parsed.value;
    } catch (error) {
      if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) return null;
      if (hasHttpStatus(error, HttpStatusCode.UNAUTHORIZED) || hasHttpStatus(error, HttpStatusCode.FORBIDDEN)) {
        return undefined;
      }
      throw error;
    }
  }

  static async savePubchiContext(
    owner: string,
    partial: Pick<PubchiOwnerContextV1, 'about' | 'instructions'>,
  ): Promise<PubchiOwnerContextV1> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      const session = HomeserverService.getCurrentSessionInfo();
      if (
        !session ||
        session.publicKey.z32() !== owner ||
        !sessionCovers(session.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY)
      ) {
        throw pubchiValidationError('PATH_FORBIDDEN', 'savePubchiContext');
      }
      const existing = await this.loadPubchiContext(owner);
      // Text that could not be read must not be replaced.
      if (existing === undefined) throw pubchiValidationError('PATH_FORBIDDEN', 'savePubchiContext');
      const text = { ...existing, ...partial };
      const problem = privateContextProblem(text);
      if (problem) {
        throw pubchiValidationError(problem === 'secret' ? 'FORBIDDEN_SECRET' : 'SCHEMA_INVALID', 'savePubchiContext');
      }
      const candidate = {
        schema: 'pubchi-owner-context' as const,
        version: 1 as const,
        ...(existing ?? {}),
        ...partial,
        updated_at: Math.floor(Date.now() / 1000),
      };
      const parsed = parsePubchiOwnerContextV1(candidate);
      if (!parsed.ok) throw pubchiValidationError(parsed.code, 'savePubchiContext');
      const size = validatePubchiDocumentSize(candidate);
      if (!size.ok) throw pubchiValidationError(size.code, 'savePubchiContext');
      const url = pubchiContextUri(owner);
      await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: parsed.value });
      const readBack = await this.loadPubchiContext(owner);
      if (!readBack || !deepEqual(readBack, parsed.value)) {
        throw pubchiValidationError('SCHEMA_INVALID', 'savePubchiContext');
      }
      return readBack;
    });
  }

  static async loadPubchiCursor(owner: string): Promise<string | null> {
    const session = HomeserverService.getCurrentSessionInfo();
    if (
      !session ||
      session.publicKey.z32() !== owner ||
      !sessionCovers(session.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY)
    )
      return null;
    try {
      const value = await HomeserverService.request<unknown>({
        method: HttpMethod.GET,
        url: pubchiCursorUri(owner),
        notFoundAsNull: true,
      });
      return value && typeof value === 'object' && 'cursor' in value ? parsePubchiCursor(value.cursor) : null;
    } catch (error) {
      if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) return null;
      throw error;
    }
  }

  static async savePubchiCursor(owner: string, cursor: string): Promise<void> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      const session = HomeserverService.getCurrentSessionInfo();
      const sessionPubky = session?.publicKey?.z32?.();
      if (!session || sessionPubky !== owner || !sessionCovers(session.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY)) {
        throw pubchiValidationError('PATH_FORBIDDEN', 'savePubchiCursor');
      }
      if (!parsePubchiCursor(cursor)) return;
      const existing = await this.loadPubchiCursor(owner);
      if (existing !== null && Date.parse(cursor) <= Date.parse(existing)) return;
      await HomeserverService.request({
        fence,
        method: HttpMethod.PUT,
        url: pubchiCursorUri(owner),
        bodyJson: { cursor },
      });
    });
  }

  static async getActiveBinding(owner: string): Promise<PubchiBindingRecordResult | undefined> {
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'getActiveBinding',
      });
    }
    return LocalPubchiBindingService.readActive(owner);
  }

  /** The browsers that can ask. The service refuses an expired permission, so one is not listed. */
  static async listDeviceDelegations(owner: string): Promise<DeviceDelegationV1[]> {
    const now = Math.floor(Date.now() / 1000);
    const delegations = await this.readDeviceDelegations(owner);
    return delegations.filter((device) => now <= device.expires_at + CLOCK_SKEW_SECONDS);
  }

  private static async readDeviceDelegations(owner: string): Promise<DeviceDelegationV1[]> {
    if (!isPubchiEnabled()) return [];
    const files = await HomeserverService.listAll({ baseDirectory: devicesUri(owner) });
    const results = await Promise.allSettled(
      files.map(async (file) => {
        const signer = file.match(/\/devices\/([^/]+)\.json$/)?.[1];
        if (!signer || !isPubkyId(signer)) return { signer: undefined, device: undefined, failed: false };
        try {
          const parsed = parseDeviceDelegationV1(
            await HomeserverService.request<unknown>({ method: HttpMethod.GET, url: delegationUri(owner, signer) }),
          );
          if (!parsed.ok || parsed.value.owner !== owner || parsed.value.signer !== signer) {
            return { signer, device: undefined, failed: false };
          }
          return { signer, device: parsed.value, failed: false };
        } catch {
          return { signer, device: undefined, failed: true };
        }
      }),
    );
    this.deviceListingHadFailures = results.some((result) => result.status === 'fulfilled' && result.value.failed);
    this.deviceListingUnlistedCount = results.filter(
      (result) => result.status === 'rejected' || !result.value.device,
    ).length;
    this.deviceListingUnlistedSigners = results.flatMap((result) => {
      if (result.status === 'rejected' || !result.value.device) {
        const signer = result.status === 'fulfilled' ? result.value.signer : undefined;
        return signer && isPubkyId(signer) ? [signer] : [];
      }
      return [];
    });
    return results.flatMap((result) =>
      result.status === 'fulfilled' && result.value.device ? [result.value.device] : [],
    );
  }

  static async getCurrentDeviceSigner(owner: string): Promise<string | undefined> {
    return (await getCurrentDeviceKey(owner))?.signer;
  }

  static getPendingRevocations(owner: string): string[] {
    return ownerPending(owner).map((item) => item.signer);
  }

  static hadDeviceListingFailures(): boolean {
    return this.deviceListingHadFailures;
  }

  static getUnlistedDeviceSigners(): string[] {
    return [...this.deviceListingUnlistedSigners];
  }

  static async revokeDevice(owner: string, signer: string): Promise<void> {
    if (!isPubkyId(owner) || !isPubkyId(signer)) {
      throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'INVALID_PUBKY', {
        service: ErrorService.Pubchi,
        operation: 'revokeDevice',
      });
    }
    const current = await getCurrentDeviceKey(owner);
    if (current?.signer === signer) markBrowserRevoked(owner);
    const pending = { owner, signer };
    if (!rememberPendingDelegationDeletes([pending])) {
      throw Err.database(DatabaseErrorCode.WRITE_FAILED, 'Could not persist Pubchi device revocation', {
        service: ErrorService.Pubchi,
        operation: 'revokeDevice',
      });
    }
    // The local key goes first. Later retries skip a signer that still has one, so a failed DELETE would never be retried.
    await deleteDeviceKey(owner, signer);
    if (!sessionCanWritePubchi(owner)) return;
    await deleteAndVerifyMissing(delegationUri(owner, signer), 'revokeDevice');
    replacePendingDelegationDeletesForOwner(
      owner,
      ownerPending(owner).filter((item) => item.signer !== signer),
    );
  }

  static async revokeAllDevices(owner: string): Promise<{
    revoked: string[];
    failed: string[];
    unlisted: number;
  }> {
    // Expired permissions are not listed, but their files go too.
    const [remote, local] = await Promise.all([this.readDeviceDelegations(owner), getDeviceKeys(owner)]);
    for (const device of local) {
      if (!isPubkyId(device.signer)) {
        await deleteDeviceKey(owner, device.signer);
      }
    }
    const unlistedSigners = this.getUnlistedDeviceSigners();
    rememberPendingDelegationDeletes(unlistedSigners.map((signer) => ({ owner, signer })));
    const signers = new Set([
      ...remote.map((device) => device.signer),
      ...local.filter((device) => isPubkyId(device.signer)).map((device) => device.signer),
      ...unlistedSigners,
    ]);
    const results = await Promise.allSettled([...signers].map((signer) => this.revokeDevice(owner, signer)));
    if (!sessionCanWritePubchi(owner)) {
      return {
        revoked: [],
        failed: [...signers],
        unlisted: this.deviceListingUnlistedCount,
      };
    }
    const revoked = results.flatMap((result, index) => (result.status === 'fulfilled' ? [[...signers][index]!] : []));
    return {
      revoked,
      failed: results.flatMap((result, index) => (result.status === 'rejected' ? [[...signers][index]!] : [])),
      // A record that could not be read is still revoked by its file name.
      unlisted: this.deviceListingUnlistedCount - unlistedSigners.filter((signer) => revoked.includes(signer)).length,
    };
  }

  static async createPubchi(params: CreatePubchiParams): Promise<CreatedPubchi> {
    const operationFence = HomeserverService.createWriteFence({ guardFirstPass: true });
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'createPubchi',
      });
    }
    if (!capabilitiesCoverPubchiWrite(params.capabilities)) {
      throw pubchiValidationError('PATH_FORBIDDEN', 'createPubchi');
    }

    const existingPointer = await readBotIfPresent(params.owner);
    const existingBinding = existingPointer
      ? await readOwnerBindingIfPresent(params.owner, existingPointer.bot)
      : undefined;
    operationFence.assertCurrent();

    if (
      existingPointer &&
      existingBinding?.owner === params.owner &&
      existingBinding.bot === existingPointer.bot &&
      existingBinding.status === 'active'
    ) {
      await replaceLocalActiveBinding(existingBinding, operationFence.assertCurrent);
      await refreshPublishedDelegation(params.owner);
      throw Err.client(ClientErrorCode.CONFLICT, 'PUBCHI_ALREADY_EXISTS', {
        service: ErrorService.Pubchi,
        operation: 'createPubchi',
        context: { pubchiCode: 'PUBCHI_ALREADY_EXISTS' },
      });
    }
    // Only read here. A binding that `bot.json` does not name yet can belong to a browser that is creating one now.
    const earlierBots = await listBoundBots(params.owner);
    if (existingPointer?.homeserver_account !== null && existingPointer?.homeserver_account !== undefined) {
      throw Err.client(ClientErrorCode.CONFLICT, 'PUBCHI_ALREADY_EXISTS', {
        service: ErrorService.Pubchi,
        operation: 'createPubchi',
        context: { pubchiCode: 'PUBCHI_ALREADY_EXISTS' },
      });
    }

    clearBrowserRevoked(params.owner);
    const now = Math.floor(Date.now() / 1000);
    // Everything that can fail on this device happens before the first remote write. Once `bot.json` exists,
    // the recovery words must reach the user whatever happens next.
    const device = await loadTrustedDeviceKey(params.owner, now);
    operationFence.assertCurrent();
    const { bot, phrase } = mintBotKey();
    const keyGeneration = existingPointer ? existingPointer.key_generation + 1 : 1;
    const createdAt = existingPointer?.created_at ?? now;
    const displayName = existingPointer?.display_name ?? params.displayName.trim();
    const bindingCandidate = {
      schema: 'pubchi-owner-binding' as const,
      version: 1 as const,
      owner: params.owner,
      bot,
      status: 'active' as const,
      key_generation: keyGeneration,
      created_at: createdAt,
      updated_at: now,
    };
    const parsedBinding = parseOwnerBindingV1(bindingCandidate);
    if (!parsedBinding.ok) throw pubchiValidationError(parsedBinding.code, 'createPubchi');

    const pointerCandidate = {
      schema: 'pubchi-bot' as const,
      version: 1 as const,
      bot,
      owner: params.owner,
      display_name: displayName,
      created_at: createdAt,
      backup_confirmed_at: null,
      homeserver_account: null,
      key_generation: keyGeneration,
    };
    const parsedPointer = parsePubchiBotV1(pointerCandidate);
    if (!parsedPointer.ok) throw pubchiValidationError(parsedPointer.code, 'createPubchi');

    operationFence.assertCurrent();
    await putAndVerifyOwnerBinding(params.owner, parsedBinding.value);
    try {
      operationFence.assertCurrent();
      await putAndVerifyBot(params.owner, parsedPointer.value, existingPointer, { acceptUnread: true });
    } catch (error) {
      if (!(await botWasWrittenAnyway(params.owner, bot, now))) throw error;
    }

    let givenUp = false;
    const isGivenUp = () => givenUp;
    const finishFence = endFenceWhen(operationFence, isGivenUp);
    const finish = async (): Promise<boolean> => {
      try {
        await readAndVerifyOwnerBinding(params.owner, parsedBinding.value);
        await replaceLocalActiveBinding(parsedBinding.value, finishFence.assertCurrent);
        await alignConfigWithBot(params.owner, bot, isGivenUp);
        finishFence.assertCurrent();
        const permission = await publishDeviceDelegation(params.owner, bot, device, { now, explicit: true, isGivenUp });
        return permission !== 'revoked';
      } catch (error) {
        // `ensureDeviceReady` repairs each of these steps, so the new Pubchi is returned with its words.
        Logger.warn('Pubchi was created, but this browser is not ready yet', { error });
        return false;
      }
    };
    // A request that is never answered, or a save that hangs in another tab, must not hold the words back.
    const browserReady = (await withinTime(finish(), CREATION_FINISH_WAIT_MS)) === true;
    givenUp = true;
    if (existingPointer) earlierBots.add(existingPointer.bot);
    await withinTime(revokeLeftoverBindings(params.owner, earlierBots, now), LEFTOVER_BINDINGS_WAIT_MS);

    return {
      bot,
      displayName: parsedPointer.value.display_name,
      createdAt,
      backupConfirmedAt: null,
      verified: true,
      browserReady,
      phrase,
    };
  }

  static async loadPubchi(owner: string): Promise<LoadedPubchi | undefined> {
    const operationFence = HomeserverService.createWriteFence({ guardFirstPass: true });
    const pointer = await readBotIfPresent(owner);
    if (!pointer) return undefined;
    const binding = await readOwnerBindingIfPresent(owner, pointer.bot);
    const verified = isActiveBindingOf(pointer, binding);
    if (verified) {
      await replaceLocalActiveBinding(binding, operationFence.assertCurrent);
      await refreshPublishedDelegation(owner);
    }
    return toLoadedPubchi(pointer, verified);
  }

  static async confirmBackup(params: ConfirmPubchiBackupParams): Promise<LoadedPubchi> {
    if (params.confirmations.length !== 3 || new Set(params.confirmations.map((item) => item.position)).size !== 3) {
      throw pubchiValidationError('SCHEMA_INVALID', 'confirmBackup');
    }
    const words = params.phrase.split(' ');
    const matches = params.confirmations.every(
      ({ position, word }) => position >= 0 && position < 12 && words[position] === word.trim().toLowerCase(),
    );
    if (!matches) throw pubchiValidationError('SIGNATURE_INVALID', 'confirmBackup');

    const bot = phraseToBot(params.phrase);
    const current = await readPublicDocument(botUri(params.owner), parsePubchiBotV1, 'confirmBackup');
    if (current?.owner !== params.owner || current.bot !== bot) {
      throw pubchiValidationError('BOT_MISMATCH', 'confirmBackup');
    }
    const updated = { ...current, backup_confirmed_at: Math.floor(Date.now() / 1000) };
    await putAndVerifyBot(params.owner, updated, current);
    const loaded = await PubchiApplication.loadPubchi(params.owner);
    if (!loaded || loaded.backupConfirmedAt === null) {
      throw pubchiValidationError('SCHEMA_INVALID', 'confirmBackup');
    }
    return loaded;
  }

  static async commitDeleteBinding(params: PubchiBindingWriteParams): Promise<void> {
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'commitDeleteBinding',
      });
    }

    assertPubchiCapability(params.owner);
    if (!sessionCovers(HomeserverService.getCurrentSessionInfo()?.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY)) {
      throw pubchiValidationError('PATH_FORBIDDEN', 'commitDeleteBinding');
    }
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    const { bot } = params;
    const pointer = await readBotIfPresent(params.owner);
    // A tab opened before the Pubchi was replaced still shows the old one. It must not remove its successor.
    if (pointer && pointer.bot !== bot) throw pubchiValidationError('BOT_MISMATCH', 'commitDeleteBinding');
    // The binding and the pointer go last, so an interrupted removal can be retried. A config left behind would
    // name the old bot, and the service refuses a new one until the two match.
    const bindingUrl = ownerBindingUri(params.owner, bot);
    const pointerUrl = botUri(params.owner);
    const files = (await listPubchiFiles(params.owner)).filter((url) => url !== bindingUrl && url !== pointerUrl);
    for (const url of files) {
      // Each file gets its own attempts, so one refused request in a long list does not stop the removal.
      await retryHomeserverWriteAfterReread(fence, () =>
        HomeserverService.request({ fence, method: HttpMethod.DELETE, url, notFoundOk: true }),
      );
    }
    fence.assertCurrent();
    await deleteAndVerifyMissing(bindingUrl, 'commitDeleteBinding');
    // Another device can have made a new Pubchi while the files were deleted one by one.
    const current = await readBotIfPresent(params.owner);
    if (!current || current.bot === bot) await deleteAndVerifyMissing(pointerUrl, 'commitDeleteBinding');
    replacePendingDelegationDeletesForOwner(params.owner, []);
    clearLocalCursors(params.owner);
    await LocalPubchiRecordService.clearOwnerData(params.owner);
  }

  /**
   * Record known device delegations and, when `attemptRemote` is true, DELETE
   * each `delegationUri` while the session still covers write on `/pub/app.pubchi/v1/`.
   *
   * Does NOT delete the owner binding at `/pub/app.pubchi/v1/bots/<bot>.json`.
   * That object is the account-level U→B enrollment; logout revokes this
   * browser's device key, not the bot binding. "Remove bot" is the unenroll path.
   *
   * Never throws: a homeserver failure is recorded in localStorage so the next
   * session of the same owner can finish the DELETE. A previous identity's
   * remote delegation cannot be revoked without that identity's live session.
   *
   * When `includeLocalKeys` is false (sign-in / reconcile drains), a stored
   * record that names a currently-live local device key is skipped (no DELETE)
   * but retained. Logout keeps the default `includeLocalKeys: true` so the
   * live device is revoked.
   */
  static async unpublishKnownDelegations(
    owner: string | undefined,
    options: UnpublishOptions = { attemptRemote: true },
  ): Promise<{ failed: PendingDelegationDelete[] }> {
    try {
      if (!owner) return { failed: [] };

      const includeLocalKeys = options.includeLocalKeys !== false;
      const listed = includeLocalKeys ? await listKnownDelegations(owner) : { kind: 'ok' as const, items: [] };
      if (listed.kind === 'defer') {
        Logger.warn('Pubchi device-key read timed out; deferring pending drain', { owner });
        return { failed: ownerPending(owner) };
      }
      const known = listed.items;
      if (known.length === 0 && ownerPending(owner).length === 0) return { failed: [] };
      if (known.length) rememberPendingDelegationDeletes(known);

      const liveLookup = await liveDeviceSigners(owner);
      if (!liveLookup.ok && (liveLookup.defer || !includeLocalKeys)) {
        Logger.warn('Pubchi live-device lookup failed; deferring pending drain', { owner });
        return { failed: ownerPending(owner) };
      }
      const liveSigners = liveLookup.ok ? liveLookup.signers : new Set<string>();
      const skippedLive: PendingDelegationDelete[] = [];
      const toDeleteByKey = new Map<string, PendingDelegationDelete>();
      for (const item of [...ownerPending(owner), ...known]) {
        const parsed = parsePendingEntry(item);
        if (!parsed) continue;
        if (!includeLocalKeys && liveSigners.has(parsed.signer)) {
          skippedLive.push(parsed);
          continue;
        }
        toDeleteByKey.set(`${parsed.owner}:${parsed.signer}`, parsed);
      }
      const toDelete = [...toDeleteByKey.values()];
      if (!options.attemptRemote) {
        return { failed: dedupePending([...skippedLive, ...toDelete]) };
      }
      if (!sessionCanWritePubchi(owner)) {
        const retained = dedupePending([...skippedLive, ...toDelete]);
        replacePendingDelegationDeletesForOwner(owner, retained);
        return { failed: retained };
      }

      const retryable: PendingDelegationDelete[] = [];
      const authTerminal: PendingDelegationDelete[] = [];
      const revoked: PendingDelegationDelete[] = [];
      const results = await Promise.allSettled(
        toDelete.map((item) => withinTime(deleteDelegationRecord(item), PUBCHI_DELEGATION_DELETE_TIMEOUT_MS)),
      );
      results.forEach((result, index) => {
        const item = toDelete[index];
        if (!item) return;
        if (result.status === 'fulfilled' && result.value !== TIMED_OUT) {
          revoked.push(item);
          return;
        }
        const error = result.status === 'rejected' ? result.reason : 'timed out';
        if (isAuthDenied(error)) {
          authTerminal.push(item);
          return;
        }
        Logger.warn('Pubchi delegation DELETE failed; logout continues', {
          owner: item.owner,
          signer: item.signer,
          error,
        });
        retryable.push(item);
      });
      // A key without its delegation is useless, and leaving it would queue the same revocation again. A failed
      // local delete must not keep a finished revocation pending.
      await Promise.allSettled(revoked.map((item) => deleteDeviceKey(item.owner, item.signer)));
      const retained = dedupePending([...skippedLive, ...authTerminal, ...retryable]);
      replacePendingDelegationDeletesForOwner(owner, retained);
      return { failed: retained };
    } catch (error) {
      Logger.warn('Pubchi unpublish threw; sign-out continues', { error });
      return { failed: owner ? ownerPending(owner) : [] };
    }
  }

  /**
   * Reconcile the Dexie binding with the homeserver object at
   * `pubky://<owner>/pub/app.pubchi/v1/bots/<B>.json`. Revoke the local row only
   * on explicit 404/absence or a parsed body with `status !== 'active'`.
   * A malformed 200 or a parsed body whose `owner`/`bot` do not match the
   * requested binding is treated as transient — the local row is kept.
   */
  static async reconcileActiveBinding(owner: string): Promise<PubchiBindingRecordResult | undefined> {
    if (!isPubchiEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'reconcileActiveBinding',
      });
    }

    await wipeLocalStateFromOtherIdentities(owner);
    await PubchiApplication.unpublishKnownDelegations(owner, { attemptRemote: true, includeLocalKeys: false });

    const local = await LocalPubchiBindingService.readActive(owner);
    if (!local) return findLegacyActiveBinding(owner);

    const uri = ownerBindingUri(owner, local.bot);
    let present: boolean;
    try {
      present = await HomeserverService.exists(uri);
    } catch {
      return local;
    }

    if (!present) {
      await markBindingRevoked(local);
      return undefined;
    }

    try {
      const remote = await HomeserverService.request({ method: HttpMethod.GET, url: uri });
      const parsed = parseOwnerBindingV1(remote);
      if (!parsed.ok) {
        return local;
      }
      if (parsed.value.status !== 'active') {
        await markBindingRevoked(local);
        return undefined;
      }
      if (parsed.value.bot !== local.bot || parsed.value.owner !== owner) {
        return local;
      }
      const record = { ...parsed.value, id: bindingRecordId(owner, parsed.value.bot) };
      await LocalPubchiBindingService.upsert(record);
      await refreshPublishedDelegation(owner);
      return parsed.value;
    } catch {
      return local;
    }
  }

  static async prepareTagSuggestionApplication(
    recordId: string,
    suggestionIndex: number,
    owner: string,
    capabilities: string[],
  ) {
    const record = await LocalPubchiRecordService.getTagApplication(recordId);
    const binding = record ? tagApplicationBinding(record) : undefined;
    const status = record?.statuses?.[suggestionIndex] ?? 'proposed';
    if (!record || !binding || record.owner !== owner || (status !== 'proposed' && status !== 'failed')) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion binding is no longer applicable', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionApplication',
      });
    }
    const problem = tagSuggestionApplyProblem(binding, suggestionIndex, { info: { capabilities } });
    if (problem) throw pubchiValidationError(problem, 'prepareTagSuggestionApplication');
    const responseSha256 = await sha256Hex(canonicalJson(record.response));
    if (responseSha256 !== record.response_sha256 || record.response_run_id !== binding.response.run_id) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Stored Pubchi tag suggestion response is invalid', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionApplication',
      });
    }
    const suggestion = binding.response.tag_suggestions?.[suggestionIndex];
    if (!suggestion || !binding.response.target?.snapshot_sha256) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion is missing', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionApplication',
      });
    }
    await this.assertAssisted(owner);
    const tagParams = this.tagSuggestionParams(binding.target, binding.owner, suggestion.label);
    await this.assertTagSuggestionTargetUnchanged(binding);
    const applicationId = await this.tagSuggestionApplicationId(binding, suggestion.label);
    await this.writeTagSuggestionReceipt(binding, suggestionIndex, applicationId, 'applying');
    await LocalPubchiRecordService.updateTagSuggestion(recordId, suggestionIndex, {
      status: 'applying',
      operation: 'apply',
      alreadyExisted: null,
      tagDocumentSha256: null,
    });
    return { applicationId, tagParams };
  }

  private static async assertTagSuggestionTargetUnchanged(
    binding: NonNullable<ReturnType<typeof tagApplicationBinding>>,
  ): Promise<void> {
    const operation = 'assertTagSuggestionTargetUnchanged';
    const { target } = binding;
    let sha256: string | undefined;
    try {
      const source =
        target.kind === 'post'
          ? await this.readPublicPostHead(target.uri)
          : decodeObject(target.uri, await HomeserverService.getFreshBytes(target.uri), 'user');
      sha256 = source ? await sha256Hex(canonicalJson(projectTargetSnapshot(target, source))) : undefined;
    } catch (cause) {
      // A failed request says nothing about the target. A missing or unreadable one is no longer what was suggested for.
      if (cause instanceof AppError && !hasHttpStatus(cause, HttpStatusCode.NOT_FOUND)) throw cause;
    }
    if (!sha256 || sha256 !== binding.response.target?.snapshot_sha256) {
      throw pubchiValidationError('TARGET_CHANGED', operation);
    }
  }

  static async finalizeTagSuggestionApplication(
    recordId: string,
    suggestionIndex: number,
    applicationId: string,
    status: 'applied' | 'superseded' | 'failed' | 'reverted',
    tagUri?: string,
    alreadyExisted?: boolean | null,
  ): Promise<void> {
    const record = await this.requireTagApplication(recordId, 'finalizeTagSuggestionApplication');
    const binding = tagApplicationBinding(record);
    if (!binding) throw pubchiValidationError('SCHEMA_INVALID', 'finalizeTagSuggestionApplication');
    await this.writeTagSuggestionReceipt(
      binding,
      suggestionIndex,
      applicationId,
      status,
      tagUri,
      alreadyExisted,
      record.tag_document_sha256?.[suggestionIndex],
    );
    await LocalPubchiRecordService.updateTagSuggestion(recordId, suggestionIndex, { status });
  }

  static async markTagSuggestionReconciliationPending(recordId: string, suggestionIndex: number): Promise<void> {
    await this.changeTagSuggestion(
      recordId,
      suggestionIndex,
      { status: 'reconciliation-pending' },
      'markTagSuggestionReconciliationPending',
    );
  }

  static async recordTagSuggestionApplyOutcome(
    recordId: string,
    suggestionIndex: number,
    alreadyExisted: boolean,
    tagDocumentSha256: string | undefined,
  ): Promise<void> {
    if (!tagDocumentSha256 || !SHA256_HEX_RE.test(tagDocumentSha256)) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag application document proof is missing', {
        service: ErrorService.Pubchi,
        operation: 'recordTagSuggestionApplyOutcome',
      });
    }
    await this.changeTagSuggestion(
      recordId,
      suggestionIndex,
      { operation: 'apply', alreadyExisted, tagDocumentSha256 },
      'recordTagSuggestionApplyOutcome',
    );
  }

  static async recordTagSuggestionRevertOperation(recordId: string, suggestionIndex: number): Promise<void> {
    await this.changeTagSuggestion(
      recordId,
      suggestionIndex,
      { operation: 'revert' },
      'recordTagSuggestionRevertOperation',
    );
  }

  private static async changeTagSuggestion(
    recordId: string,
    suggestionIndex: number,
    change: PubchiTagSuggestionChange,
    operation: string,
  ): Promise<void> {
    await this.requireTagApplication(recordId, operation);
    await LocalPubchiRecordService.updateTagSuggestion(recordId, suggestionIndex, change);
  }

  private static async requireTagApplication(recordId: string, operation: string): Promise<PubchiTagApplicationRecord> {
    const record = await LocalPubchiRecordService.getTagApplication(recordId);
    if (!record) {
      throw Err.database(DatabaseErrorCode.RECORD_NOT_FOUND, 'Stored Pubchi tag suggestion is missing', {
        service: ErrorService.Pubchi,
        operation,
      });
    }
    return record;
  }

  static async rehydrateTagSuggestionStatuses(recordId: string, owner: string): Promise<Record<number, string>> {
    const record = await LocalPubchiRecordService.getTagApplication(recordId);
    const binding = record ? tagApplicationBinding(record) : undefined;
    if (!record || !binding || record.owner !== owner) return {};
    const statuses = { ...(record.statuses ?? {}) };
    await Promise.all(
      (binding.response.tag_suggestions ?? []).map(async (suggestion, index) => {
        if (statuses[index] !== 'proposed') return;
        try {
          const applicationId = await this.tagSuggestionApplicationId(binding, suggestion.label);
          const receipt = await this.readTagSuggestionReceipt(binding.owner, binding.target.uri, applicationId);
          if (receipt?.status !== 'applying') return;
          // An approval that started while this was loading owns the state from here on.
          const latest = await LocalPubchiRecordService.getTagApplication(recordId);
          if (latest?.statuses?.[index] !== 'proposed') return;
          if (this.approvalOperationsInFlight.has(`${recordId}:${index}`)) return;
          statuses[index] = 'applying';
          await LocalPubchiRecordService.updateTagSuggestion(recordId, index, {
            status: 'applying',
            operation: 'apply',
            alreadyExisted: null,
            tagDocumentSha256: null,
          });
        } catch {}
      }),
    );
    return statuses;
  }

  static async reconcileTagSuggestionApplication(
    recordId: string,
    suggestionIndex: number,
    owner: string,
  ): Promise<'proposed' | 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted' | 'reconciliation-pending'> {
    const record = await LocalPubchiRecordService.getTagApplication(recordId);
    const binding = record ? tagApplicationBinding(record) : undefined;
    if (!record || !binding || binding.owner !== owner) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion cannot be reconciled', {
        service: ErrorService.Pubchi,
        operation: 'reconcileTagSuggestionApplication',
      });
    }
    if (this.approvalOperationsInFlight.has(`${recordId}:${suggestionIndex}`)) {
      return record.statuses?.[suggestionIndex] ?? 'reconciliation-pending';
    }
    const suggestion = binding.response.tag_suggestions?.[suggestionIndex];
    if (!suggestion) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion is missing', {
        service: ErrorService.Pubchi,
        operation: 'reconcileTagSuggestionApplication',
      });
    }
    try {
      const tag = TagNormalizer.from(this.tagSuggestionParams(binding.target, binding.owner, suggestion.label));
      const applicationId = await this.tagSuggestionApplicationId(binding, suggestion.label);
      const receipt = await this.readTagSuggestionReceipt(binding.owner, binding.target.uri, applicationId);
      if (receipt) {
        const { state: tagState, sha256 } = await this.readTagSuggestionPublicFile(tag.tagUrl);
        let alreadyExisted = record.already_existed?.[suggestionIndex];
        // Another file than the one that was sent: the write never landed, and the user added the tag since.
        const sentSha256 = record.tag_document_sha256?.[suggestionIndex];
        if (receipt.status !== 'applied' && alreadyExisted === false && sentSha256 && sha256 && sha256 !== sentSha256) {
          alreadyExisted = true;
          await this.recordTagSuggestionApplyOutcome(recordId, suggestionIndex, true, sha256);
        }
        const reconciled = reconcileTagSuggestionState({
          receiptStatus: receipt.status,
          tagState,
          operation: record.operations?.[suggestionIndex] ?? 'apply',
          alreadyExisted,
          reportOutsideRemoval: false,
        });
        if (reconciled.receiptStatus) {
          await this.finalizeTagSuggestionApplication(
            recordId,
            suggestionIndex,
            applicationId,
            reconciled.receiptStatus,
            tag.tagUrl,
            alreadyExisted,
          );
          return reconciled.receiptStatus;
        }
        if (reconciled.status !== 'reconciliation-pending' && reconciled.status !== 'reverted-outside') {
          await LocalPubchiRecordService.updateTagSuggestion(recordId, suggestionIndex, { status: reconciled.status });
          return reconciled.status;
        }
      }
    } catch {}
    await this.markTagSuggestionReconciliationPending(recordId, suggestionIndex);
    return 'reconciliation-pending';
  }

  private static async tagSuggestionApplicationId(
    binding: NonNullable<ReturnType<typeof tagApplicationBinding>>,
    label: string,
  ): Promise<string> {
    return sha256Hex(
      canonicalJson({ owner: binding.owner, run_id: binding.response.run_id, target_uri: binding.target.uri, label }),
    );
  }

  static async prepareTagSuggestionRevert(recordId: string, suggestionIndex: number, owner: string) {
    const record = await LocalPubchiRecordService.getTagApplication(recordId);
    const binding = record ? tagApplicationBinding(record) : undefined;
    if (!record || !binding || record.owner !== owner || record.statuses?.[suggestionIndex] !== 'applied') {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion cannot be reverted', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionRevert',
      });
    }
    const suggestion = binding.response.tag_suggestions?.[suggestionIndex];
    if (!suggestion) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion is missing', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionRevert',
      });
    }
    const applicationId = await this.tagSuggestionApplicationId(binding, suggestion.label);
    const receipt = await this.readTagSuggestionReceipt(binding.owner, binding.target.uri, applicationId);
    const tagParams = this.tagSuggestionParams(binding.target, binding.owner, suggestion.label);
    const tag = TagNormalizer.from(tagParams);
    const tagDocumentSha256 = receipt?.tag_document_sha256;
    if (
      !receipt ||
      receipt.status !== 'applied' ||
      receipt.already_existed !== false ||
      receipt.owner !== binding.owner ||
      receipt.bot !== binding.bot ||
      receipt.application_id !== applicationId ||
      receipt.run_id !== binding.response.run_id ||
      receipt.target.kind !== binding.target.kind ||
      receipt.target.uri !== binding.target.uri ||
      receipt.target.snapshot_sha256 !== binding.response.target?.snapshot_sha256 ||
      receipt.label !== suggestion.label ||
      receipt.suggestion_sha256 !== (await sha256Hex(canonicalJson(suggestion))) ||
      receipt.tag_uri !== tag.tagUrl ||
      typeof tagDocumentSha256 !== 'string' ||
      !SHA256_HEX_RE.test(tagDocumentSha256) ||
      (record.tag_document_sha256?.[suggestionIndex] != null &&
        record.tag_document_sha256[suggestionIndex] !== tagDocumentSha256)
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion receipt cannot be reverted', {
        service: ErrorService.Pubchi,
        operation: 'prepareTagSuggestionRevert',
      });
    }
    return { applicationId, tagParams, tagDocumentSha256 };
  }

  static async discoverTagSuggestions(
    owner: string,
    targetUri: string,
    isCurrent: () => boolean = () => true,
    liveRecordId?: string,
  ): Promise<DiscoveredTagSuggestion[]> {
    if (!sessionCanWritePrivatePubchi(owner)) return [];
    const liveIds = new Set<string>();
    const liveRecord = liveRecordId ? await LocalPubchiRecordService.getTagApplication(liveRecordId) : undefined;
    if (liveRecord) {
      const binding = tagApplicationBinding(liveRecord);
      if (binding?.target.uri === targetUri) {
        for (const suggestion of binding.response.tag_suggestions ?? []) {
          liveIds.add(await this.tagSuggestionApplicationId(binding, suggestion.label));
          if (!isCurrent()) return [];
        }
      }
    }
    if (!isCurrent()) return [];
    const directory = await tagReceiptsDirectory(owner, targetUri);
    const files = await HomeserverService.listAll({ baseDirectory: directory });
    const discovered: Array<DiscoveredTagSuggestion | undefined> = new Array(files.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(4, files.length) }, async () => {
      for (;;) {
        if (!isCurrent()) return;
        const index = next++;
        const file = files[index];
        if (!file) return;
        const applicationId = file.slice(directory.length, -'.json'.length);
        if (file !== `${directory}${applicationId}.json` || !SHA256_HEX_RE.test(applicationId)) continue;
        if (liveIds.has(applicationId)) continue;
        try {
          const raw = await HomeserverService.requestRawText(file, { notFoundAsNull: true });
          if (!isCurrent()) return;
          const parsed = raw === null ? undefined : parsePubchiDocumentText(raw, parsePubchiTagApplication);
          if (
            !parsed?.ok ||
            parsed.value.owner !== owner ||
            parsed.value.target.uri !== targetUri ||
            parsed.value.application_id !== applicationId
          )
            continue;
          const receipt = parsed.value;
          const tag = TagNormalizer.from(this.tagSuggestionParams(receipt.target, owner, receipt.label));
          const tagState = await this.readTagSuggestionPublicTag(tag.tagUrl);
          if (!isCurrent()) return;
          const { status } = reconcileTagSuggestionState({
            receiptStatus: receipt.status,
            tagState,
            operation: 'apply',
            alreadyExisted: receipt.already_existed,
            reportOutsideRemoval: true,
          });
          discovered[index] = {
            applicationId: receipt.application_id,
            owner: receipt.owner,
            target: receipt.target,
            label: receipt.label,
            status,
            alreadyExisted: receipt.already_existed ?? null,
          };
        } catch {}
      }
    });
    await Promise.all(workers);
    return discovered.filter((suggestion): suggestion is DiscoveredTagSuggestion => suggestion !== undefined);
  }

  static async prepareDiscoveredTagSuggestionRevert(owner: string, targetUri: string, applicationId: string) {
    const receipt = await this.readDiscoveredTagSuggestionReceipt(owner, targetUri, applicationId);
    const tagDocumentSha256 = receipt.tag_document_sha256;
    if (
      receipt.owner !== owner ||
      receipt.target.uri !== targetUri ||
      receipt.application_id !== applicationId ||
      receipt.status !== 'applied' ||
      receipt.already_existed !== false ||
      typeof tagDocumentSha256 !== 'string' ||
      !SHA256_HEX_RE.test(tagDocumentSha256)
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt cannot be reverted', {
        service: ErrorService.Pubchi,
        operation: 'validatePubchiState',
      });
    }
    const tagParams = this.tagSuggestionParams(receipt.target, receipt.owner, receipt.label);
    const tag = TagNormalizer.from(tagParams);
    if (receipt.tag_uri !== tag.tagUrl)
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt tag URI is not canonical', {
        service: ErrorService.Pubchi,
        operation: 'validatePubchiState',
      });
    if ((await this.readTagSuggestionPublicTag(tag.tagUrl)) !== 'present-canonical')
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt tag is not canonical', {
        service: ErrorService.Pubchi,
        operation: 'validatePubchiState',
      });
    return { receipt, tagParams, tagDocumentSha256 };
  }

  static async finalizeDiscoveredTagSuggestionRevert(
    owner: string,
    targetUri: string,
    applicationId: string,
    expectedReceipt: PubchiTagApplication,
    isCurrent: () => boolean = () => true,
  ): Promise<DiscoveredTagSuggestion | undefined> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      if (!isCurrent()) return undefined;
      const receipt = await this.readDiscoveredTagSuggestionReceipt(owner, targetUri, applicationId);
      if (!isCurrent()) return undefined;
      if (
        receipt.owner !== owner ||
        receipt.target.uri !== targetUri ||
        receipt.application_id !== applicationId ||
        receipt.status !== 'applied' ||
        receipt.already_existed !== false ||
        !this.sameDiscoveredTagSuggestionAuthority(receipt, expectedReceipt)
      )
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt cannot be finalized', {
          service: ErrorService.Pubchi,
          operation: 'validatePubchiState',
        });
      const updated = { ...receipt, status: 'reverted' as const, reverted_at: Math.floor(Date.now() / 1000) };
      await writeReceipt(await tagReceiptUri(owner, targetUri, applicationId), updated, fence);
      return this.toDiscoveredTagSuggestion(updated, 'reverted');
    });
  }

  static async reconcileDiscoveredTagSuggestion(
    owner: string,
    targetUri: string,
    applicationId: string,
    isCurrent: () => boolean = () => true,
  ): Promise<DiscoveredTagSuggestion | undefined> {
    if (!isCurrent()) return undefined;
    const receipt = await this.readDiscoveredTagSuggestionReceipt(owner, targetUri, applicationId);
    if (!isCurrent()) return undefined;
    if (receipt.owner !== owner || receipt.target.uri !== targetUri || receipt.application_id !== applicationId)
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt cannot be reconciled', {
        service: ErrorService.Pubchi,
        operation: 'validatePubchiState',
      });
    const tag = TagNormalizer.from(this.tagSuggestionParams(receipt.target, receipt.owner, receipt.label));
    const tagState = await this.readTagSuggestionPublicTag(tag.tagUrl);
    if (!isCurrent()) return undefined;
    const reconciled = reconcileTagSuggestionState({
      receiptStatus: receipt.status,
      tagState,
      operation: 'apply',
      alreadyExisted: receipt.already_existed,
      reportOutsideRemoval: true,
    });
    if (!reconciled.receiptStatus) return this.toDiscoveredTagSuggestion(receipt, reconciled.status);
    return this.writeDiscoveredTagSuggestionStatus(
      owner,
      targetUri,
      applicationId,
      reconciled.receiptStatus,
      receipt,
      isCurrent,
    );
  }

  private static async writeDiscoveredTagSuggestionStatus(
    owner: string,
    targetUri: string,
    applicationId: string,
    status: Exclude<TagSuggestionReceiptStatus, 'applying'>,
    expectedReceipt: PubchiTagApplication,
    isCurrent: () => boolean,
  ): Promise<DiscoveredTagSuggestion | undefined> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      if (!isCurrent()) return undefined;
      const receipt = await this.readDiscoveredTagSuggestionReceipt(owner, targetUri, applicationId);
      if (!isCurrent()) return undefined;
      if (
        receipt.owner !== owner ||
        receipt.target.uri !== targetUri ||
        receipt.application_id !== applicationId ||
        !this.sameDiscoveredTagSuggestionAuthority(receipt, expectedReceipt)
      )
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt changed during reconciliation', {
          service: ErrorService.Pubchi,
          operation: 'validatePubchiState',
        });
      const updated = { ...receipt, status };
      await writeReceipt(await tagReceiptUri(owner, targetUri, applicationId), updated, fence);
      return this.toDiscoveredTagSuggestion(updated, status);
    });
  }

  private static async readDiscoveredTagSuggestionReceipt(
    owner: string,
    targetUri: string,
    applicationId: string,
  ): Promise<PubchiTagApplication> {
    const receipt = await this.readTagSuggestionReceipt(owner, targetUri, applicationId);
    if (!receipt)
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Receipt is missing', {
        service: ErrorService.Pubchi,
        operation: 'readDiscoveredTagSuggestionReceipt',
      });
    return receipt;
  }

  private static tagSuggestionParams(target: PubchiTarget, owner: string, label: string) {
    const parsed = parsePubchiTarget(target);
    if (!parsed)
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Invalid tag suggestion target', {
        service: ErrorService.Pubchi,
        operation: 'tagSuggestionParams',
      });
    return {
      taggedKind: parsed.kind === 'post' ? TagKind.POST : TagKind.USER,
      taggedId: parsed.kind === 'post' ? buildCompositeId({ pubky: parsed.owner, id: parsed.id }) : parsed.owner,
      label,
      taggerId: owner,
    };
  }

  private static sameDiscoveredTagSuggestionAuthority(
    receipt: PubchiTagApplication,
    expected: PubchiTagApplication,
  ): boolean {
    return (
      receipt.owner === expected.owner &&
      receipt.bot === expected.bot &&
      receipt.application_id === expected.application_id &&
      receipt.run_id === expected.run_id &&
      receipt.target.kind === expected.target.kind &&
      receipt.target.uri === expected.target.uri &&
      receipt.target.snapshot_sha256 === expected.target.snapshot_sha256 &&
      receipt.label === expected.label &&
      receipt.suggestion_sha256 === expected.suggestion_sha256 &&
      receipt.status === expected.status &&
      receipt.already_existed === expected.already_existed &&
      receipt.tag_uri === expected.tag_uri &&
      receipt.tag_document_sha256 === expected.tag_document_sha256
    );
  }

  private static toDiscoveredTagSuggestion(
    receipt: PubchiTagApplication,
    status: DiscoveredTagSuggestion['status'],
  ): DiscoveredTagSuggestion {
    return {
      applicationId: receipt.application_id,
      owner: receipt.owner,
      target: receipt.target,
      label: receipt.label,
      status,
      alreadyExisted: receipt.already_existed ?? null,
    };
  }

  private static async readTagSuggestionReceipt(
    owner: string,
    targetUri: string,
    applicationId: string,
  ): Promise<PubchiTagApplication | undefined> {
    return readPrivateDocument(
      await tagReceiptUri(owner, targetUri, applicationId),
      parsePubchiTagApplication,
      'readTagSuggestionReceipt',
    );
  }

  private static async readTagSuggestionPublicTag(tagUrl: string): Promise<TagSuggestionPublicState> {
    return (await this.readTagSuggestionPublicFile(tagUrl)).state;
  }

  private static async readTagSuggestionPublicFile(
    tagUrl: string,
  ): Promise<{ state: TagSuggestionPublicState; sha256?: string }> {
    try {
      const stored = await HomeserverService.getFreshBytes(tagUrl, { notFoundAsNull: true });
      if (!stored) return { state: 'absent' };
      // The codec checks the stored target and label against the hash in the expected tag URL.
      decodeObject(tagUrl, stored, 'tag');
      return { state: 'present-canonical', sha256: await sha256Hex(stored) };
    } catch {
      return { state: 'indeterminate' };
    }
  }

  private static async writeTagSuggestionReceipt(
    binding: NonNullable<ReturnType<typeof tagApplicationBinding>>,
    suggestionIndex: number,
    applicationId: string,
    status: 'applying' | 'applied' | 'superseded' | 'failed' | 'reverted',
    tagUri?: string,
    alreadyExisted?: boolean | null,
    tagDocumentSha256?: string | null,
  ): Promise<void> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      const suggestion = binding.response.tag_suggestions?.[suggestionIndex];
      if (!suggestion || !binding.response.target?.snapshot_sha256) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Tag suggestion receipt is incomplete', {
          service: ErrorService.Pubchi,
          operation: 'writeTagSuggestionReceipt',
        });
      }
      const existing = (await this.readTagSuggestionReceipt(binding.owner, binding.target.uri, applicationId)) ?? {};
      const receipt = {
        ...existing,
        schema: 'pubchi-tag-application',
        version: 1,
        application_id: applicationId,
        owner: binding.owner,
        bot: binding.bot,
        run_id: binding.response.run_id,
        target: { ...binding.target, snapshot_sha256: binding.response.target.snapshot_sha256 },
        label: suggestion.label,
        source: suggestion.source,
        evidence: suggestion.evidence,
        suggestion_sha256: await sha256Hex(canonicalJson(suggestion)),
        status,
        ...(status === 'applying'
          ? { tag_document_sha256: null }
          : tagDocumentSha256
            ? { tag_document_sha256: tagDocumentSha256 }
            : {}),
        ...(status === 'applying'
          ? { already_existed: null }
          : alreadyExisted !== undefined
            ? { already_existed: alreadyExisted }
            : {}),
        suggested_at: binding.response.generated_at,
        ...(tagUri ? { tag_uri: tagUri } : {}),
        ...(status === 'applied' ? { applied_at: Math.floor(Date.now() / 1000) } : {}),
        ...(status === 'reverted' ? { reverted_at: Math.floor(Date.now() / 1000) } : {}),
      };
      await writeReceipt(await tagReceiptUri(binding.owner, binding.target.uri, applicationId), receipt, fence);
    });
  }

  static async prepareDraftPostApplication(recordId: string, owner: string, capabilities: string[]) {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    const binding = record ? draftPostBinding(record) : undefined;
    if (
      !record ||
      !binding ||
      record.owner !== owner ||
      (record.status !== 'proposed' && record.status !== 'failed') ||
      // This draft already has a post. Publishing again would create a second one.
      record.composite_post_id !== undefined
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post is no longer applicable', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostApplication',
      });
    }
    const problem = draftPostPublishProblem(binding, { info: { capabilities } });
    if (problem) throw pubchiValidationError(problem, 'prepareDraftPostApplication');
    const responseSha256 = await sha256Hex(canonicalJson(record.response));
    if (responseSha256 !== record.response_sha256 || record.response_run_id !== binding.response.run_id) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Stored Pubchi draft post response is invalid', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostApplication',
      });
    }
    const draft = binding.response.draft_post;
    if (!draft) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post is missing', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostApplication',
      });
    }
    await this.assertAssisted(owner);
    const applicationId = await this.draftPostApplicationId(binding);
    await this.writeDraftPostReceipt(binding, applicationId, 'applying');
    await LocalPubchiRecordService.updateDraftPost(recordId, { status: 'applying', updated_at: Date.now() });
    return { applicationId, draft };
  }

  static async prepareDraftPostReject(recordId: string, owner: string, capabilities: string[]): Promise<void> {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    const binding = record ? draftPostBinding(record) : undefined;
    if (
      !record ||
      !binding ||
      record.owner !== owner ||
      (record.status !== 'proposed' && record.status !== 'failed') ||
      !canRejectDraftPost(binding, { info: { capabilities } })
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post cannot be rejected', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostReject',
      });
    }
    const responseSha256 = await sha256Hex(canonicalJson(record.response));
    if (responseSha256 !== record.response_sha256 || record.response_run_id !== binding.response.run_id) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Stored Pubchi draft post response is invalid', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostReject',
      });
    }
    const applicationId = await this.draftPostApplicationId(binding);
    await this.writeDraftPostReceipt(binding, applicationId, 'rejected');
    await LocalPubchiRecordService.updateDraftPost(recordId, { status: 'rejected', updated_at: Date.now() });
  }

  static async prepareDraftPostRevert(recordId: string, owner: string) {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    const binding = record ? draftPostBinding(record) : undefined;
    if (
      !record ||
      !binding ||
      record.owner !== owner ||
      record.status !== 'applied' ||
      !record.composite_post_id ||
      !record.publication_confirmed
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post cannot be reverted', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostRevert',
      });
    }
    const applicationId = await this.draftPostApplicationId(binding);
    const receipt = await this.readDraftPostReceipt(binding, applicationId);
    const post = record.post_uri && parsePubchiTarget({ kind: 'post', uri: record.post_uri });
    if (
      !post ||
      post.kind !== 'post' ||
      post.owner !== owner ||
      buildCompositeId({ pubky: owner, id: post.id }) !== record.composite_post_id ||
      !receipt ||
      receipt.status !== 'applied' ||
      receipt.post_uri !== record.post_uri
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post receipt cannot be reverted', {
        service: ErrorService.Pubchi,
        operation: 'prepareDraftPostRevert',
      });
    }
    const compositePostId = record.composite_post_id;
    const tags = (record.published_tags ?? []).map(({ label, document_sha256 }) => ({
      tagParams: { taggedKind: TagKind.POST, taggedId: compositePostId, label, taggerId: owner },
      tagDocumentSha256: document_sha256,
    }));
    return { applicationId, compositePostId, tags };
  }

  static async finalizeDraftPostApplication(
    recordId: string,
    applicationId: string,
    status: 'applied' | 'failed' | 'reverted',
  ): Promise<void> {
    const record = await this.requireDraftPost(recordId, 'finalizeDraftPostApplication');
    const binding = draftPostBinding(record);
    if (!binding) throw pubchiValidationError('SCHEMA_INVALID', 'finalizeDraftPostApplication');
    await this.writeDraftPostReceipt(binding, applicationId, status, record.post_uri);
    await LocalPubchiRecordService.updateDraftPost(recordId, { status, updated_at: Date.now() });
  }

  /** Nothing was published, so Retry and Reject must work even when the receipt cannot be updated now. */
  static async failDraftPostApplication(recordId: string, applicationId: string): Promise<void> {
    try {
      await this.finalizeDraftPostApplication(recordId, applicationId, 'failed');
    } catch {
      await LocalPubchiRecordService.updateDraftPost(recordId, { status: 'failed', updated_at: Date.now() });
    }
  }

  static async markDraftPostReconciliationPending(recordId: string): Promise<void> {
    await this.requireDraftPost(recordId, 'markDraftPostReconciliationPending');
    await LocalPubchiRecordService.updateDraftPost(recordId, {
      status: 'reconciliation-pending',
      updated_at: Date.now(),
    });
  }

  /**
   * Keeps what an undo needs: the post's own ID and every tag written with it. Runs while the post is live and
   * before its tags are, so a later failure can still be undone.
   */
  static async recordDraftPostApplyOutcome(recordId: string, { compositePostId, tags }: TSyncedPost): Promise<void> {
    const { owner } = await this.requireDraftPost(recordId, 'recordDraftPostApplyOutcome');
    const { pubky, id } = parseCompositeId(compositePostId);
    if (pubky !== owner) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post was not published as you', {
        service: ErrorService.Pubchi,
        operation: 'recordDraftPostApplyOutcome',
      });
    }
    const publishedTags = await Promise.all(
      tags.map(async ({ label, tagBody }) => ({ label, document_sha256: await sha256Hex(tagBody) })),
    );
    await LocalPubchiRecordService.updateDraftPost(recordId, {
      composite_post_id: compositePostId,
      publication_confirmed: true,
      post_uri: buildUri(pubky, 'post', id),
      published_tags: publishedTags,
      updated_at: Date.now(),
    });
  }

  /** Asks the homeserver, not the local cache, which can have lost the post. */
  static async isDraftPostRemoved(recordId: string): Promise<boolean> {
    const { post_uri: postUri } = await this.requireDraftPost(recordId, 'isDraftPostRemoved');
    return postUri !== undefined && (await this.readDraftPostPublicPost(postUri)) === 'absent';
  }

  private static async requireDraftPost(recordId: string, operation: string): Promise<PubchiDraftPostRecord> {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    if (!record) {
      throw Err.database(DatabaseErrorCode.RECORD_NOT_FOUND, 'Stored Pubchi draft post is missing', {
        service: ErrorService.Pubchi,
        operation,
      });
    }
    return record;
  }

  static async rehydrateDraftPostStatus(recordId: string, owner: string): Promise<string | undefined> {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    const binding = record ? draftPostBinding(record) : undefined;
    if (!record || !binding || record.owner !== owner) return undefined;
    if (record.status !== 'proposed') return record.status;
    try {
      const applicationId = await this.draftPostApplicationId(binding);
      const receipt = await this.readDraftPostReceipt(binding, applicationId);
      if (receipt?.status === 'applying' || receipt?.status === 'rejected') {
        await LocalPubchiRecordService.updateDraftPost(recordId, { status: receipt.status, updated_at: Date.now() });
        return receipt.status;
      }
    } catch {}
    return record.status;
  }

  static async reconcileDraftPostApplication(
    recordId: string,
    owner: string,
  ): Promise<'proposed' | 'applying' | 'applied' | 'failed' | 'reverted' | 'rejected' | 'reconciliation-pending'> {
    const record = await LocalPubchiRecordService.getDraftPost(recordId);
    const binding = record ? draftPostBinding(record) : undefined;
    if (!record || !binding || binding.owner !== owner) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post cannot be reconciled', {
        service: ErrorService.Pubchi,
        operation: 'reconcileDraftPostApplication',
      });
    }
    if (this.approvalOperationsInFlight.has(recordId)) return record.status;
    try {
      const applicationId = await this.draftPostApplicationId(binding);
      const receipt = await this.readDraftPostReceipt(binding, applicationId);
      const postUri = record.post_uri;
      const published = Boolean(record.publication_confirmed && record.composite_post_id && postUri);
      // Without the ID that the post write returned, a matching post proves nothing.
      const traceable =
        receipt &&
        (published || (receipt.status !== 'applying' && receipt.status !== 'applied')) &&
        (receipt.post_uri === undefined || receipt.post_uri === postUri);
      if (traceable) {
        const reconciled = reconcileDraftPostState({
          receiptStatus: receipt.status,
          postState: postUri ? await this.readDraftPostPublicPost(postUri) : 'absent',
          published,
        });
        if (reconciled.receiptStatus) {
          await this.finalizeDraftPostApplication(recordId, applicationId, reconciled.receiptStatus);
          return reconciled.status;
        }
        if (reconciled.status !== 'reconciliation-pending') {
          await LocalPubchiRecordService.updateDraftPost(recordId, {
            status: reconciled.status,
            updated_at: Date.now(),
          });
          return reconciled.status;
        }
      }
    } catch {}
    await this.markDraftPostReconciliationPending(recordId);
    return 'reconciliation-pending';
  }

  private static async draftPostApplicationId(
    binding: NonNullable<ReturnType<typeof draftPostBinding>>,
  ): Promise<string> {
    const draft = binding.response.draft_post;
    const draftSha256 = await sha256Hex(canonicalJson(draft));
    return sha256Hex(
      canonicalJson({ owner: binding.owner, run_id: binding.response.run_id, draft_sha256: draftSha256 }),
    );
  }

  private static async readDraftPostReceipt(
    binding: NonNullable<ReturnType<typeof draftPostBinding>>,
    applicationId: string,
  ): Promise<PubchiDraftPostReceipt | undefined> {
    const url = draftReceiptUri(binding.owner, applicationId);
    const receipt = await readPrivateDocument(url, parsePubchiDraftPostReceipt, 'readDraftPostReceipt');
    if (
      receipt &&
      (receipt.application_id !== applicationId ||
        receipt.owner !== binding.owner ||
        receipt.bot !== binding.bot ||
        receipt.run_id !== binding.response.run_id ||
        receipt.draft_sha256 !== (await sha256Hex(canonicalJson(binding.response.draft_post))))
    ) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post receipt does not match this operation', {
        service: ErrorService.Pubchi,
        operation: 'readDraftPostReceipt',
      });
    }
    return receipt;
  }

  private static async readPublicPostHead(postUri: string) {
    if (!parsePubchiTarget({ kind: 'post', uri: postUri })) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Invalid post reference', {
        service: ErrorService.Pubchi,
        operation: 'readPublicPostHead',
      });
    }
    const directory = `${postUri}/`;
    const entries = await HomeserverService.listAll({ baseDirectory: directory });
    const head = pickHeadVersion(entries.filter((url) => url.startsWith(directory)));
    return head ? decodeObject(head, await HomeserverService.getBytes(head), 'post') : null;
  }

  private static async readDraftPostPublicPost(postUri: string): Promise<DraftPostPublicState> {
    try {
      return (await this.readPublicPostHead(postUri)) ? 'present' : 'absent';
    } catch {
      // A listed version can disappear between LIST and GET while older versions still exist.
      return 'indeterminate';
    }
  }

  private static async writeDraftPostReceipt(
    binding: NonNullable<ReturnType<typeof draftPostBinding>>,
    applicationId: string,
    status: DraftPostReceiptStatus,
    postUri?: string,
  ): Promise<void> {
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    return retryHomeserverWriteAfterReread(fence, async () => {
      const draft = binding.response.draft_post;
      if (!draft) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post receipt is incomplete', {
          service: ErrorService.Pubchi,
          operation: 'writeDraftPostReceipt',
        });
      }
      const existing = (await this.readDraftPostReceipt(binding, applicationId)) ?? {};
      const now = Math.floor(Date.now() / 1000);
      const receiptBase = {
        ...existing,
        schema: 'pubchi-draft-post',
        version: 1,
        application_id: applicationId,
        owner: binding.owner,
        bot: binding.bot,
        run_id: binding.response.run_id,
        draft_sha256: await sha256Hex(canonicalJson(draft)),
        kind: draft.kind,
        ...(draft.tags ? { tags: draft.tags } : {}),
        ...(draft.parent_uri ? { parent_uri: draft.parent_uri } : {}),
        rationale: draft.rationale,
        evidence: draft.evidence,
        status,
        suggested_at: binding.response.generated_at,
        ...(postUri ? { post_uri: postUri } : {}),
        ...(status === 'applied' ? { applied_at: now } : {}),
        ...(status === 'reverted' ? { reverted_at: now } : {}),
        ...(status === 'rejected' ? { rejected_at: now } : {}),
      };
      const content = truncateDraftPostReceiptContent(receiptBase, draft.content);
      if (!content) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Draft post receipt exceeds 64 KiB', {
          service: ErrorService.Pubchi,
          operation: 'writeDraftPostReceipt',
        });
      }
      await writeReceipt(draftReceiptUri(binding.owner, applicationId), { ...receiptBase, content }, fence);
    });
  }

  static async query(params: PubchiQueryApplicationParams): Promise<PubchiQuerySuccess> {
    if (!isPubchiPanelEnabled()) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'PUBCHI_DISABLED', {
        service: ErrorService.Pubchi,
        operation: 'query',
      });
    }

    const assertCurrent = () => {
      params.signal?.throwIfAborted();
      assertQueryCurrent(params.isCurrent);
    };
    assertCurrent();
    const binding = await LocalPubchiBindingService.readActive(params.owner);
    assertCurrent();
    if (!binding || binding.status !== 'active') {
      throw Err.auth(AuthErrorCode.FORBIDDEN, 'BOT_MISMATCH', {
        service: ErrorService.Pubchi,
        operation: 'query',
        context: { pubchiCode: 'BOT_MISMATCH' },
      });
    }
    const question = params.question.trim();
    if (!question) {
      throw Err.validation(ValidationErrorCode.MISSING_FIELD, 'REQUEST_MALFORMED', {
        service: ErrorService.Pubchi,
        operation: 'query',
        context: { pubchiCode: 'REQUEST_MALFORMED' },
      });
    }
    if (question.length > PUBCHI_QUESTION_MAX_LENGTH) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'REQUEST_MALFORMED', {
        service: ErrorService.Pubchi,
        operation: 'query',
        context: { pubchiCode: 'REQUEST_MALFORMED' },
      });
    }

    const purpose = params.purpose;
    if (!pubchiEndpointFor(purpose) || !['ask', 'who-tagged-me', 'build-feed'].includes(purpose)) {
      throw pubchiValidationError('PURPOSE_UNSUPPORTED', 'query');
    }
    const servedPurpose = purpose as 'ask' | 'who-tagged-me' | 'build-feed';

    // The thread planner reads the URI from the signed question. Tag suggestions use the exact phrase and target.
    const target = params.target;
    const summarizePost =
      servedPurpose === 'ask' &&
      question === 'Summarize this thread' &&
      target?.kind === 'post' &&
      parsePubchiTarget(target) !== null;
    const body: PubchiAskBody = {
      question: summarizePost ? `${question} ${target.uri}` : question,
      ...(servedPurpose === 'ask' && params.conversation ? { conversation: params.conversation } : {}),
      ...(params.proposalVersion ? { proposal_version: params.proposalVersion } : {}),
      ...(params.targetFeedId ? { target_feed_id: params.targetFeedId } : {}),
      ...(params.currentFeed ? { current_feed: params.currentFeed } : {}),
      ...(target ? { target } : {}),
    };
    const submittedAt = Date.now();
    if (body.conversation) {
      const parsedConversation = parseConversation(body.conversation);
      if (!parsedConversation.ok) throw pubchiValidationError(parsedConversation.code, 'query');
    }
    const issuedAt = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    // Only requests that write text read the context. Tag suggestions and "Who tagged me?" ignore it.
    const readsContext = servedPurpose !== 'who-tagged-me' && !isTagSuggestionQuestion(question);
    const context = readsContext
      ? buildRequestContext(params.context, servedPurpose === 'ask' ? params.config : null)
      : undefined;
    const unsigned: UnsignedRequestObjectV2 = {
      schema: 'pubchi-request-object-v2',
      version: 2,
      audience: getPubchiAudience(),
      asker: params.owner,
      bot: binding.bot,
      key_generation: binding.key_generation ?? 1,
      purpose: servedPurpose,
      body_sha256: await bodySha256(body),
      issued_at: issuedAt,
      expires_at: issuedAt + REQUEST_TTL_SECONDS,
      nonce: randomNonce(),
      ...(context ? { context } : {}),
    };
    assertCurrent();
    const device = await getCurrentDeviceKey(params.owner, issuedAt);
    assertCurrent();
    if (!device) throw pubchiValidationError('SIGNATURE_INVALID', 'query');
    const request = await signRequestObjectV2({ ...unsigned, signer: device.signer }, device.key);
    assertCurrent();
    assertRequestSignerIsStoredDevice(request.signer, device.signer);

    const response = await PubchiService.query({ request, body }, params.signal);
    assertCurrent();
    const interpreted = interpretQueryResponse(response);
    if (interpreted.kind === 'feed' || interpreted.kind === 'feed-v2') {
      const { owner, bot } = interpreted.result;
      if (owner !== params.owner || bot !== binding.bot) throw pubchiValidationError('SCHEMA_INVALID', 'query');
    }
    if (interpreted.kind !== 'answer') return interpreted;
    if (servedPurpose === 'ask' && interpreted.result.section === 'draft_post' && interpreted.result.draft_post) {
      return this.persistDraftPostQuery(
        params.owner,
        binding.bot,
        body.question,
        submittedAt,
        interpreted.result,
        assertCurrent,
        params.signal,
      );
    }
    // Only suggestions can be approved later. A summary of the same post stays in memory with the conversation.
    if (servedPurpose !== 'ask' || !body.target || interpreted.result.section !== 'tag_suggestions') return interpreted;
    const responseBinding = {
      owner: params.owner,
      bot: binding.bot,
      servedPurpose: 'ask' as const,
      question: body.question,
      target: body.target,
      submitted_at: submittedAt,
    };
    const responseSha256 = await sha256Hex(canonicalJson(interpreted.result));
    const recordId = await sha256Hex(
      canonicalJson({ ...responseBinding, response_sha256: responseSha256, run_id: interpreted.result.run_id }),
    );
    const statuses = Object.fromEntries(
      (interpreted.result.tag_suggestions ?? []).map((suggestion, index) => [
        index,
        suggestion.already_applied ? 'superseded' : 'proposed',
      ]),
    ) as Record<number, 'proposed' | 'superseded'>;
    try {
      await LocalPubchiRecordService.putTagApplication(
        {
          id: recordId,
          owner: responseBinding.owner,
          bot: responseBinding.bot,
          served_purpose: responseBinding.servedPurpose,
          question: responseBinding.question,
          target: responseBinding.target,
          submitted_at: responseBinding.submitted_at,
          response_run_id: interpreted.result.run_id,
          response: interpreted.result,
          response_sha256: responseSha256,
          statuses,
          updated_at: Date.now(),
        },
        assertCurrent,
        params.signal,
      );
    } catch (cause) {
      if (cause instanceof AppError || (params.signal?.aborted && cause === params.signal.reason)) throw cause;
      throw Err.database(DatabaseErrorCode.TRANSACTION_FAILED, 'Could not persist Pubchi tag suggestions', {
        service: ErrorService.Pubchi,
        operation: 'query',
        cause,
      });
    }
    await this.dropOldRecords(params.owner);
    return {
      ...interpreted,
      binding: {
        ...responseBinding,
        recordId,
      },
    };
  }

  private static async dropOldRecords(owner: string): Promise<void> {
    // Cleanup only. A failure must not cost the user the answer that was just stored, or the opening.
    await LocalPubchiRecordService.deleteSettledBefore(owner, PAGE_LOADED_AT - RECORD_RETENTION_MS).catch(
      () => undefined,
    );
  }

  private static async persistDraftPostQuery(
    owner: string,
    bot: string,
    question: string,
    submittedAt: number,
    result: PubchiAnswerV1,
    assertCurrent: () => void,
    signal?: AbortSignal,
  ): Promise<PubchiQuerySuccess> {
    const responseSha256 = await sha256Hex(canonicalJson(result));
    const responseBinding = {
      owner,
      bot,
      servedPurpose: 'ask' as const,
      question,
      submitted_at: submittedAt,
    };
    const recordId = await sha256Hex(
      canonicalJson({ ...responseBinding, response_sha256: responseSha256, run_id: result.run_id }),
    );
    try {
      await LocalPubchiRecordService.putDraftPost(
        {
          id: recordId,
          owner,
          bot,
          served_purpose: 'ask',
          question,
          submitted_at: submittedAt,
          response_run_id: result.run_id,
          response: result,
          response_sha256: responseSha256,
          status: 'proposed',
          updated_at: Date.now(),
        },
        assertCurrent,
        signal,
      );
    } catch (cause) {
      if (cause instanceof AppError || (signal?.aborted && cause === signal.reason)) throw cause;
      throw Err.database(DatabaseErrorCode.TRANSACTION_FAILED, 'Could not persist Pubchi draft post', {
        service: ErrorService.Pubchi,
        operation: 'query',
        cause,
      });
    }
    await this.dropOldRecords(owner);
    return {
      kind: 'answer',
      result,
      binding: {
        ...responseBinding,
        recordId,
      },
    };
  }
}

function isTagSuggestionQuestion(question: string): boolean {
  return question === PUBCHI_QUESTIONS.suggestPostTags || question === PUBCHI_QUESTIONS.suggestUserTags;
}

function assertQueryCurrent(isCurrent: () => boolean): void {
  if (isCurrent()) return;
  throw Err.auth(AuthErrorCode.SESSION_EXPIRED, 'Session ended before the Pubchi query completed.', {
    service: ErrorService.Pubchi,
    operation: 'query',
  });
}

async function putAndVerifyOwnerBinding(owner: string, candidate: OwnerBindingV1) {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  return retryHomeserverWriteAfterReread(fence, async () => {
    const url = ownerBindingUri(owner, candidate.bot);
    const current = await readOwnerBindingIfPresent(owner, candidate.bot);
    if (current && sameOwnerBinding(current, candidate)) return;
    if (current?.status === 'active') throw pubchiValidationError('SCHEMA_INVALID', 'putAndVerifyOwnerBinding');
    const root = validatePublicRootReferences(candidate);
    if (!root.ok) throw pubchiValidationError(root.code, 'putAndVerifyOwnerBinding');
    const size = validatePubchiDocumentSize(candidate);
    if (!size.ok) throw pubchiValidationError(size.code, 'putAndVerifyOwnerBinding');
    try {
      await HomeserverService.request({ method: HttpMethod.PUT, url, bodyJson: candidate, fence });
    } catch (error) {
      if (!(await tryReadOwnerBinding(url, candidate))) throw error;
    }
    await readAndVerifyOwnerBinding(owner, candidate);
  });
}

async function readAndVerifyOwnerBinding(owner: string, candidate: OwnerBindingV1): Promise<void> {
  const parsed = parseOwnerBindingV1(
    await HomeserverService.request({
      method: HttpMethod.GET,
      url: ownerBindingUri(owner, candidate.bot),
    }),
  );
  if (!parsed.ok || !sameOwnerBinding(parsed.value, candidate)) {
    throw pubchiValidationError(parsed.ok ? 'SCHEMA_INVALID' : parsed.code, 'createPubchi');
  }
}

async function tryReadOwnerBinding(url: string, candidate: OwnerBindingV1): Promise<boolean> {
  try {
    const parsed = parseOwnerBindingV1(await HomeserverService.request({ method: HttpMethod.GET, url }));
    return parsed.ok && sameOwnerBinding(parsed.value, candidate);
  } catch {
    return false;
  }
}

async function putAndVerifyBot(
  owner: string,
  candidate: PubchiBotV1,
  expectedCurrent: PubchiBotV1 | undefined,
  // The homeserver accepted the write, but reading it back failed. A new bot exists then, so its words must be shown.
  { acceptUnread = false }: { acceptUnread?: boolean } = {},
): Promise<void> {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  return retryHomeserverWriteAfterReread(fence, async () => {
    const url = botUri(owner);
    const current = await readBotIfPresent(owner);
    // A lost response can leave the requested write committed. Never overwrite it again.
    if (current && sameBot(current, candidate)) return;
    if (
      (expectedCurrent === undefined && current !== undefined) ||
      (expectedCurrent !== undefined && (!current || !sameBot(current, expectedCurrent)))
    )
      throw pubchiValidationError('SCHEMA_INVALID', 'putAndVerifyBot');
    const preservedCandidate = current ? { ...current, ...candidate } : candidate;
    const forbidden = scanForbiddenPublicState(preservedCandidate);
    if (!forbidden.ok) throw pubchiValidationError(forbidden.code, 'putAndVerifyBot');
    const root = validatePublicRootReferences(preservedCandidate);
    if (!root.ok) throw pubchiValidationError(root.code, 'putAndVerifyBot');
    const size = validatePubchiDocumentSize(preservedCandidate);
    if (!size.ok) throw pubchiValidationError(size.code, 'putAndVerifyBot');
    try {
      await HomeserverService.request({ method: HttpMethod.PUT, url, bodyJson: preservedCandidate, fence });
    } catch (error) {
      if (!(await tryReadBot(url, preservedCandidate))) throw error;
    }
    let readBack: unknown;
    try {
      readBack = await awaitBounded(HomeserverService.request({ method: HttpMethod.GET, url }), {
        operation: 'putAndVerifyBot',
        context: { url },
      });
    } catch (error) {
      if (!acceptUnread) throw error;
      Logger.warn('Pubchi was written, but could not be read back', { error });
      return;
    }
    const parsed = parsePubchiBotV1(readBack);
    if (!parsed.ok || !sameBot(parsed.value, preservedCandidate)) {
      throw pubchiValidationError(parsed.ok ? 'SCHEMA_INVALID' : parsed.code, 'createPubchi');
    }
  });
}

async function tryReadBot(url: string, candidate: PubchiBotV1): Promise<boolean> {
  try {
    const text = await awaitBounded(HomeserverService.requestRawText(url), {
      operation: 'tryReadBot',
      context: { url },
    });
    const parsed = parsePubchiDocumentText(text, parsePubchiBotV1);
    return parsed.ok && sameBot(parsed.value, candidate);
  } catch {
    return false;
  }
}

/**
 * Read a public Pubchi document. Every one of them is the base of a later write, so the browser cache is
 * bypassed, and a missing document is a normal state that must not be reported as an error. The wait is bounded,
 * because the config lock is held across it and every tab waits for that lock.
 */
async function readPublicDocument<T>(
  url: string,
  parse: (input: unknown) => ParseResult<T>,
  operation: string,
): Promise<T | undefined> {
  let text: string | null;
  try {
    text = await awaitBounded(HomeserverService.requestRawText(url, { notFoundAsNull: true, fresh: true }), {
      operation,
      context: { url },
    });
  } catch (error) {
    if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) return undefined;
    throw error;
  }
  if (text === null) return undefined;
  const parsed = parsePubchiDocumentText(text, parse);
  if (!parsed.ok) throw pubchiValidationError(parsed.code, operation);
  return parsed.value;
}

/** Read a private Pubchi document. A missing one is a normal state, such as a receipt before the first approval. */
async function readPrivateDocument<T>(
  url: string,
  parse: (input: unknown) => ParseResult<T>,
  operation: string,
): Promise<T | undefined> {
  const text = await HomeserverService.requestRawText(url, { notFoundAsNull: true });
  if (text === null) return undefined;
  const parsed = parsePubchiDocumentText(text, parse);
  if (!parsed.ok) throw pubchiValidationError(parsed.code, operation);
  return parsed.value;
}

async function writeReceipt(
  url: string,
  receipt: Record<string, unknown>,
  fence: ReturnType<typeof HomeserverService.createWriteFence>,
): Promise<void> {
  const size = validatePubchiDocumentSize(receipt);
  if (!size.ok) throw pubchiValidationError(size.code, 'writeReceipt');
  await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: receipt });
}

function isActiveBindingOf(pointer: PubchiBotV1, binding: OwnerBindingV1 | undefined): binding is OwnerBindingV1 {
  return binding?.bot === pointer.bot && binding.owner === pointer.owner && binding.status === 'active';
}

function toLoadedPubchi(pointer: PubchiBotV1, verified: boolean): LoadedPubchi {
  return {
    bot: pointer.bot,
    displayName: pointer.display_name,
    createdAt: pointer.created_at,
    backupConfirmedAt: pointer.backup_confirmed_at,
    verified,
  };
}

function deviceReady({ ready, setupError }: OpenedPubchi): boolean {
  if (setupError) throw setupError;
  return ready;
}

async function readBotIfPresent(owner: string): Promise<PubchiBotV1 | undefined> {
  const bot = await readPublicDocument(botUri(owner), parsePubchiBotV1, 'readBotIfPresent');
  if (bot && bot.owner !== owner) throw pubchiValidationError('SCHEMA_INVALID', 'readBotIfPresent');
  return bot;
}

async function readOwnerBindingIfPresent(owner: string, bot: string): Promise<OwnerBindingV1 | undefined> {
  const url = ownerBindingUri(owner, bot);
  const binding = await readPublicDocument(url, parseOwnerBindingV1, 'readOwnerBindingIfPresent');
  if (binding && (binding.owner !== owner || binding.bot !== bot)) {
    throw pubchiValidationError('SCHEMA_INVALID', 'readOwnerBindingIfPresent');
  }
  return binding;
}

/** Every bot that has a binding, active or not. */
async function listBoundBots(owner: string): Promise<Set<string>> {
  const files = await HomeserverService.listAll({ baseDirectory: ownerBindingsUri(owner) });
  return new Set(
    files.flatMap((file) => {
      const bot = file.match(/\/bots\/([^/]+)\.json$/)?.[1];
      return bot && isPubkyId(bot) ? [bot] : [];
    }),
  );
}

/**
 * Settles a failed write of `bot.json`. When it names the new bot after all, the user must get the recovery words.
 * When it does not, for example because another browser created a Pubchi first, the new binding is revoked again.
 * When it cannot be read, nothing is known and nothing changes.
 */
async function botWasWrittenAnyway(owner: string, bot: string, now: number): Promise<boolean> {
  try {
    if ((await readBotIfPresent(owner))?.bot === bot) return true;
    await tombstoneBindingIfActive(owner, bot, now);
  } catch (error) {
    Logger.warn('The binding of a Pubchi that was not created could not be revoked', { error });
  }
  return false;
}

/** Revokes bindings that `bot.json` does not name. Never rejects: the new Pubchi exists whether or not this works. */
async function revokeLeftoverBindings(owner: string, bots: ReadonlySet<string>, now: number): Promise<void> {
  for (const bot of bots) {
    try {
      // Read for each one, because another browser can replace the bot at any time.
      const current = await readBotIfPresent(owner);
      if (current && current.bot !== bot) await tombstoneBindingIfActive(owner, bot, now);
    } catch (error) {
      Logger.warn('A leftover Pubchi binding could not be revoked', { error });
    }
  }
}

async function findLegacyActiveBinding(owner: string): Promise<OwnerBindingV1 | undefined> {
  try {
    const files = await HomeserverService.listAll({ baseDirectory: ownerBindingsUri(owner) });
    for (const file of files) {
      const match = file.match(/\/bots\/([^/]+)\.json$/);
      const bot = match?.[1];
      if (!bot || !isPubkyId(bot)) continue;
      const binding = await readOwnerBindingIfPresent(owner, bot);
      if (binding?.status === 'active' && binding.owner === owner && binding.bot === bot) return binding;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function tombstoneBindingIfActive(owner: string, bot: string, now: number): Promise<void> {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  return retryHomeserverWriteAfterReread(fence, async () => {
    const remote = await readOwnerBindingIfPresent(owner, bot);
    if (!remote || remote.status !== 'active') return;
    const url = ownerBindingUri(owner, bot);
    const tombstone = {
      ...remote,
      status: 'revoked' as const,
      updated_at: now,
    };
    const root = validatePublicRootReferences(tombstone);
    if (!root.ok) throw pubchiValidationError(root.code, 'tombstoneBindingIfActive');
    await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: tombstone });
    const verified = parseOwnerBindingV1(await HomeserverService.request({ method: HttpMethod.GET, url }));
    if (!verified.ok || !sameOwnerBinding(verified.value, tombstone)) {
      throw pubchiValidationError(verified.ok ? 'SCHEMA_INVALID' : verified.code, 'createPubchi');
    }
    await LocalPubchiBindingService.upsert({
      ...tombstone,
      id: bindingRecordId(owner, bot),
    });
  });
}

async function replaceLocalActiveBinding(binding: OwnerBindingV1, assertCurrent: () => void): Promise<void> {
  assertCurrent();
  await LocalPubchiBindingService.replaceActive(
    {
      ...binding,
      id: bindingRecordId(binding.owner, binding.bot),
    },
    assertCurrent,
  );
}

/** Everything Pubchi stored for this account, public and private. */
async function listPubchiFiles(owner: string): Promise<string[]> {
  const lists = await Promise.all(
    [PUBCHI_HOMESERVER_DIRECTORY, PUBCHI_PRIVATE_DIRECTORY].map((directory) =>
      HomeserverService.listAll({ baseDirectory: `pubky://${owner}${directory}` }),
    ),
  );
  return lists.flat();
}

async function deleteAndVerifyMissing(url: string, operation: string): Promise<void> {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: false });
  return retryHomeserverWriteAfterReread(fence, async () => {
    try {
      await HomeserverService.request({ fence, method: HttpMethod.DELETE, url, notFoundOk: true });
      if ((await HomeserverService.request({ method: HttpMethod.GET, url, notFoundAsNull: true })) === null) return;
    } catch (error) {
      if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) return;
      throw error;
    }
    throw pubchiValidationError('SCHEMA_INVALID', operation);
  });
}

function sameOwnerBinding(left: OwnerBindingV1, right: OwnerBindingV1): boolean {
  return (
    left.schema === right.schema &&
    left.version === right.version &&
    left.owner === right.owner &&
    left.bot === right.bot &&
    left.status === right.status &&
    left.key_generation === right.key_generation &&
    left.created_at === right.created_at &&
    left.updated_at === right.updated_at
  );
}

function sameBot(left: PubchiBotV1, right: PubchiBotV1): boolean {
  return (
    left.schema === right.schema &&
    left.version === right.version &&
    left.owner === right.owner &&
    left.bot === right.bot &&
    left.display_name === right.display_name &&
    left.created_at === right.created_at &&
    left.backup_confirmed_at === right.backup_confirmed_at &&
    left.homeserver_account === right.homeserver_account &&
    left.key_generation === right.key_generation
  );
}

async function markBindingRevoked(
  local: NonNullable<Awaited<ReturnType<typeof LocalPubchiBindingService.readActive>>>,
) {
  const now = Math.floor(Date.now() / 1000);
  const revoked = {
    schema: 'pubchi-owner-binding' as const,
    version: 1 as const,
    owner: local.owner,
    bot: local.bot,
    status: 'revoked' as const,
    created_at: local.created_at,
    updated_at: now,
  };
  const parsed = parseOwnerBindingV1(revoked);
  if (!parsed.ok) throw pubchiValidationError(parsed.code, 'reconcileActiveBinding');
  await LocalPubchiBindingService.upsert({ ...parsed.value, id: bindingRecordId(local.owner, local.bot) });
}

function interpretQueryResponse(response: unknown): PubchiQuerySuccess {
  const schema = responseSchema(response);
  if (schema === 'pubchi-answer') {
    const answer = parsePubchiAnswerV1(response);
    if (answer.ok) return { kind: 'answer', result: answer.value };
    throw pubchiValidationError(answer.code, 'query');
  }
  if (schema === 'pubchi-query-result') {
    const query = parseQueryResultV1(response);
    if (query.ok) return { kind: 'query', result: query.value };
    throw pubchiValidationError(query.code, 'query');
  }
  if (schema === 'pubchi-feed-proposal') {
    const feed = parseFeedProposal(response);
    if (!feed.ok) {
      if (
        feed.code === 'FEED_UNSUPPORTED_LIKES' ||
        feed.code === 'FEED_UNSUPPORTED_REACH' ||
        feed.code === 'FEED_SPECS_INVALID'
      ) {
        return { kind: 'feed-unsupported', code: feed.code };
      }
      throw pubchiValidationError(feed.code, 'query');
    }
    if (feed.value.version === 2) return { kind: 'feed-v2', result: feed.value };
    return { kind: 'feed', result: feed.value };
  }

  const code = extractPubchiErrorCode(response) ?? 'SCHEMA_INVALID';
  throw pubchiValidationError(code, 'query');
}

function responseSchema(response: unknown): string | undefined {
  if (response === null || typeof response !== 'object' || Array.isArray(response)) return undefined;
  const schema = (response as { schema?: unknown }).schema;
  return typeof schema === 'string' ? schema : undefined;
}

// exported for tests
export function assertRequestSignerIsStoredDevice(signer: string | undefined, storedSigner: string): void {
  if (signer !== storedSigner) throw pubchiValidationError('DELEGATION_INVALID', 'query');
}

// exported for tests
export function assertDeviceSignerIsPubkyId(signer: string, operation: string): void {
  if (!isPubkyId(signer)) throw pubchiValidationError('DELEGATION_INVALID', operation);
}

async function loadTrustedDeviceKey(owner: string, now: number) {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  assertPubchiCapability(owner);
  const device = await loadOrGenerateDeviceKey(owner, now, fence.assertCurrent);
  fence.assertCurrent();
  try {
    assertDeviceSignerIsPubkyId(device.signer, 'loadTrustedDeviceKey');
    return device;
  } catch {
    fence.assertCurrent();
    await deleteDeviceKey(owner, device.signer);
    const minted = await loadOrGenerateDeviceKey(owner, now, fence.assertCurrent);
    fence.assertCurrent();
    assertDeviceSignerIsPubkyId(minted.signer, 'loadTrustedDeviceKey');
    return minted;
  }
}

function assertPubchiCapability(owner: string): void {
  if (!sessionCanWritePubchi(owner)) throw pubchiValidationError('PATH_FORBIDDEN', 'pubchi');
}

function pubchiConfigUri(owner: string): string {
  return `pubky://${owner}/pub/app.pubchi/v1/config.json`;
}

function pubchiSuggestionsDirectory(owner: string): string {
  return `pubky://${owner}${PUBCHI_PRIVATE_DIRECTORY}suggestions/`;
}

function pubchiSuggestionUri(owner: string, suggestionId: string): string {
  return `${pubchiSuggestionsDirectory(owner)}${suggestionId}.json`;
}

/** The receipts of one post or profile. Opening the panel there must not download the receipts of every other one. */
async function tagReceiptsDirectory(owner: string, targetUri: string): Promise<string> {
  return `pubky://${owner}${PUBCHI_PRIVATE_DIRECTORY}tag-applications/${await sha256Hex(targetUri)}/`;
}

async function tagReceiptUri(owner: string, targetUri: string, applicationId: string): Promise<string> {
  return `${await tagReceiptsDirectory(owner, targetUri)}${applicationId}.json`;
}

function draftReceiptUri(owner: string, applicationId: string): string {
  return `pubky://${owner}${PUBCHI_PRIVATE_DIRECTORY}draft-posts/${applicationId}.json`;
}

function pubchiContextUri(owner: string): string {
  return `pubky://${owner}/priv/app.pubchi/v1/context.json`;
}

function pubchiCursorUri(owner: string): string {
  return `pubky://${owner}/priv/app.pubchi/v1/cursor.json`;
}

function devicesUri(owner: string): string {
  return `pubky://${owner}/pub/app.pubchi/v1/devices/`;
}

function defaultPubchiConfig(owner: string, bot: string, now: number): PubchiConfigV1 {
  return {
    schema: 'pubchi-config',
    version: 1,
    bot,
    owner,
    updated_at: now,
    display_name: 'Pubchi',
    tier: 'read-only',
    language: 'en',
    summary: { length: 'short', include_sources: true, include_disagreement: true },
    interests: { topics: [], excluded_topics: [] },
    proactive: { ...DEFAULT_PROACTIVE, ...quietHoursConfig(DEFAULT_QUIET_HOURS).proactive },
    follower_history_opt_in: false,
    brain: {
      ...PHASE0_BRAIN,
      send_public_graph_context: true,
      send_public_web_context: DEFAULT_SEND_PUBLIC_WEB_CONTEXT,
    },
    ext: quietHoursConfig(DEFAULT_QUIET_HOURS).ext,
  };
}

const CONFIG_GROUPS = ['summary', 'proactive', 'brain', 'ext'] as const;

/** A group is merged field by field into what is stored now, so it keeps what this tab did not change or know. */
function withConfigChange(stored: PubchiConfigV1, change: PubchiConfigChange) {
  const groups = CONFIG_GROUPS.filter((group) => change[group]).map((group) => [
    group,
    { ...stored[group], ...change[group] },
  ]);
  return { ...stored, ...change, ...Object.fromEntries(groups) };
}

const SERVED_DELEGATION_PURPOSES = ['ask', 'who-tagged-me', 'build-feed'] as const;

/**
 * One write of an owner's config at a time, in every tab. Each one rewrites the whole file it read, so two that
 * overlap would undo each other. Not re-entrant: nothing that holds it may save or align the config again.
 */
const pubchiConfigLock = (owner: string) => `pubchi-config:${owner}`;

/** Keeps the owner's preferences, but not the permission level, which was granted to the previous bot. */
function configForBot(config: PubchiConfigV1, bot: string): PubchiConfigV1 {
  return config.bot === bot ? config : { ...config, bot, tier: 'read-only' };
}

/** A config written for another bot makes the service refuse every request (`BOT_MISMATCH`). */
async function alignConfigWithBot(
  owner: string,
  bot: string,
  isGivenUp: () => boolean = () => false,
): Promise<PubchiConfigV1 | null | undefined> {
  const fence = endFenceWhen(HomeserverService.createWriteFence({ guardFirstPass: true }), isGivenUp);
  try {
    // Almost always there is nothing to rewrite, and opening the panel must not wait behind a save that hangs.
    const current = await retryHomeserverWriteAfterReread(fence, () =>
      PubchiApplication.loadPubchiConfig(owner, false),
    );
    if (!current || current.bot === bot) return current;
    return await withSyncLock(pubchiConfigLock(owner), 'exclusive', () =>
      retryHomeserverWriteAfterReread(fence, async () => {
        const config = await PubchiApplication.loadPubchiConfig(owner, false);
        if (!config || config.bot === bot) return config;
        const next = { ...configForBot(config, bot), updated_at: Math.floor(Date.now() / 1000) };
        await HomeserverService.request({ fence, method: HttpMethod.PUT, url: pubchiConfigUri(owner), bodyJson: next });
        return next;
      }),
    );
  } catch (error) {
    // An unreadable config must not keep the browser from being set up. The next readiness check tries again.
    Logger.warn('Pubchi config could not be aligned with the current bot', { error });
    return undefined;
  }
}

/**
 * A new key has no history, so before one replaces a published key, the file of the old one is checked. When it is
 * gone, another device revoked this browser, however long ago. Throws when the file cannot be read.
 */
async function wasRevokedBeforeRenewal(
  owner: string,
  now: number,
  fence: ReturnType<typeof HomeserverService.createWriteFence>,
): Promise<boolean> {
  const previous = await getLastDeviceKey(owner);
  if (previous?.published_at === undefined || !isPubkyId(previous.signer)) return false;
  // `publishDeviceDelegation` checks a key that stays in use.
  if (previous.expires_at - now > DEVICE_DELEGATION_REFRESH_SECONDS) return false;
  const readOldPermission = () =>
    retryHomeserverWriteAfterReread(fence, () =>
      HomeserverService.requestRawText(delegationUri(owner, previous.signer), { notFoundAsNull: true, fresh: true }),
    );
  // A second try, because one failed read would leave a browser that returns after a week waiting for a click.
  const file = await readOldPermission().catch(readOldPermission);
  if (file !== null) return false;
  // Another tab may have replaced the key since, and removed its file.
  if ((await getLastDeviceKey(owner))?.signer !== previous.signer) return false;
  markBrowserRevoked(owner);
  await deleteDeviceKey(owner, previous.signer);
  return true;
}

/** A sign-out that was cut off can leave a revocation waiting for a browser that the user has signed in to again. */
async function forgetPendingRevocation(owner: string, signer: string): Promise<void> {
  if (!ownerPending(owner).some((item) => item.signer === signer)) return;
  // A revocation or sign-out that ran while an answer was awaited has deleted the key, and its entry has to stay.
  const keys = await getDeviceKeys(owner);
  if (isBrowserRevoked(owner) || !keys.some((key) => key.signer === signer)) return;
  const pending = ownerPending(owner);
  replacePendingDelegationDeletesForOwner(
    owner,
    pending.filter((item) => item.signer !== signer),
  );
}

// exported for tests
export async function refreshPublishedDelegation(owner: string): Promise<void> {
  if (!sessionCanWritePubchi(owner) || isBrowserRevoked(owner)) return;
  const binding = await LocalPubchiBindingService.readActive(owner);
  if (!binding) return;
  const now = Math.floor(Date.now() / 1000);
  const device = await getCurrentDeviceKey(owner, now);
  if (!device) return;
  try {
    await publishDeviceDelegation(owner, binding.bot, device, { now });
  } catch {
    return;
  }
}

async function publishDeviceDelegation(
  owner: string,
  bot: string,
  device: Awaited<ReturnType<typeof loadOrGenerateDeviceKey>>,
  {
    now = Math.floor(Date.now() / 1000),
    explicit = false,
    isGivenUp = () => false,
  }: { now?: number; explicit?: boolean; isGivenUp?: () => boolean } = {},
): Promise<'published' | 'unchanged' | 'revoked'> {
  const fence = endFenceWhen(HomeserverService.createWriteFence({ guardFirstPass: true }), isGivenUp);
  return retryHomeserverWriteAfterReread(fence, async () => {
    const url = delegationUri(owner, device.signer);
    const raw = await awaitBounded(HomeserverService.requestRawText(url, { notFoundAsNull: true, fresh: true }), {
      operation: 'publishDeviceDelegation',
      context: { url },
    });
    if (raw === null && device.published_at !== undefined && !explicit) {
      // Published before and gone now: another device revoked this browser. Publishing again would undo that.
      markBrowserRevoked(owner);
      await deleteDeviceKey(owner, device.signer);
      return 'revoked';
    }
    const current = raw === null ? undefined : parsePubchiDocumentText(raw, parseDeviceDelegationV1);
    if (
      current?.ok &&
      current.value.owner === owner &&
      current.value.signer === device.signer &&
      current.value.bot === bot &&
      current.value.purposes.length === SERVED_DELEGATION_PURPOSES.length &&
      SERVED_DELEGATION_PURPOSES.every((purpose) => current.value.purposes.includes(purpose)) &&
      current.value.expires_at - now > DEVICE_DELEGATION_REFRESH_SECONDS
    ) {
      // An earlier write arrived although its answer was lost, so nobody has been told about this browser yet.
      const isNew = device.published_at === undefined;
      if (isNew) await markDeviceKeyPublished(owner, device.signer, now);
      await forgetPendingRevocation(owner, device.signer);
      return isNew ? 'published' : 'unchanged';
    }
    const unsigned: UnsignedDeviceDelegationV1 = {
      schema: 'pubchi-device-delegation',
      version: 1,
      owner,
      signer: device.signer,
      bot,
      purposes: [...SERVED_DELEGATION_PURPOSES],
      created_at: Math.max(device.created_at, now),
      // The service allows seven days by its own clock. The margin keeps a device whose clock runs ahead valid.
      expires_at: now + DEVICE_DELEGATION_MAX_SECONDS - CLOCK_SKEW_SECONDS,
    };
    const signed = await signDeviceDelegationV1(unsigned, device.key);
    const root = validatePublicRootReferences(signed);
    if (!root.ok) throw pubchiValidationError(root.code, 'refreshPublishedDelegation');
    const size = validatePubchiDocumentSize(signed);
    if (!size.ok) throw pubchiValidationError(size.code, 'refreshPublishedDelegation');
    await HomeserverService.request({ fence, method: HttpMethod.PUT, url, bodyJson: signed });
    const readBack = parseDeviceDelegationV1(
      await awaitBounded(HomeserverService.request<unknown>({ method: HttpMethod.GET, url }), {
        operation: 'publishDeviceDelegation',
        context: { url },
      }),
    );
    if (!readBack.ok || JSON.stringify(readBack.value) !== JSON.stringify(signed)) {
      throw pubchiValidationError('SCHEMA_INVALID', 'refreshPublishedDelegation');
    }
    await updateDeviceKeyExpiry(owner, device.signer, signed.expires_at);
    await markDeviceKeyPublished(owner, device.signer, now);
    fence.assertCurrent();
    await forgetPendingRevocation(owner, device.signer);
    return 'published';
  });
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => deepEqual(value, right[index]));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const keys = Object.keys(leftRecord);
  return (
    keys.length === Object.keys(rightRecord).length &&
    keys.every((key) => key in rightRecord && deepEqual(leftRecord[key], rightRecord[key]))
  );
}

function sessionCanWritePubchi(owner: string): boolean {
  const session = HomeserverService.getCurrentSessionInfo();
  if (!session) return false;
  const sessionPubky = session.publicKey?.z32?.();
  if (!sessionPubky || sessionPubky !== owner) return false;
  return capabilitiesCoverPubchiWrite(session.capabilities);
}

function sessionCanWritePrivatePubchi(owner: string): boolean {
  const session = HomeserverService.getCurrentSessionInfo();
  return session?.publicKey?.z32?.() === owner && sessionCovers(session.capabilities, PUBCHI_PRIVATE_DIRECTORY);
}

function ownerPending(owner: string): PendingDelegationDelete[] {
  return readPendingDelegationDeletes(owner);
}

function dedupePending(items: PendingDelegationDelete[]): PendingDelegationDelete[] {
  return [...new Map(items.map((item) => [`${item.owner}:${item.signer}`, item])).values()];
}

function isAuthDenied(error: unknown): boolean {
  return (
    hasHttpStatus(error, HttpStatusCode.UNAUTHORIZED) ||
    hasHttpStatus(error, HttpStatusCode.FORBIDDEN) ||
    (error instanceof AppError && error.category === ErrorCategory.Auth)
  );
}

// exported for tests
export async function deleteDelegationRecord(item: PendingDelegationDelete): Promise<void> {
  if (!isPubkyId(item.owner) || !isPubkyId(item.signer)) {
    throw Err.validation(ValidationErrorCode.FORMAT_ERROR, 'INVALID_PUBKY', {
      service: ErrorService.Pubchi,
      operation: 'unpublishKnownDelegations',
    });
  }
  try {
    const fence = HomeserverService.createWriteFence();
    await retryHomeserverWriteAfterReread(fence, () =>
      HomeserverService.request({ method: HttpMethod.DELETE, url: delegationUri(item.owner, item.signer), fence }),
    );
  } catch (error) {
    if (hasHttpStatus(error, HttpStatusCode.NOT_FOUND)) return;
    throw error;
  }
}

async function getDeviceKeysBounded(owner: string) {
  return withinTime(
    isPubchiEnabled() ? getDeviceKeys(owner) : LocalPubchiRecordService.getDeviceSignersForCleanup(owner),
    PUBCHI_DELEGATION_DELETE_TIMEOUT_MS,
  );
}

async function liveDeviceSigners(
  owner: string,
): Promise<{ ok: true; signers: Set<string> } | { ok: false; defer: boolean }> {
  try {
    const keys = await getDeviceKeysBounded(owner);
    if (keys === TIMED_OUT) return { ok: false, defer: true };
    return { ok: true, signers: new Set(keys.map((key) => key.signer)) };
  } catch {
    return { ok: false, defer: false };
  }
}

// exported for tests
export async function listKnownDelegations(
  owner: string,
): Promise<{ kind: 'ok'; items: PendingDelegationDelete[] } | { kind: 'defer' }> {
  try {
    const keys = await getDeviceKeysBounded(owner);
    if (keys === TIMED_OUT) return { kind: 'defer' };
    return {
      kind: 'ok',
      items: keys.flatMap((key) => {
        const entry = parsePendingEntry({ owner, signer: key.signer });
        return entry ? [entry] : [];
      }),
    };
  } catch {
    return { kind: 'ok', items: ownerPending(owner) };
  }
}

/**
 * Same-pubky restore keeps this owner's key. A missing key is left missing so
 * enroll can mint a fresh signer. Foreign local rows are wiped. Remote
 * delegations for a previous identity stay published until that identity signs
 * in again — we have no write capability on their `/pub/app.pubchi/v1/` path.
 */
async function wipeLocalStateFromOtherIdentities(owner: string): Promise<void> {
  const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
  const isCurrent = () => {
    try {
      fence.assertCurrent();
      return true;
    } catch {
      return false;
    }
  };
  try {
    const foreign = await listDeviceKeysNotOwnedBy(owner);
    if (!isCurrent()) return;
    rememberPendingDelegationDeletesPreservingOwner(
      owner,
      foreign.flatMap((row) => {
        const entry = parsePendingEntry({ owner: row.owner, signer: row.signer });
        return entry ? [entry] : [];
      }),
    );
    for (const foreignOwner of new Set(foreign.map((row) => row.owner))) {
      await LocalPubchiRecordService.clearOwnerData(foreignOwner, isCurrent);
    }
  } catch (error) {
    Logger.warn('Pubchi foreign-identity wipe failed', { error });
  }
}
