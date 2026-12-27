import type { Session as LocksSdkSession } from '@synonymdev/locks-sdk';
import { LOCK_ATTACHMENT_UPLOAD_CONCURRENCY, PAYKIT_PAYMENT_IN_HOURS } from '@/config/locks';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { isAppError, isAuthError, isNotFound, isValidationError, toAppError } from '@/libs/error/error.utils';
import {
  getImageUploadSizeLimitKind,
  IMAGE_UPLOAD_SIZE_LIMIT_KIND_CONTEXT_KEY,
} from '@/libs/image/imageUploadSizeLimit';
import { isSvgType } from '@/libs/image/rasterizeSvg';
import { stripImageMetadata } from '@/libs/image/stripImageMetadata';
import { Logger } from '@/libs/logger/logger';
import { getArticlePreviewSlots } from '@/libs/post/articleInlineMedia';
import { stripPubkyPrefix } from '@/libs/utils/utils';
import type { LockModelSchema } from '@/models/locks/locks.schema';
import { CompositeIdDomain } from '@/models/models.types';
import { buildCompositeIdFromPubkyUri } from '@/models/models.utils';
import { GuardedPostBuilder } from '@/pipes/locks/guardedPost.builder';
import { GuardedContentParser, LockContentParser, LockProofBundler } from '@/pipes/locks/locks.parser';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { retryHomeserverWriteAfterReread, type THomeserverWriteFence } from '@/services/homeserver/write-retry';
import { LocalLocksService } from '@/services/local/locks/locks';
import { LocksService } from '@/services/locks/locks';
import type {
  GuardedPost,
  LockFile,
  ReplicatedPost,
  TCreateContentLockResult,
  TExchangeSessionCodeParams,
  TFetchLockFileParams,
  TGenerateConnectUrlParams,
  TGeneratePaykitReconnectUrlParams,
  TGeneratePaykitSetupUrlParams,
  TGuardedResource,
  TLockPriceAsset,
  TLocksPollReport,
  TLocksSessionResult,
  TLookupPaykitCreatorHeldParams,
  TPaykitConnectionState,
  TPaykitSetupStatus,
  TRegisterGuardedResourceResult,
  TUnlockedAttachment,
  TUnlockedContent,
  TUnlockedListItem,
  TVerificationTask,
} from '@/services/locks/locks.types';
import { isRegionBlockedLookup, VerifierType } from '@/services/locks/locks.types';
import type {
  TCreateLockContentParams,
  TDeleteLockContentParams,
  TFetchOwnContentParams,
  TFetchPaidContentOptions,
  TFetchReplicatedAttachmentsParams,
  TFetchReplicatedContentParams,
  TFetchUnlockedContentParams,
  TFetchUnlockedListParams,
  TLockContentFile,
  TPaymentBundleParams,
  TPaymentLockParams,
  TReplicateUnlockedContentParams,
  TResolvedPurchase,
  TSocialCopyScope,
  TStartPaymentParams,
  TStartPaymentResult,
  TViewerScope,
} from './locks.types';

// v1 payment locks must hold exactly one criterion, referenced once by the lock logic.
const CRITERION_ID = 'criterion-1';
const CREDENTIAL_TTL_SECONDS = 900;

// Lower wins. A null task beats an ended one because resubmitting it is a safe replay, unless it is held behind
// one that may have been paid; `failed` beats `expired` because a reported `failed` makes Try again check the wallet.
// TODO:[Locks] The Lock Server plans to delete ended tasks a few hours after they end (pubky/locks
// docs/DOMAIN_MODEL.md; not built yet). After that, an ended id also looks up as a null task, so it
// ranks here as never received and the open path resubmits it without Try again. When the cleanup
// ships:
// 1. A null task can be a deleted `completed` one. The entitlement stays on the creator's homeserver
//    after the cleanup, so request the credential before resubmitting; if it is issued, the reader
//    has paid.
// 2. A deleted `failed`/`expired` id gets no credential, so the app cannot tell it from an id the
//    server never received. The Lock Server must define what a lookup or a resubmit returns for a
//    deleted task; until then, resubmitting can start a new payment without Try again.
const purchaseRank = (task: TVerificationTask | null, isUnreceivedHeld: boolean): number => {
  if (task === null) return isUnreceivedHeld ? 5 : 2;
  if (task.status === 'completed') return 0;
  if (task.status === 'failed') return 3;
  if (task.status === 'expired') return 4;
  return 1;
};

const mayHaveBeenPaid = (task: TVerificationTask | null): boolean =>
  (task?.status === 'failed' || task?.status === 'expired') && !task.knownUnpaid;

// An unparsable time sorts oldest, so it can never take over from a task with a real one.
const endedAt = ({ completedAt }: TVerificationTask): number => Date.parse(completedAt ?? '') || 0;

/**
 * Application layer for the Lock Server: auth (mirrors `AuthApplication`), publishing locked content
 * (creator), and reading a lock's public `lock.json` (reader).
 *
 * The auth methods delegate straight to the service — their real orchestration (session persistence,
 * store writes) lives in `LocksController`, since only controllers manage stores (ADR 0004).
 */
export class LocksApplication {
  private constructor() {} // Prevent instantiation

  /**
   * Paid-content downloads in flight, keyed by creator and bundle id (#3047). Purchase recovery and
   * the pay dialog can both ask for the same completed purchase at once; sharing one promise keeps
   * it to one access credential and one download of the post and each attachment.
   */
  private static readonly inFlightPaidContent = new Map<string, Promise<TUnlockedContent>>();

  /**
   * One `copySocialReaderFiles` run per reader and session for the page's life: every lock on screen asks for it,
   * and a run that failed would otherwise list both social roots again for each of them.
   */
  private static readonly socialCopyRuns = new Map<
    string,
    { run: Promise<boolean>; isCurrent: TViewerScope['isCurrent'] }
  >();

  /** Resolves once every copy run of this page has ended; the runs never reject. */
  static async settleSocialCopyRuns(): Promise<void> {
    await Promise.all([...this.socialCopyRuns.values()].map(({ run }) => run));
  }

  static resetSocialCopyStateForTests(): void {
    this.socialCopyRuns.clear();
  }

  static generateConnectUrl(params: TGenerateConnectUrlParams): Promise<string> {
    return LocksService.generateConnectUrl(params);
  }

  static generatePaykitSetupUrl(params: TGeneratePaykitSetupUrlParams): string {
    return LocksService.generatePaykitSetupUrl(params);
  }

  static generatePaykitReconnectUrl(params: TGeneratePaykitReconnectUrlParams): string {
    return LocksService.generatePaykitReconnectUrl(params);
  }

  /** Whether the Paykit Server already holds this creator (so `/setup` is refused for it). */
  static fetchPaykitCreatorHeld(params: TLookupPaykitCreatorHeldParams): Promise<boolean> {
    return LocksService.lookupPaykitCreatorHeld(params);
  }

  /** Whether the Paykit payout account of the current Locks session's creator is set up. */
  static fetchPaykitSetupStatus(asset: TLockPriceAsset): Promise<TPaykitSetupStatus> {
    return LocksService.lookupPaykitSetupStatus(asset);
  }

  /** Whether the Lock Server at `origin` is ready to serve — gates the auth flow before the iframe. */
  static isServerReady(origin: string): Promise<boolean> {
    return LocksService.isServerReady(origin);
  }

  /**
   * Ties go to the lowest id so two devices settle on the same one. Ended ids are kept: one may be the
   * only handle to a late-paid invoice. A file that is not a readable bundle id throws, and so does a
   * failed lookup unless another id is `completed`: minting beside a lost or unknown id could charge twice.
   * An id the server never received waits behind an ended one that may have been paid, until the reader
   * says that they have not paid (`saysNotPaid`).
   */
  static async fetchResolvedPurchase({
    lockFile,
    lockUrl,
    readerPubky,
    saysNotPaid = false,
  }: TPaymentLockParams & { saysNotPaid?: boolean }): Promise<TResolvedPurchase | null> {
    const lockId = this.requireLockId(lockUrl, 'fetchResolvedPurchase');
    // Both roots, even after the copy, until #3207: a build before #3206 still open elsewhere writes its
    // ids under the social root, and minting beside the one that was paid could charge twice.
    const [files, socialFiles, legacy] = await Promise.all([
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.purchaseLockRootUrl(readerPubky, lockId) }),
      HomeserverService.listAll({
        baseDirectory: GuardedContentParser.socialPurchaseLockRootUrl(readerPubky, lockId),
      }),
      HomeserverService.getBytesIfExists(GuardedContentParser.legacyPurchaseUrl(readerPubky, lockId)),
    ]);
    const bundleIds = GuardedContentParser.purchaseBundleIds([...files, ...socialFiles]);
    const legacyId = legacy ? GuardedContentParser.parsePurchaseFile(legacy.bytes) : null;
    if (!bundleIds || (legacy && !legacyId)) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'purchase bundle id file is unreadable', {
        service: ErrorService.Locks,
        operation: 'fetchResolvedPurchase',
        context: { lockId },
      });
    }
    if (legacyId && !bundleIds.includes(legacyId)) {
      bundleIds.push(legacyId);
      bundleIds.sort();
    }
    if (bundleIds.length === 0) return null;

    const outcomes = await Promise.allSettled(
      bundleIds.map((bundleId) => LocksService.lookupVerificationTask(lockFile.creator, bundleId)),
    );
    const tasks = outcomes.map((outcome) =>
      outcome.status === 'fulfilled' && !isRegionBlockedLookup(outcome.value) ? outcome.value : null,
    );
    // Any of them may be the paid one, not only the last.
    const maybePaid = tasks.some(mayHaveBeenPaid);
    const ranks = tasks.map((candidate) => purchaseRank(candidate, maybePaid && !saysNotPaid));
    const best = ranks.indexOf(Math.min(...ranks));
    const task = tasks[best];
    // A refused lookup says nothing about that id, and the refusal covers every id alike. A completed
    // one still wins, as it does over a failed lookup: nothing outranks it.
    if (
      task?.status !== 'completed' &&
      outcomes.some((o) => o.status === 'fulfilled' && isRegionBlockedLookup(o.value))
    ) {
      return { kind: 'region-blocked' };
    }
    const failed = outcomes.find((outcome) => outcome.status === 'rejected');
    if (failed?.status === 'rejected' && task?.status !== 'completed') throw failed.reason;
    if (task?.status === 'failed' || task?.status === 'expired') {
      // The rank picks the id, not the cause: a wallet fixed since an older attempt must not bring its screen back.
      const lastEnded = tasks.reduce<TVerificationTask>(
        (latest, candidate) => (candidate && endedAt(candidate) > endedAt(latest) ? candidate : latest),
        task,
      );
      return {
        kind: 'terminal',
        bundleId: bundleIds[best],
        status: task.status,
        readerNotPayable: lastEnded.readerNotPayable,
        knownUnpaid: !maybePaid,
      };
    }
    return { kind: 'reusable', bundleId: bundleIds[best], task };
  }

  /** Whether the reader's wallet has published a Paykit receiver. */
  static hasPaykitReceiver(readerPubky: string): Promise<boolean> {
    return LocksService.hasPaykitReceiver(readerPubky);
  }

  /**
   * Starts (or restarts) a payment: reuses a bundle id saved on the reader's homeserver that can
   * still pay (`fetchResolvedPurchase`), or mints and saves a fresh one when there is none. Then submits
   * the proof to the Lock Server, which creates the verification task (or returns the existing one
   * on a replay of the same id) and afterwards has Paykit deliver the payment request to the
   * reader's wallet. When every saved id ended and `isRetry` is false, or one of them may have been paid
   * and `saysNotPaid` is false, nothing is minted or submitted: the ended status is returned for the modal
   * to show. A Lock Server that refuses the submission for the reader's region (HTTP 451) yields
   * `regionBlocked`, not an error.
   */
  static async startPayment({
    lockFile,
    lockUrl,
    readerPubky,
    isRetry,
    saysNotPaid,
  }: TStartPaymentParams): Promise<TStartPaymentResult> {
    const lockId = this.requireLockId(lockUrl, 'startPayment');
    // A purchase-file PUT the homeserver refuses with a retried status starts over from the read:
    // the reader's purchases may have changed meanwhile, so a saved id may now be reusable.
    const resolveOrMint = async (fence: THomeserverWriteFence): Promise<TStartPaymentResult | string> => {
      const resolved = await this.fetchResolvedPurchase({ lockFile, lockUrl, readerPubky, saysNotPaid });
      if (resolved?.kind === 'region-blocked') return { regionBlocked: true };
      if (resolved?.kind === 'terminal' && !(resolved.knownUnpaid ? isRetry : saysNotPaid)) {
        const { bundleId, status, readerNotPayable, knownUnpaid } = resolved;
        return { bundleId, status, readerNotPayable, knownUnpaid };
      }
      if (resolved?.kind === 'reusable') return resolved.bundleId;
      const bundleId = await LocksService.generateBundleId();
      const blob = new TextEncoder().encode(GuardedContentParser.buildPurchaseFile(bundleId));
      // Saved BEFORE the proof is submitted: a submission that succeeds while the file is missing
      // leaves a purchase nobody can reach. TODO:[Locks] #3207 — drop the social-root PUT. Until then
      // it goes first: a build before #3206 reads only that root and would mint a second id, and if
      // the second PUT fails the id still sits where every build reads it.
      for (const url of [
        GuardedContentParser.socialPurchaseUrl(readerPubky, lockId, bundleId),
        GuardedContentParser.purchaseUrl(readerPubky, lockId, bundleId),
      ]) {
        await HomeserverService.putBlob({ url, blob, fence });
      }
      return bundleId;
    };
    const run = async (): Promise<TStartPaymentResult> => {
      const fence = HomeserverService.createWriteFence();
      const resolved = await retryHomeserverWriteAfterReread(fence, () => resolveOrMint(fence));
      if (typeof resolved !== 'string') return resolved;
      const bundleId = resolved;
      // A later pass may have returned a reused id after its asynchronous read, without a fenced
      // write: the session that started this must still be current before anything is submitted.
      fence.assertCurrent();
      const bundle = LockProofBundler.buildPayment(lockFile, lockUrl, bundleId, readerPubky);
      const outcome = await LocksService.submitProof(bundle);
      if (outcome.regionBlocked) return { bundleId, regionBlocked: true };
      const { status, readerNotPayable, knownUnpaid } = outcome;
      return { bundleId, status, readerNotPayable, knownUnpaid };
    };
    // Every browser Next.js supports has Web Locks; only an insecure context (plain-http dev) lacks it.
    // TODO:[Locks] The Web Lock covers one browser, so two devices that open at once can each mint an
    // id and the reader gets two payment requests. pubky SDK 0.16 has `storage.lock`, a homeserver
    // write lock (423 while another client holds it). Once the production homeserver fully supports
    // it, hold that lock around `run` to make the second device reuse the first device's id.
    const lockManager = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!lockManager) return run();

    try {
      return await lockManager.request(`locks-pay:${readerPubky}:${lockId}`, run);
    } catch (error) {
      // `request` itself can reject with a DOMException that no Err factory has reported.
      throw toAppError(error, ErrorService.Locks, 'LocksApplication.startPayment');
    }
  }

  /**
   * One read of the Paykit link for a submitted payment. Read-only: it creates no invoice and never
   * advances the handshake, and it needs the task the proof submission created.
   */
  static fetchPaykitConnectionState(
    { lockFile, bundleId }: TPaymentBundleParams,
    report?: TLocksPollReport,
  ): Promise<TPaykitConnectionState> {
    return LocksService.lookupPaykitConnectionState(lockFile.creator, bundleId, report);
  }

  /**
   * One read of where the Lock Server's payment verification stands for a saved bundle id, or null
   * when the server has no task for it (the submission never reached it).
   */
  static async fetchPaymentStatus(
    { lockFile, bundleId }: TPaymentBundleParams,
    report?: TLocksPollReport,
  ): Promise<TVerificationTask | null> {
    const lookup = await LocksService.lookupVerificationTask(lockFile.creator, bundleId, report);
    // Mid-wait a refused lookup is like a failed one: no news, so the wait goes on.
    return isRegionBlockedLookup(lookup) ? null : lookup;
  }

  /**
   * Lock ids the reader has started a payment for, from both purchases roots. The bundle id file is
   * written before the proof is submitted, so pending and failed purchases are included. One listing
   * per root answers it for every lock post on screen, so the feed never asks per post.
   */
  static async fetchPurchasedLockIds({ readerPubky }: TFetchUnlockedListParams): Promise<string[]> {
    // The social root even after the copy, until #3207, as in `fetchResolvedPurchase`: a build before
    // #3206 and a failed second PUT in `startPayment` can leave an id only there.
    const [files, socialFiles] = await Promise.all([
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.purchasesRootUrl(readerPubky) }),
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.socialPurchasesRootUrl(readerPubky) }),
    ]);
    return GuardedContentParser.purchasedLockIds([...files, ...socialFiles]);
  }

  /**
   * Gets an access credential for a paid bundle id from the Lock Server, then downloads the post
   * and attachments with it. Replication stays with the caller, which owns the one path that
   * writes it.
   *
   * The credential is short-lived and never stored, so an expired one is not a state to detect:
   * this mints a new one on every call, and a mid-read expiry is answered by calling again.
   *
   * `fresh` is a deliberate retry (Check again on a parked download): it skips the request in flight,
   * which may be the one that hung (Lock Server calls have no time limit yet, #3026), and takes its
   * place, so later callers join the new one.
   */
  static fetchPaidContent(
    { lockFile, bundleId }: TPaymentBundleParams,
    { fresh = false }: TFetchPaidContentOptions = {},
  ): Promise<TUnlockedContent> {
    // Single-flight per purchase (#3047): a second caller while the first is running gets the same
    // promise. The entry goes when it settles, so a retry after a failure starts a fresh request.
    // A replaced request that settles later leaves the newer entry alone (the identity check below).
    const key = `${lockFile.creator}:${bundleId}`;
    const inFlight = this.inFlightPaidContent.get(key);
    if (inFlight && !fresh) return inFlight;

    const request = this.downloadPaidContent({ lockFile, bundleId }).finally(() => {
      if (this.inFlightPaidContent.get(key) === request) this.inFlightPaidContent.delete(key);
    });
    this.inFlightPaidContent.set(key, request);
    return request;
  }

  private static async downloadPaidContent({ lockFile, bundleId }: TPaymentBundleParams): Promise<TUnlockedContent> {
    const { credential } = await LocksService.issueAccessCredential(lockFile.creator, bundleId);
    return this.fetchUnlockedContent({ lockFile, credential });
  }

  /** `pubky://…/<lock_id>.json` → `<lock_id>`, or a typed error for a malformed lock URL. */
  private static requireLockId(lockUrl: string, operation: string): string {
    const lockId = LockContentParser.lockIdFromUrl(lockUrl);
    if (!lockId) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'lock URL has no lock id', {
        service: ErrorService.Locks,
        operation,
        context: { lockUrl },
      });
    }
    return lockId;
  }

  /** Reads the guarded post + its attachments with the access credential. Throws when the post is unparseable. */
  static async fetchUnlockedContent({ lockFile, credential }: TFetchUnlockedContentParams): Promise<TUnlockedContent> {
    const primaryPath = lockFile.primary_resource?.path;
    const readPath = primaryPath ? GuardedContentParser.toReadPath(primaryPath) : null;
    if (!readPath) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'lock file has no readable primary resource', {
        service: ErrorService.Locks,
        operation: 'fetchUnlockedContent',
        context: { primaryPath },
      });
    }

    const primaryBytes = await LocksService.proxyReadGuardedResource(credential, readPath);
    const post = GuardedContentParser.parsePost(primaryBytes);
    if (!post) {
      // Unlock succeeded but the primary resource isn't a parseable post — a permanent data error, so
      // report it (like a dropped attachment) instead of a silent null the caller can't distinguish.
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'unlocked guarded post is not parseable', {
        service: ErrorService.Locks,
        operation: 'fetchUnlockedContent',
        context: { readPath },
      });
    }

    // Reader path: proxy-read each attachment through the Lock Server with the access credential.
    const readBytes = (path: string) => this.proxyReadAttachment(credential, path);
    const attachments = await this.readAttachments(lockFile, post.attachments ?? [], 'fetchUnlockedContent', readBytes);
    return { post, attachments };
  }

  /** Proxy-reads one attachment: strips the guarded prefix to the relative path the Lock Server expects. */
  private static proxyReadAttachment(credential: string, path: string): Promise<Uint8Array> {
    const readPath = GuardedContentParser.toReadPath(path);
    if (!readPath) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'attachment path is outside the guarded namespace', {
        service: ErrorService.Locks,
        operation: 'fetchUnlockedContent',
        context: { path },
      });
    }
    return LocksService.proxyReadGuardedResource(credential, readPath);
  }

  /**
   * Pairs each attachment's bytes with its content type (from the lock file), reading the bytes via the
   * caller's `readBytes` (reader = proxy-read with a credential; creator = direct read of their own HS).
   * A validation error (permanent data fault) drops only that attachment; any other failure rejects
   * the whole read so no caller persists a partial result — see the catch below.
   *
   * TODO:[Locks] #2374 — a permanently dropped attachment still lets the marker land, so the lock
   * reads as fully unlocked and the attachment is unrecoverable.
   */
  private static async readAttachments(
    lockFile: LockFile,
    uris: string[],
    operation: string,
    readBytes: (path: string, uri: string) => Promise<Uint8Array>,
    previewSlots: number[] | null = null,
  ): Promise<TUnlockedAttachment[]> {
    const reads = await Promise.all(
      uris.map(async (uri, slot) => {
        if (previewSlots && !previewSlots.includes(slot)) return null;
        try {
          const path = GuardedContentParser.attachmentUriToPath(uri);
          const contentType = lockFile.secondary_resources?.[path]?.content_type;
          // No descriptor = a permanent data-integrity error (the bytes live on a HS with no content
          // type, so they can never render). Report to Sentry, then drop this one attachment.
          if (!contentType) {
            throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'guarded attachment has no content descriptor', {
              service: ErrorService.Locks,
              operation,
              context: { path },
            });
          }
          return { id: path.slice(path.lastIndexOf('/') + 1), contentType, bytes: await readBytes(path, uri), slot };
        } catch (error) {
          // Validation = permanent data error (bad uri / no descriptor / outside namespace), already
          // reported — retrying can't fix it, so drop this attachment and let the rest render.
          if (isAppError(error) && isValidationError(error)) return null;
          // Anything else is a transient `readBytes` failure (the proxy-read / homeserver GET —
          // network, 5xx): rethrow so the fetch fails before `replicateUnlockedContent` writes the
          // `post.json` marker, keeping the unlock retryable.
          throw error;
        }
      }),
    );
    return reads.filter((attachment): attachment is TUnlockedAttachment => attachment !== null);
  }

  /**
   * Copies unlocked content into the reader's own `/priv/app.pubky/v1/locks/unlocked/<lockId>/`, so
   * re-reading it later needs no credential and survives the creator revoking access.
   *
   * Attachments upload first: `post.json` is the completion marker (§7 reads it to decide whether a
   * lock is already unlocked), so it must land only once everything it references is stored. A partial
   * run therefore leaves no marker and is simply retried on the next unlock.
   */
  static async replicateUnlockedContent({
    lockUrl,
    readerPubky,
    content,
    announcementUri,
    isCurrent,
  }: TReplicateUnlockedContentParams & TViewerScope): Promise<void> {
    const lockId = this.requireLockId(lockUrl, 'replicateUnlockedContent');

    for (const attachment of content.attachments) {
      await HomeserverService.putBlob({
        url: GuardedContentParser.unlockedUrl(readerPubky, lockId, attachment.id),
        blob: attachment.bytes,
      });
    }

    const post = GuardedContentParser.buildReplicatedPost(
      content.post,
      readerPubky,
      lockId,
      content.attachments,
      announcementUri,
    );
    await HomeserverService.putBlob({
      url: GuardedContentParser.unlockedPostUrl(readerPubky, lockId),
      blob: new TextEncoder().encode(JSON.stringify(post)),
    });

    // Cache failure must not turn a completed unlock into a failure.
    if (isCurrent?.() === false) return;
    await LocalLocksService.upsertPost({
      lockId,
      creator: LockContentParser.creatorFromUrl(lockUrl) ?? undefined,
      post,
      unlockedAt: Date.now(),
    }).catch(() => undefined);
  }

  /**
   * Lists the reader's unlocked content, newest unlock first: the unlocked root, and the social one
   * until the copy is done, because until then some replicas exist only there (the new root wins).
   * Only locks whose `post.json` marker exists count — a partial replica has none. A corrupt or
   * concurrently-deleted marker drops that one item so the rest still renders; any other failure
   * rejects the whole list so the caller can retry.
   */
  static async fetchUnlockedList({
    readerPubky,
    isCurrent,
    socialFilesCopied,
  }: TFetchUnlockedListParams & TViewerScope & TSocialCopyScope): Promise<TUnlockedListItem[]> {
    const [files, socialFiles] = await Promise.all([
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.unlockedRootUrl(readerPubky) }),
      socialFilesCopied
        ? []
        : HomeserverService.listAll({ baseDirectory: GuardedContentParser.socialUnlockedRootUrl(readerPubky) }),
    ]);
    const markerUrls = new Map<string, string>();
    for (const lockId of GuardedContentParser.completedLockIds(socialFiles)) {
      markerUrls.set(lockId, GuardedContentParser.socialUnlockedPostUrl(readerPubky, lockId));
    }
    for (const lockId of GuardedContentParser.completedLockIds(files)) {
      markerUrls.set(lockId, GuardedContentParser.unlockedPostUrl(readerPubky, lockId));
    }

    const items = await Promise.all(
      [...markerUrls].map(async ([lockId, markerUrl]) => {
        try {
          const replicatedPost = await this.readReplicatedMarker(markerUrl, lockId, 'fetchUnlockedList');
          if (!replicatedPost) return null;
          return this.toUnlockedListItem(lockId, replicatedPost.post, replicatedPost.unlockedAt);
        } catch (error) {
          // Validation = corrupt marker, already reported — drop this item only.
          // So user will see validated locks but not invalid ones.
          if (isAppError(error) && isValidationError(error)) return null;
          throw error;
        }
      }),
    );

    const result = items
      .filter((item): item is TUnlockedListItem => item !== null)
      .sort((a, b) => b.unlockedAt - a.unlockedAt);
    if (isCurrent?.() === false) return result;
    await Promise.all(
      result.map(({ lockId, post, unlockedAt }) =>
        LocalLocksService.upsertPost({
          lockId,
          post,
          unlockedAt,
        }),
      ),
    ).catch(() => undefined);
    return result;
  }

  /**
   * A marker from before the announcement was recorded, or an unparseable URI, still lists — it just
   * renders without its announcement post. Spread rather than an `undefined` value: the key stays
   * absent, which is what the optional field and the list's narrowing filter both expect.
   */
  private static toUnlockedListItem(lockId: string, post: ReplicatedPost, unlockedAt: number): TUnlockedListItem {
    const announcementPostId = post.announcement
      ? buildCompositeIdFromPubkyUri({ uri: post.announcement, domain: CompositeIdDomain.POSTS })
      : null;
    return { lockId, post, unlockedAt, ...(announcementPostId ? { announcementPostId } : {}) };
  }

  /**
   * Reads + parses a lock's `post.json` unlock marker. Null when absent — never unlocked, partial
   * replica, or deleted meanwhile; `getBytesIfExists` swallows the 404 quietly (no error log).
   * A marker present but corrupt (a 200 with unparseable bytes) is a data error, not "not unlocked" —
   * reported via throw instead of a silent null.
   */
  private static async readReplicatedMarker(
    markerUrl: string,
    lockId: string,
    operation: string,
  ): Promise<{ post: ReplicatedPost; unlockedAt: number } | null> {
    const marker = await HomeserverService.getBytesIfExists(markerUrl);
    if (!marker) return null;

    const post = GuardedContentParser.parseReplicatedPost(marker.bytes);
    if (!post) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'replicated post is not parseable', {
        service: ErrorService.Locks,
        operation,
        context: { lockId },
      });
    }
    // The marker is written once, when the unlock completes, so its server-side write time IS the
    // unlock time, except on a copied marker, which carries its own. 0 when both are missing, which
    // sorts the item oldest.
    return { post, unlockedAt: post.unlocked_at ?? marker.modifiedAt ?? 0 };
  }

  /**
   * Already unlocked → load from reader's HS `/priv`. Null if no `post.json` (never unlocked or partial).
   * The social root is read only when the new one has no marker and the copy is not done yet.
   */
  static async fetchReplicatedContent({
    lockUrl,
    readerPubky,
    preview,
    isCurrent,
    socialFilesCopied,
  }: TFetchReplicatedContentParams & TViewerScope & TSocialCopyScope): Promise<TUnlockedContent | null> {
    const lockId = LockContentParser.lockIdFromUrl(lockUrl);
    if (!lockId) return null;

    const operation = 'fetchReplicatedContent';
    let replicatedPost = await this.readReplicatedMarker(
      GuardedContentParser.unlockedPostUrl(readerPubky, lockId),
      lockId,
      operation,
    );
    if (!replicatedPost && !socialFilesCopied) {
      const socialMarkerUrl = GuardedContentParser.socialUnlockedPostUrl(readerPubky, lockId);
      replicatedPost = await this.readReplicatedMarker(socialMarkerUrl, lockId, operation);
    }
    if (!replicatedPost) return null;

    // Read without the creator's lock.json on purpose: once replicated, the reader's copy must stay
    // readable when the creator's homeserver is down or the lock was deleted.
    const { post } = replicatedPost;
    const refs = post.attachments ?? [];
    const attachments = await this.fetchReplicatedAttachments({ post, preview });
    if (isCurrent?.() !== false) {
      await LocalLocksService.upsertPost({
        lockId,
        creator: LockContentParser.creatorFromUrl(lockUrl) ?? undefined,
        post,
        unlockedAt: replicatedPost.unlockedAt,
      }).catch(() => undefined);
    }
    return {
      post: { content: post.content, kind: post.kind, attachments: refs.map((ref) => ref.url) },
      attachments,
    };
  }

  /**
   * Loads the bytes behind a replicated marker's attachments. Split from `fetchReplicatedContent` so
   * the unlocked list, which already holds the markers, can pull media without re-reading them.
   *
   * Missing file (404) → drop it, show the rest. Anything else → throw, so a brief outage does not
   * look like lost media. Same rule as `readAttachments`.
   */
  static async fetchReplicatedAttachments({
    post,
    preview,
  }: TFetchReplicatedAttachmentsParams): Promise<TUnlockedAttachment[]> {
    const previewSlots = preview ? getArticlePreviewSlots(post) : null;
    const reads = await Promise.all(
      (post.attachments ?? []).map(async ({ url, content_type, slot: refSlot }, index) => {
        const slot = refSlot ?? index;
        if (previewSlots && !previewSlots.includes(slot)) return null;
        try {
          return {
            id: url.slice(url.lastIndexOf('/') + 1),
            contentType: content_type,
            bytes: await HomeserverService.getBytes(url),
            slot,
          };
        } catch (error) {
          // 404 = the replica lost this file; `getBytes` already reported it.
          if (isAppError(error) && isNotFound(error)) return null;
          throw error;
        }
      }),
    );
    return reads.filter((attachment): attachment is TUnlockedAttachment => attachment !== null);
  }

  /**
   * Copies the reader's replicas and purchase files from `/priv/social/` to the app's namespace (#3206). Only what
   * is missing at the new root is written, so a run that stops midway is finished on a later page load. A file that
   * fails is left for that load and the rest still copied. True when no file failed (the social roots empty
   * included) and the session is still current: `LocksController` then records it for this browser.
   * `fetchResolvedPurchase` keeps reading the social root either way. Never rejects.
   */
  static copySocialReaderFiles(params: TFetchUnlockedListParams & TViewerScope): Promise<boolean> {
    const { readerPubky, isCurrent } = params;
    const previous = this.socialCopyRuns.get(readerPubky);
    // A run whose session ended stops before its next write and reports false, so this session starts its own.
    if (previous && previous.isCurrent?.() !== false) return previous.run;
    const run = this.runSocialCopy(params).catch((error: unknown) => {
      // AppError factories already report at their origin. Only unexpected raw failures need a warning.
      if (!isAppError(error))
        Logger.warn('Failed to copy the Locks reader files from /priv/social/', { readerPubky, error });
      return false;
    });
    this.socialCopyRuns.set(readerPubky, { run, isCurrent });
    return run;
  }

  private static async runSocialCopy({
    readerPubky,
    isCurrent,
  }: TFetchUnlockedListParams & TViewerScope): Promise<boolean> {
    // Every write follows a read, so the session is checked before each one, the first included.
    const fence = HomeserverService.createWriteFence({ guardFirstPass: true });
    const [socialUnlocked, socialPurchases] = await Promise.all([
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.socialUnlockedRootUrl(readerPubky) }),
      HomeserverService.listAll({ baseDirectory: GuardedContentParser.socialPurchasesRootUrl(readerPubky) }),
    ]);
    // Empty for most readers, who never used Locks before #3206: the new roots need no listing then.
    if (socialUnlocked.length > 0 || socialPurchases.length > 0) {
      const [unlocked, purchases] = await Promise.all([
        HomeserverService.listAll({ baseDirectory: GuardedContentParser.unlockedRootUrl(readerPubky) }),
        HomeserverService.listAll({ baseDirectory: GuardedContentParser.purchasesRootUrl(readerPubky) }),
      ]);
      const purchasesCopied = await this.copySocialPurchases(readerPubky, socialPurchases, purchases, fence, isCurrent);
      const replicasCopied = await this.copySocialReplicas(readerPubky, socialUnlocked, unlocked, fence, isCurrent);
      if (!purchasesCopied || !replicasCopied) return false;
    }
    // Signed out or switched account midway: the next run for this account finishes the copy.
    return isCurrent?.() !== false;
  }

  /**
   * False when a file failed to copy, for the next run. A legacy file that cannot be parsed, or a name
   * in neither layout, is not a failure: it stays where it is, and `fetchResolvedPurchase` reads the
   * social root on every payment and refuses that lock rather than mint beside an id it cannot read.
   */
  private static async copySocialPurchases(
    readerPubky: string,
    socialFiles: string[],
    files: string[],
    fence: THomeserverWriteFence,
    isCurrent: TViewerScope['isCurrent'],
  ): Promise<boolean> {
    let copied = true;
    const { bundles, legacyLockIds } = GuardedContentParser.purchaseFiles(socialFiles);
    for (const lockId of legacyLockIds) {
      if (isCurrent?.() === false) return false;
      try {
        const legacy = await HomeserverService.getBytesIfExists(
          GuardedContentParser.legacyPurchaseUrl(readerPubky, lockId),
        );
        const bundleId = legacy ? GuardedContentParser.parsePurchaseFile(legacy.bytes) : null;
        if (bundleId && GuardedContentParser.isBundleId(bundleId)) bundles.push({ lockId, bundleId });
      } catch {
        // Reported where it was made; the next run reads it again.
        copied = false;
      }
    }

    const existing = new Set(
      GuardedContentParser.purchaseFiles(files).bundles.map(({ lockId, bundleId }) => `${lockId}/${bundleId}`),
    );
    for (const { lockId, bundleId } of bundles) {
      if (isCurrent?.() === false) return false;
      if (existing.has(`${lockId}/${bundleId}`)) continue;
      const blob = new TextEncoder().encode(GuardedContentParser.buildPurchaseFile(bundleId));
      try {
        await retryHomeserverWriteAfterReread(fence, () =>
          HomeserverService.putBlob({
            url: GuardedContentParser.purchaseUrl(readerPubky, lockId, bundleId),
            blob,
            fence,
          }),
        );
        existing.add(`${lockId}/${bundleId}`);
      } catch {
        // Reported where it was made; the next run writes it again.
        copied = false;
      }
    }
    return copied;
  }

  /**
   * Copies each completed social replica that has no marker at the new root: attachments first, the
   * marker last, as on unlock. A corrupt social marker is skipped (the list already hides it), and so
   * is an attachment the replica lost. The marker is not written over one a fresh unlock wrote meanwhile.
   * The cached row is replaced too: it still points at the social copies, which #3207 deletes. False
   * when a replica failed to copy (a full quota, say): the next run copies it, the rest go on.
   */
  private static async copySocialReplicas(
    readerPubky: string,
    socialFiles: string[],
    files: string[],
    fence: THomeserverWriteFence,
    isCurrent: TViewerScope['isCurrent'],
  ): Promise<boolean> {
    let copied = true;
    const done = new Set(GuardedContentParser.completedLockIds(files));
    const existing = new Set(files);
    for (const lockId of GuardedContentParser.completedLockIds(socialFiles)) {
      if (isCurrent?.() === false) return false;
      try {
        if (done.has(lockId)) await this.refreshCopiedReplicaRow(readerPubky, lockId, isCurrent);
        else await this.copySocialReplica(readerPubky, lockId, existing, fence, isCurrent);
      } catch {
        // Reported where it was made; the next run copies this replica again.
        copied = false;
      }
    }
    return copied;
  }

  /**
   * Another browser copied this replica, but the cached row here may still point at the social copies, which
   * #3207 deletes: it is replaced from the new marker. A row already on the new copies costs no request. A cache
   * failure throws, so the run is not recorded and the next page load tries again.
   */
  private static async refreshCopiedReplicaRow(
    readerPubky: string,
    lockId: string,
    isCurrent: TViewerScope['isCurrent'],
  ): Promise<void> {
    const socialRoot = GuardedContentParser.socialUnlockedRootUrl(readerPubky);
    const row = await LocalLocksService.get(lockId);
    if (!row?.post?.attachments?.some(({ url }) => url.startsWith(socialRoot))) return;
    const marker = await HomeserverService.getBytesIfExists(GuardedContentParser.unlockedPostUrl(readerPubky, lockId));
    const post = marker ? GuardedContentParser.parseReplicatedPost(marker.bytes) : null;
    if (!marker || !post || isCurrent?.() === false) return;
    await LocalLocksService.upsertPost({
      lockId,
      post,
      unlockedAt: post.unlocked_at ?? marker.modifiedAt ?? undefined,
    });
  }

  /**
   * One replica: attachments first, the marker last, as on unlock; then the cached row. An attachment the new root
   * already holds (a run that stopped midway) is not copied again. A cache failure throws, so the run is not recorded.
   */
  private static async copySocialReplica(
    readerPubky: string,
    lockId: string,
    existing: Set<string>,
    fence: THomeserverWriteFence,
    isCurrent: TViewerScope['isCurrent'],
  ): Promise<void> {
    const source = await HomeserverService.getBytesIfExists(
      GuardedContentParser.socialUnlockedPostUrl(readerPubky, lockId),
    );
    const post = source ? GuardedContentParser.parseReplicatedPost(source.bytes) : null;
    if (!source || !post) return;

    // 0 when the source has no write time either, which sorts it oldest, as the source sorted.
    const unlockedAt = post.unlocked_at ?? source.modifiedAt ?? 0;
    const copy = GuardedContentParser.toCopiedReplica(post, readerPubky, lockId, unlockedAt);
    for (const { from, to } of copy.files) {
      if (existing.has(to)) continue;
      // An attachment can take long, so a run that should stop does so between files, not between replicas.
      if (isCurrent?.() === false) return;
      await retryHomeserverWriteAfterReread(fence, async (pass) => {
        // A failed attempt may still have landed: a retry does not write it again.
        if (pass > 0 && (await HomeserverService.exists(to))) return;
        const file = await HomeserverService.getBytesIfExists(from);
        if (file) await HomeserverService.putBlob({ url: to, blob: file.bytes, fence });
      });
    }
    if (isCurrent?.() === false) return;
    const markerUrl = GuardedContentParser.unlockedPostUrl(readerPubky, lockId);
    const marker = new TextEncoder().encode(JSON.stringify(copy.post));
    const wrote = await retryHomeserverWriteAfterReread(fence, async () => {
      if (await HomeserverService.getBytesIfExists(markerUrl)) return false;
      await HomeserverService.putBlob({ url: markerUrl, blob: marker, fence });
      return true;
    });
    if (isCurrent?.() === false) return;
    // Another browser wrote the marker after this run listed the root: the row here may still be on the social copies.
    if (!wrote) return this.refreshCopiedReplicaRow(readerPubky, lockId, isCurrent);
    await LocalLocksService.upsertPost({ lockId, post: copy.post, unlockedAt });
  }

  /**
   * Creator reads their OWN locked content straight from their homeserver
   * (`/priv/app.locks/content/`) — no unlock, no credential, no replication.
   * Only valid when the lock owner is the signed-in account (a == b); the caller
   * verifies that before calling.
   */
  static async fetchOwnContent({
    lockUrl,
    lockFile,
    preview,
    isCurrent,
  }: TFetchOwnContentParams & TViewerScope): Promise<TUnlockedContent> {
    const primaryPath = lockFile.primary_resource?.path;
    if (!primaryPath) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'lock file has no readable primary resource', {
        service: ErrorService.Locks,
        operation: 'fetchOwnContent',
        context: { primaryPath },
      });
    }

    const owner = stripPubkyPrefix(lockFile.creator);
    const post = GuardedContentParser.parsePost(await HomeserverService.getBytes(`pubky://${owner}${primaryPath}`));
    if (!post) {
      // 200 but unparseable — the creator's own guarded original is corrupt. Report, don't return null.
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'own guarded post is not parseable', {
        service: ErrorService.Locks,
        operation: 'fetchOwnContent',
        context: { owner, primaryPath },
      });
    }

    // Creator path: the guarded original lives on their own HS, so read each attachment URI directly.
    const attachments = await this.readAttachments(
      lockFile,
      post.attachments ?? [],
      'fetchOwnContent',
      (_path, uri) => HomeserverService.getBytes(uri),
      preview ? getArticlePreviewSlots(post) : null,
    );
    const lockId = LockContentParser.lockIdFromUrl(lockUrl);
    if (lockId && isCurrent?.() !== false) {
      await this.cacheGuardedOriginal({
        lockId,
        creator: lockFile.creator,
        post,
        resources: lockFile.secondary_resources,
      });
    }
    return { post, attachments };
  }

  static exchangeSessionCode(params: TExchangeSessionCodeParams): Promise<TLocksSessionResult> {
    return LocksService.exchangeSessionCode(params);
  }

  static restoreSession(secret?: string): Promise<LocksSdkSession> {
    return LocksService.restoreSession(secret);
  }

  static signout(session?: LocksSdkSession): Promise<void> {
    return LocksService.signout(session);
  }

  static setLockServiceConfig(): Promise<void> {
    return LocksService.setLockServiceConfig();
  }

  /**
   * Publishes one content lock: uploads every attachment, builds the post from their paths, uploads
   * that too, then bundles the lot into one lock. The post becomes the lock's primary resource, the
   * attachments its secondary resources.
   *
   * Attachments go first because a resource's path only exists once its bytes are uploaded, and the
   * post has to reference them. Attachments upload a few at a time (`uploadAttachments`); the post and
   * the lock follow once all of them are up.
   *
   * A failure before the app holds the lock deletes every upload the Lock Server confirmed (#2039).
   * That includes a `createContentLock` that failed after the Lock Server created the lock (no answer,
   * or an answer the app could not read): the app never posts an announcement for that lock, so
   * nothing references it and its files are not worth keeping.
   * TODO:[Locks] #2039 — closing the tab mid-publish skips this clean-up; server-side reaping is
   * pubky/locks#107.
   *
   * The composer checks the file count and size against the Lock Server defaults first
   * (`LOCK_ATTACHMENT_*` in `@/config/posts`); the server stays the authority.
   */
  static async createLockContent({
    attachments = [],
    post: lockedPost,
    lockConfig,
    isCurrent,
  }: TCreateLockContentParams & TViewerScope): Promise<TCreateContentLockResult> {
    // Every file is cleaned before the first upload, so a file that fails the clean-up leaves nothing
    // on the server. One at a time, like `PostController.normalizeFileAttachments`: the clean-up
    // decodes each image on a canvas, and nine full-size photos at once can crash a mobile tab.
    const files: TLockContentFile[] = [];
    for (const file of attachments) {
      files.push(await this.toLockContentFile(file));
    }

    const uploadedPaths: string[] = [];
    let attachmentResources: TGuardedResource[];
    let postFile: TLockContentFile;
    let result: TCreateContentLockResult;
    try {
      // The guarded bytes land on the Lock-Server-authenticated account, which may differ from the
      // pubky.app user. Capture that owner from the upload response so the guarded post references
      // the attachments by their real host (`pubky` prefix stripped to the raw z32 host the `pubky://`
      // scheme expects). With no attachments there is no owner and no URI to build.
      const uploads = await this.uploadAttachments(files, uploadedPaths);
      const owner = uploads.at(-1)?.creator;
      attachmentResources = uploads.map((uploaded) => uploaded.resource);
      // Never substitute the pubky.app account: the two can differ, and a wrong host here writes
      // unreachable attachment URIs into the locked post.
      if (attachmentResources.length > 0 && !owner) {
        throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Guarded attachments without an owner pubky', {
          service: ErrorService.Locks,
          operation: 'createLockContent',
        });
      }
      const host = owner ? stripPubkyPrefix(owner) : '';
      postFile = GuardedPostBuilder.toPrimary({
        ...lockedPost,
        attachmentUris: attachmentResources.map((resource) => `pubky://${host}${resource.path}`),
      });
      const post = await this.upload(postFile, uploadedPaths);

      // The payout recipient has to equal the lock's creator, and the upload response names that
      // account — so the criterion can only be built here, once the primary resource is up.
      const criterion = {
        criterion_id: CRITERION_ID,
        verifier_type: VerifierType.PAYMENT,
        params: {
          recipient_pubky: post.creator,
          amount: lockConfig.amount,
          asset: lockConfig.asset,
          payment_in: PAYKIT_PAYMENT_IN_HOURS,
        },
      };

      result = await LocksService.createContentLock({
        primaryResource: post.resource,
        secondaryResources: attachmentResources,
        criteria: [criterion],
        lockLogic: { type: 'all', criteria: [CRITERION_ID] },
        accessPolicy: { requested_credential_ttl_seconds: CREDENTIAL_TTL_SECONDS },
      });
    } catch (error) {
      // A rejected or missing Locks session fails every delete too, and each failure would be reported.
      if (!(isAppError(error) && isAuthError(error) && error.service === ErrorService.Locks)) {
        await this.deleteUploads(uploadedPaths);
      }
      throw error;
    }
    const parsedPost = GuardedContentParser.parsePost(postFile.bytes);
    if (parsedPost && isCurrent?.() !== false) {
      await this.cacheGuardedOriginal({
        lockId: result.lock_id,
        creator: result.creator,
        post: parsedPost,
        resources: Object.fromEntries(attachmentResources.map((resource) => [resource.path, resource])),
      });
    }
    return result;
  }

  /**
   * Deletes the creator's lock behind an announcement. Readers' replicas live on their own
   * homeservers and are never touched; only the creator's cached original is dropped, and only once
   * the Lock Server has accepted the deletion, so a failed call leaves the cache as it was.
   */
  static async deleteLockContent({ lockUrl, isCurrent }: TDeleteLockContentParams & TViewerScope): Promise<void> {
    const lockId = LockContentParser.isValidLockUrl(lockUrl) ? LockContentParser.lockIdFromUrl(lockUrl) : null;
    // A `lock` URL with no lock id in it addresses nothing on the Lock Server; throwing here would make the announcement undeletable.
    if (!lockId) return;
    // TODO:[Locks] #2283 — a != b: the Lock Server answers 200 for a lock id the session creator does not own,
    // so the announcement author's delete leaves another creator's lock in place.
    await LocksService.deleteContentLock(lockId);
    if (isCurrent?.() !== false) await LocalLocksService.delete(lockId).catch(() => undefined);
  }

  private static async cacheGuardedOriginal({
    lockId,
    creator,
    post,
    resources,
  }: {
    lockId: string;
    creator: string;
    post: GuardedPost;
    resources?: Record<string, { content_type: string }>;
  }): Promise<void> {
    const cached = GuardedContentParser.toCachedPost(post, resources);
    if (cached) await LocalLocksService.upsertPost({ lockId, creator, post: cached }).catch(() => undefined);
  }

  /**
   * Runs one locked file through the same clean-up as a normal upload (#2685): images are re-encoded
   * without their metadata (which can hold the GPS position), SVGs lose scripts and risky references,
   * and large photos are compressed. Other files pass through unchanged. The cleaned file's own type
   * and bytes go up, since the Lock Server checks them against each other.
   *
   * Failures are wrapped like `FileApplication.toFileAttachment` (ADR-0009 keeps this application
   * from calling it): a validation error, with the size-limit kind in the context so the composer
   * can show the kind-specific message.
   */
  private static async toLockContentFile(file: File): Promise<TLockContentFile> {
    let sanitized: File;
    try {
      sanitized = await stripImageMetadata(file);
    } catch (error) {
      const sizeLimitKind = getImageUploadSizeLimitKind(error);
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Image sanitization failed', {
        service: ErrorService.Local,
        operation: 'createLockContent',
        cause: error,
        context: sizeLimitKind ? { [IMAGE_UPLOAD_SIZE_LIMIT_KIND_CONTEXT_KEY]: sizeLimitKind } : undefined,
      });
    }
    try {
      return { contentType: sanitized.type, bytes: new Uint8Array(await sanitized.arrayBuffer()) };
    } catch (error) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'Failed to read file content', {
        service: ErrorService.Local,
        operation: 'createLockContent',
        cause: error,
      });
    }
  }

  /**
   * Uploads the attachments with at most `LOCK_ATTACHMENT_UPLOAD_CONCURRENCY` in flight and returns
   * their results in input order, whatever order they finish in. Each upload mints its own path, so
   * they cannot conflict.
   *
   * One lost file means no lock: after the first failure no further attachment starts, and the error
   * is thrown only once the uploads already in flight have settled. A retry right after it therefore
   * never overlaps this attempt, at the cost of surfacing the error one upload later.
   */
  private static async uploadAttachments(
    files: TLockContentFile[],
    uploadedPaths: string[],
  ): Promise<TRegisterGuardedResourceResult[]> {
    const results: TRegisterGuardedResourceResult[] = new Array(files.length);
    let next = 0;
    let failure: { error: unknown } | undefined;
    const worker = async () => {
      while (!failure && next < files.length) {
        const index = next++;
        try {
          results[index] = await this.upload(files[index], uploadedPaths);
        } catch (error) {
          failure ??= { error };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(LOCK_ATTACHMENT_UPLOAD_CONCURRENCY, files.length) }, worker));
    if (failure) throw failure.error;
    return results;
  }

  /**
   * Uploads one file under a freshly minted path and returns its descriptor.
   *
   * The path is a random id (plus `.svg` for an SVG), never the original filename: two attachments named `cover.png` would
   * resolve to the same path and the second upload would silently overwrite the first. This mirrors
   * normal posts, where the file path is the content hash (`files/{hash}.{ext}`) and the filename
   * survives only as display metadata, the attachment's `name`.
   *
   * The path goes into `uploadedPaths` only once the upload succeeds, so a failed publish never asks
   * the Lock Server to delete a path it may not hold.
   */
  private static async upload(
    { contentType, bytes }: TLockContentFile,
    uploadedPaths: string[],
  ): Promise<TRegisterGuardedResourceResult> {
    // The homeserver ignores the declared type and checks the first bytes before the path. The SVG clean-up
    // leaves `<svg` first, which no check matches, so the extension makes the stored type `image/svg+xml` (#2683).
    const path = isSvgType(contentType) ? `${crypto.randomUUID()}.svg` : crypto.randomUUID();
    const result = await LocksService.registerGuardedResource({ path, contentType, bytes });
    uploadedPaths.push(path);
    return result;
  }

  /**
   * Best-effort: the service already reported each failed delete, and the publish error must surface unchanged.
   * Awaited because the creator may close the tab once the error shows, which would cancel the deletes
   * still running. They run in parallel, so the wait is about one round trip.
   */
  private static async deleteUploads(paths: string[]): Promise<void> {
    await Promise.allSettled(paths.map((path) => LocksService.deleteGuardedResource(path)));
  }

  /** Reads the creator's public `lock.json`. Throws for a malformed `lock` URL. */
  static async fetchLockFile({ lockUrl, isCurrent }: TFetchLockFileParams & TViewerScope): Promise<LockFile | null> {
    if (!LockContentParser.isValidLockUrl(lockUrl)) {
      throw Err.validation(ValidationErrorCode.INVALID_INPUT, 'post lock URL is not a valid pubky homeserver URL', {
        service: ErrorService.Locks,
        operation: 'fetchLockFile',
        context: { lockUrl },
      });
    }

    // TODO:[Locks] locks#22 — replace this cast when the SDK exports its lock-file reader type.
    const descriptor = (await LocksService.readContentLock(lockUrl)) as LockFile;
    const lockId = LockContentParser.lockIdFromUrl(lockUrl);
    if (lockId && isCurrent?.() !== false) {
      await LocalLocksService.upsertDescriptor({ lockId, descriptor }).catch(() => undefined);
    }
    return descriptor;
  }

  private static async getCachedRecord(lockUrl: string): Promise<LockModelSchema | null> {
    if (!LockContentParser.isValidLockUrl(lockUrl)) return null;
    const lockId = LockContentParser.lockIdFromUrl(lockUrl);
    return lockId ? LocalLocksService.get(lockId) : null;
  }

  /**
   * The SDK rejects a lock.json whose `creator` is not the URL host; a cache hit skips that read, so
   * the row's creator is compared with the host here. A row written from a replica marker alone has
   * no creator yet and passes.
   */
  private static async getCreatorRecord(lockUrl: string): Promise<LockModelSchema | null> {
    const record = await this.getCachedRecord(lockUrl);
    if (!record?.creator) return record;
    return stripPubkyPrefix(record.creator) === LockContentParser.creatorFromUrl(lockUrl) ? record : null;
  }

  static async getLockFile({ lockUrl }: TFetchLockFileParams): Promise<LockFile | null> {
    return (await this.getCreatorRecord(lockUrl))?.descriptor ?? null;
  }

  static async getOrFetchLockFile(params: TFetchLockFileParams & TViewerScope): Promise<LockFile | null> {
    // A broken cache must not prevent a public lock from loading from its source.
    const cached = await this.getLockFile(params).catch(() => null);
    return cached ?? this.fetchLockFile(params);
  }

  /** No creator check: the reader's copy is theirs, and the network read serves it by lock id as well. */
  static async getUnlockedPost({ lockUrl }: TFetchLockFileParams): Promise<ReplicatedPost | null> {
    const record = await this.getCachedRecord(lockUrl);
    // A creator's cached original has no unlock marker. Exposing it on the reader path would let
    // someone link my public lock.json under their teaser and render my private post there.
    return record?.unlockedAt !== undefined ? (record.post ?? null) : null;
  }

  static async getOwnPost({ lockUrl }: TFetchLockFileParams): Promise<ReplicatedPost | null> {
    return (await this.getCreatorRecord(lockUrl))?.post ?? null;
  }

  static async getUnlockedList(): Promise<TUnlockedListItem[]> {
    const items = await LocalLocksService.getUnlockedList();
    return items.map(({ lockId, post, unlockedAt }) => this.toUnlockedListItem(lockId, post, unlockedAt));
  }
}
