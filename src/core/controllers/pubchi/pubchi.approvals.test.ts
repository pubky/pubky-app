import { Keypair } from '@synonymdev/pubky';
import { act, renderHook, waitFor } from '@testing-library/react';
import { buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostApplication } from '@/application/post/post';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import { TagKind } from '@/application/tag/tag.types';
import { PostController } from '@/controllers/post/post';
import { TagController } from '@/controllers/tag/tag';
import { db } from '@/database/franky/franky';
import { getPubchiDatabase } from '@/database/pubchi/pubchi';
import { useDiscoveredTagSuggestions } from '@/hooks/useDiscoveredTagSuggestions/useDiscoveredTagSuggestions';
import { useDraftPostApplication } from '@/hooks/useDraftPostApplication/useDraftPostApplication';
import { useTagSuggestionApplication } from '@/hooks/useTagSuggestionApplication/useTagSuggestionApplication';
import type { AppError } from '@/libs/error/error';
import {
  AuthErrorCode,
  ClientErrorCode,
  DatabaseErrorCode,
  NetworkErrorCode,
  ServerErrorCode,
} from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { shouldDropAppErrorFromSentry } from '@/libs/observability/sentry.utils';
import type { PubchiDraftPost } from '@/libs/pubchi/schemas/answer';
import { canonicalJson, sha256Hex } from '@/libs/pubchi/schemas/canonical';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { FeedProposalV2 } from '@/libs/pubchi/schemas/feed';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { PUBKY_RUNTIME_ENV_NAMES } from '@/libs/runtime-config/runtime-config.schema';
import { TagNormalizer } from '@/pipes/tag/tag.normalizer';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { installHomeserverWriteRetryDependenciesForTests } from '@/services/homeserver/write-retry';
import { LocalTagCacheService } from '@/services/local/tag/tag-cache';
import { useAuthStore } from '@/stores/auth/auth.store';
import { AUTH_PERSIST_KEY, AUTH_STORE_VERSION } from '@/stores/persistedKeys';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { mockRingSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiController } from './pubchi';

/** Real controllers, applications and IndexedDB on an in-memory homeserver. Only network failures are staged. */

// Real keys: the Pubchi schemas check that an id is a valid public key.
const [owner, bot, author] = Array.from({ length: 3 }, () => Keypair.random().publicKey.z32()) as [
  string,
  string,
  string,
];
const profileUri = buildUri(owner, 'user');
const capabilities = ['/pub/social/v1/:rw', '/priv/social/v1/:rw', '/pub/app.pubchi/v1/:rw', '/priv/app.pubchi/v1/:rw'];
const TAGS = 'tags';
const DRAFT = 'draft';
let home: ReturnType<typeof stubMemoryHomeserver>;

/** `requestRawText` on the in-memory homeserver, so a test can hold or fail one read. */
type RawTextOptions = { notFoundAsNull?: boolean };
const readRawText = vi.fn<(url: string, options?: RawTextOptions) => Promise<string | null>>();
async function readStoredText(url: string, options?: RawTextOptions): Promise<string | null> {
  if (options?.notFoundAsNull && !(await HomeserverService.exists(url))) return null;
  return new TextDecoder().decode(await HomeserverService.getBytes(url));
}

/** The session a real sign-in leaves behind: approvals check it against the one that localStorage holds. */
function signIn(pubky: string) {
  const state = {
    currentUserPubky: pubky,
    generation: `generation-${pubky}`,
    hasProfile: true,
    sessionReference: null,
    retiringSession: null,
  };
  localStorage.setItem(AUTH_PERSIST_KEY, JSON.stringify({ version: AUTH_STORE_VERSION, state }));
  useAuthStore.getState().init({ ...state, session: mockRingSession(capabilities, pubky) });
}

const unanswered = () =>
  Err.network(NetworkErrorCode.CONNECTION_FAILED, 'lost', {
    service: ErrorService.Homeserver,
    operation: 'test',
    context: { reason: 'unanswered_request' },
  });
const serverError = () =>
  Err.server(ServerErrorCode.INTERNAL_ERROR, 'broken', { service: ErrorService.Homeserver, operation: 'test' });

function config(tier: PubchiConfigV1['tier']): PubchiConfigV1 {
  return {
    schema: 'pubchi-config',
    version: 1,
    bot,
    owner,
    updated_at: 1,
    display_name: 'Pubchi',
    tier,
    language: 'en',
    summary: { length: 'short', include_sources: true, include_disagreement: true },
    interests: { topics: [], excluded_topics: [] },
    proactive: { enabled: false, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
    follower_history_opt_in: false,
    brain: {
      adapter: 'vercel-ai',
      execution: 'synonym-hosted',
      provider_id: 'moonshot',
      model_id: 'kimi-k3',
      endpoint: null,
      send_public_graph_context: true,
      send_public_web_context: false,
    },
  };
}
const configUri = `pubky://${owner}/pub/app.pubchi/v1/config.json`;
const saveConfig = (value: Record<string, unknown>) =>
  HomeserverService.request({ method: HttpMethod.PUT, url: configUri, bodyJson: value });

function answer(section: 'tag_suggestions' | 'draft_post', content: Record<string, unknown>) {
  return {
    schema: 'pubchi-answer',
    version: 1,
    owner,
    bot,
    generated_at: Math.floor(Date.now() / 1000),
    run_id: 'run-1',
    purpose: 'ask',
    question: 'Question',
    summary: 'Summary',
    evidence: [],
    sources: [],
    tool_trace_summary: { tools: [], call_count: 0, truncated: false },
    policy_version: 1,
    section,
    ...content,
  };
}

async function storeTags(...labels: string[]) {
  const snapshot = { kind: 'user', uri: profileUri, pubky: owner, name: 'Alice', bio: null };
  const response = answer('tag_suggestions', {
    target: { kind: 'user', uri: profileUri, snapshot_sha256: await sha256Hex(canonicalJson(snapshot)) },
    tag_suggestions: labels.map((label) => ({
      label,
      rationale: 'Because.',
      evidence: [profileUri],
      already_applied: false,
      source: 'open',
    })),
  });
  await getPubchiDatabase().tagApplications.put({
    id: TAGS,
    owner,
    bot,
    served_purpose: 'ask',
    question: response.question,
    target: { kind: 'user', uri: profileUri },
    submitted_at: Date.now(),
    response_run_id: response.run_id,
    response,
    response_sha256: await sha256Hex(canonicalJson(response)),
    statuses: Object.fromEntries(labels.map((_, index) => [index, 'proposed' as const])),
    updated_at: Date.now(),
  });
}

async function storeDraft(draft: Partial<PubchiDraftPost> = {}, submittedAt = Date.now()) {
  const response = answer('draft_post', {
    draft_post: {
      content: 'Hello from Pubchi',
      kind: 'short',
      rationale: 'Because.',
      evidence: [profileUri],
      ...draft,
    },
  });
  await getPubchiDatabase().draftPosts.put({
    id: DRAFT,
    owner,
    bot,
    served_purpose: 'ask',
    question: response.question,
    submitted_at: submittedAt,
    response_run_id: response.run_id,
    response,
    response_sha256: await sha256Hex(canonicalJson(response)),
    status: 'proposed',
    updated_at: Date.now(),
  });
}

const tagRecord = async () => (await getPubchiDatabase().tagApplications.get(TAGS))!;
const draftRecord = async () => (await getPubchiDatabase().draftPosts.get(DRAFT))!;
const listFiles = (path: string) => HomeserverService.listAll({ baseDirectory: `pubky://${owner}${path}` });
const publicPosts = () => listFiles('/pub/social/v1/posts/');
const publicTags = () => listFiles('/pub/social/v1/tags/');
async function receipts(kind: 'tag-applications' | 'draft-posts') {
  const files = await listFiles(`/priv/app.pubchi/v1/${kind}/`);
  return Promise.all(files.map(async (url) => JSON.parse(await HomeserverService.requestRawText(url))));
}
/** Fails the writes that `match` selects, after letting the first `allow` of them through. */
function failRequests(match: (params: { method: HttpMethod; url: string }) => boolean, error: () => Error, allow = 0) {
  const original = home.spies.request.getMockImplementation()!;
  let seen = 0;
  home.spies.request.mockImplementation(async (params) => {
    if (match(params) && ++seen > allow) throw error();
    return original(params);
  });
  return () => home.spies.request.mockImplementation(original);
}
function failBlobs(match: (url: string) => boolean, error: () => Error) {
  const original = home.spies.putBlob.getMockImplementation()!;
  home.spies.putBlob.mockImplementation(async (params) => {
    if (match(params.url)) throw error();
    return original(params);
  });
  return () => home.spies.putBlob.mockImplementation(original);
}

describe('approved Pubchi writes', () => {
  beforeEach(async () => {
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled] = 'true';
    process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl] = 'https://pubchi.example.com';
    resetRuntimeConfigForTests();
    await Promise.all([...db.tables, ...getPubchiDatabase().tables].map((table) => table.clear()));
    signIn(owner);
    home = stubMemoryHomeserver(owner);
    readRawText.mockReset().mockImplementation(readStoredText);
    vi.spyOn(HomeserverService, 'requestRawText').mockImplementation(
      asOpaque<typeof HomeserverService.requestRawText>(readRawText),
    );
    installHomeserverWriteRetryDependenciesForTests({ sleep: async () => undefined });
    const profile = buildUser(owner, { name: 'Alice' });
    await HomeserverService.putBlob({ url: profile.url, blob: profile.body });
    await saveConfig(config('assisted'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    installHomeserverWriteRetryDependenciesForTests(null);
    useAuthStore.getState().reset();
    localStorage.clear();
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiEnabled];
    delete process.env[PUBKY_RUNTIME_ENV_NAMES.pubchiApiUrl];
    resetRuntimeConfigForTests();
  });

  describe('permission level', () => {
    const refusals: Array<[string, () => Promise<unknown>]> = [
      ['Read-only', () => saveConfig(config('read-only'))],
      ['no saved settings', () => HomeserverService.request({ method: HttpMethod.DELETE, url: configUri })],
      ['settings the App cannot read', () => saveConfig({ schema: 'pubchi-config', tier: 'assisted' })],
    ];

    it.each(refusals)('refuses every approval with %s, and writes nothing', async (_name, arrange) => {
      await arrange();
      await storeTags('one');
      await storeDraft();
      const params = {
        name: 'Feed',
        icon: 'Activity',
        tags: ['bitcoin'],
        domain_tags: [],
        reach: 'all' as const,
        sort: 'recent' as const,
        content: null,
        layout: 'columns' as const,
      };

      const readOnly = { context: { pubchiCode: 'PUBCHI_READ_ONLY' } };
      await expect(PubchiController.applyTagSuggestion(TAGS, 0)).rejects.toMatchObject(readOnly);
      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toMatchObject(readOnly);
      await expect(PubchiController.commitApplyFeed({ params })).rejects.toMatchObject(readOnly);

      expect(await publicTags()).toEqual([]);
      expect(await publicPosts()).toEqual([]);
      expect(await listFiles('/priv/')).toEqual([]);
      expect((await tagRecord()).statuses).toEqual({ 0: 'proposed' });
      expect((await draftRecord()).status).toBe('proposed');
    });

    it('keeps its refusals out of Sentry, because the user sees them explained', async () => {
      const refusal = (approval: Promise<unknown>) =>
        approval.then(
          () => undefined,
          (error: AppError) => [error.context?.pubchiCode, shouldDropAppErrorFromSentry(error)],
        );
      await storeTags('one');
      const edited = buildUser(owner, { name: 'Alice, renamed' });
      await HomeserverService.putBlob({ url: edited.url, blob: edited.body });
      expect(await refusal(PubchiController.applyTagSuggestion(TAGS, 0))).toEqual(['TARGET_CHANGED', true]);

      await storeDraft();
      await saveConfig(config('read-only'));
      expect(await refusal(PubchiController.applyTagSuggestion(TAGS, 0))).toEqual(['PUBCHI_READ_ONLY', true]);
      expect(await refusal(PubchiController.applyDraftPost(DRAFT))).toEqual(['PUBCHI_READ_ONLY', true]);

      const submitted_at = Date.now() - 601_000;
      await getPubchiDatabase().tagApplications.update(TAGS, { submitted_at });
      await getPubchiDatabase().draftPosts.update(DRAFT, { submitted_at });
      expect(await refusal(PubchiController.applyTagSuggestion(TAGS, 0))).toEqual(['PROPOSAL_EXPIRED', true]);
      expect(await refusal(PubchiController.applyDraftPost(DRAFT))).toEqual(['PROPOSAL_EXPIRED', true]);
    });

    it('refuses when the settings cannot be loaded, and says why', async () => {
      await storeTags('one');
      readRawText.mockImplementation(async (url) => {
        if (url === configUri) throw serverError();
        return null;
      });

      await expect(PubchiController.applyTagSuggestion(TAGS, 0)).rejects.toMatchObject({
        code: ServerErrorCode.INTERNAL_ERROR,
      });
      expect(await publicTags()).toEqual([]);
    });

    it('still undoes and rejects after the level was lowered', async () => {
      await storeTags('one');
      await storeDraft();
      await PubchiController.applyTagSuggestion(TAGS, 0);
      await saveConfig(config('read-only'));

      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
      await PubchiController.rejectDraftPost(DRAFT);

      expect(await publicTags()).toEqual([]);
      expect((await draftRecord()).status).toBe('rejected');
    });
  });

  describe('tag suggestions', () => {
    it('keeps both undo actions when two tags are approved together', async () => {
      await storeTags('one', 'two');

      await Promise.all([PubchiController.applyTagSuggestion(TAGS, 0), PubchiController.applyTagSuggestion(TAGS, 1)]);

      expect((await tagRecord()).statuses).toEqual({ 0: 'applied', 1: 'applied' });
      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
      await expect(PubchiController.revertTagSuggestion(TAGS, 1)).resolves.toBe('reverted');
      expect(await publicTags()).toEqual([]);
    });

    it('writes once and stays revertible when the same tag is approved twice', async () => {
      await storeTags('one');

      const [first, second] = await Promise.allSettled([
        PubchiController.applyTagSuggestion(TAGS, 0),
        PubchiController.applyTagSuggestion(TAGS, 0),
      ]);
      expect(first).toEqual({ status: 'fulfilled', value: 'applied' });
      expect(second).toMatchObject({ status: 'rejected', reason: { code: ClientErrorCode.CONFLICT } });
      await expect(PubchiController.applyTagSuggestion(TAGS, 0)).rejects.toThrow('no longer applicable');

      expect(await receipts('tag-applications')).toMatchObject([{ status: 'applied', already_existed: false }]);
      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
    });

    it('does not put Approve back when the stored state arrives after the click', async () => {
      await storeTags('one', 'two');
      const hold = () => {
        let release!: () => void;
        const until = new Promise<void>((resolve) => (release = resolve));
        return { release, until };
      };
      const load = hold();
      const write = hold();
      const heldRead = async (url: string, options?: RawTextOptions) => {
        await load.until;
        return readStoredText(url, options);
      };
      // One read per suggestion while the card loads. The reads of the approval itself are not held.
      readRawText.mockImplementationOnce(heldRead).mockImplementationOnce(heldRead);
      const putBlob = home.spies.putBlob.getMockImplementation()!;
      home.spies.putBlob.mockImplementationOnce(async (params) => {
        await write.until;
        return putBlob(params);
      });
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(readRawText).toHaveBeenCalledTimes(2));

      let approval!: Promise<void>;
      act(() => {
        approval = result.current.approve(0);
      });
      load.release();
      await waitFor(() => expect(result.current.statuses[1]).toBe('proposed'));
      expect(result.current.statuses[0]).toBe('applying');

      await act(async () => {
        write.release();
        await approval;
      });
      expect(result.current.statuses).toEqual({ 0: 'applied', 1: 'proposed' });
    });

    it('keeps Revert when the answer to the tag write was lost', async () => {
      await storeTags('one');
      const original = home.spies.putBlob.getMockImplementation()!;
      home.spies.putBlob.mockImplementationOnce(async (params) => {
        await original(params);
        throw unanswered();
      });

      await expect(PubchiController.applyTagSuggestion(TAGS, 0)).resolves.toBe('applied');
      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
    });

    it('offers Check again when the connection drops after the receipt was opened', async () => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      const restoreRequests = failRequests(({ method }) => method === HttpMethod.PUT, unanswered, 1);
      const restoreBlobs = failBlobs(() => true, unanswered);

      await act(async () => result.current.approve(0));
      expect(result.current.statuses[0]).toBe('reconciliation-pending');
      expect(result.current.errors[0]).toBe('HOMESERVER_UNAVAILABLE');
      expect((await tagRecord()).statuses).toEqual({ 0: 'reconciliation-pending' });

      restoreRequests();
      restoreBlobs();
      await act(async () => result.current.reconcile(0));
      expect(result.current.statuses[0]).toBe('failed');
      await act(async () => result.current.approve(0));
      expect(result.current.statuses[0]).toBe('applied');
      expect(result.current.errors[0]).toBeUndefined();
    });

    it.each([unanswered, serverError])('blames the homeserver when only the receipt is lost', async (error) => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      failRequests(({ method, url }) => method === HttpMethod.PUT && url.includes('/tag-applications/'), error, 1);

      await act(async () => result.current.approve(0));

      expect(await publicTags()).toHaveLength(1);
      expect(result.current.statuses[0]).toBe('reconciliation-pending');
      expect(result.current.errors[0]).toBe('HOMESERVER_UNAVAILABLE');
    });

    it('does not offer Retry for a tag whose write may have landed', async () => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      const original = home.spies.putBlob.getMockImplementation()!;
      // A gateway that gives up answers 504. The write behind it can still land, and it is not repeated.
      home.spies.putBlob.mockImplementationOnce(async (params) => {
        await original(params);
        throw httpStatusCodeToError(504, 'HTTP 504', ErrorService.Homeserver, 'putBlob', params.url);
      });

      await act(async () => result.current.approve(0));

      expect(result.current.statuses[0]).toBe('reconciliation-pending');
      expect(await publicTags()).toHaveLength(1);
      expect(await receipts('tag-applications')).toMatchObject([{ status: 'applying' }]);

      await act(async () => result.current.reconcile(0));
      expect(result.current.statuses[0]).toBe('applied');
      await act(async () => result.current.revert(0));
      expect(result.current.statuses[0]).toBe('reverted');
      expect(await publicTags()).toEqual([]);
    });

    it('does not claim a tag that the user added after the write was lost', async () => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      const restore = failBlobs(
        () => true,
        () => httpStatusCodeToError(504, 'HTTP 504', ErrorService.Homeserver, 'putBlob', 'pubky://tag'),
      );
      await act(async () => result.current.approve(0));
      restore();
      expect(result.current.statuses[0]).toBe('reconciliation-pending');
      await new Promise((resolve) => setTimeout(resolve, 2)); // Another creation time makes another file.
      await TagController.commitCreate({ taggedKind: TagKind.USER, taggedId: owner, label: 'one', taggerId: owner });

      await act(async () => result.current.reconcile(0));

      expect(result.current.statuses[0]).toBe('superseded');
      expect(await receipts('tag-applications')).toMatchObject([{ status: 'superseded', already_existed: true }]);
      expect(await publicTags()).toHaveLength(1);
    });

    it('stays uncertain when the session ends between a lost write and its check', async () => {
      await storeTags('one');
      const original = home.spies.putBlob.getMockImplementation()!;
      home.spies.putBlob.mockImplementationOnce(async (params) => {
        await original(params);
        useAuthStore.setState({ session: mockRingSession(capabilities, owner) });
        throw unanswered();
      });

      await PubchiController.applyTagSuggestion(TAGS, 0).catch(() => undefined);

      expect((await tagRecord()).statuses).toEqual({ 0: 'reconciliation-pending' });
      await expect(PubchiController.reconcileTagSuggestion(TAGS, 0)).resolves.toBe('applied');
      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
    });

    it('keeps its own tag revertible when only the local cache failed after the write', async () => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      vi.spyOn(LocalTagCacheService, 'completeMutation').mockRejectedValueOnce(
        Err.database(DatabaseErrorCode.WRITE_FAILED, 'full', { service: ErrorService.Local, operation: 'test' }),
      );

      await act(async () => result.current.approve(0));
      expect(result.current.statuses[0]).toBe('reconciliation-pending');

      await act(async () => result.current.reconcile(0));
      await act(async () => result.current.revert(0));
      expect(result.current.statuses[0]).toBe('reverted');
      expect(await publicTags()).toEqual([]);
    });

    it('offers Retry when the homeserver refused the tag', async () => {
      await storeTags('one');
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));
      await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));
      const restore = failBlobs(
        () => true,
        () => httpStatusCodeToError(403, 'HTTP 403', ErrorService.Homeserver, 'putBlob', 'pubky://tag'),
      );

      await act(async () => result.current.approve(0));
      expect(result.current.statuses[0]).toBe('failed');

      restore();
      await act(async () => result.current.approve(0));
      expect(result.current.statuses[0]).toBe('applied');
    });

    it('does not say Reverted when the session is replaced during the undo', async () => {
      await storeTags('one');
      await PubchiController.applyTagSuggestion(TAGS, 0);
      const original = home.spies.getFreshBytes.getMockImplementation()!;
      home.spies.getFreshBytes.mockImplementationOnce(async (url, options) => {
        const bytes = await original(url, options);
        useAuthStore.setState({ session: mockRingSession(capabilities, owner) });
        return bytes!;
      });

      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reconciliation-pending');

      expect(await publicTags()).toHaveLength(1);
      expect(await receipts('tag-applications')).toMatchObject([{ status: 'applied' }]);
      await expect(PubchiController.reconcileTagSuggestion(TAGS, 0)).resolves.toBe('applied');
      await expect(PubchiController.revertTagSuggestion(TAGS, 0)).resolves.toBe('reverted');
      expect(await publicTags()).toEqual([]);
    });

    it('says that the profile changed instead of offering a dead button', async () => {
      await storeTags('one');
      const renamed = buildUser(owner, { name: 'Alice Renamed' });
      await HomeserverService.putBlob({ url: renamed.url, blob: renamed.body });
      const { result } = renderHook(() => useTagSuggestionApplication(TAGS));

      await act(async () => result.current.approve(0));

      expect(result.current.errors[0]).toBe('TARGET_CHANGED');
      expect(result.current.statuses[0]).toBe('proposed');
    });

    it('writes nothing for the next account when the user signs out during the approval', async () => {
      await storeTags('one');
      const create = vi.spyOn(TagController, 'commitCreatePreservingExisting');
      const original = home.spies.request.getMockImplementation()!;
      home.spies.request.mockImplementation(async (params) => {
        await original(params);
        signIn(author);
      });

      await expect(PubchiController.applyTagSuggestion(TAGS, 0)).rejects.toMatchObject({
        code: AuthErrorCode.SESSION_EXPIRED,
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('does not report a missing receipt as an error', async () => {
      await storeTags('one', 'two');
      await storeDraft();
      const logged = vi.spyOn(Logger, 'error');

      await PubchiController.getOrFetchTagSuggestionStatuses(TAGS);
      await PubchiController.getOrFetchDraftPostStatus(DRAFT);
      await PubchiController.applyTagSuggestion(TAGS, 0);

      expect(logged).not.toHaveBeenCalled();
    });
  });

  describe('undo of a tag from an earlier visit', () => {
    async function applied() {
      await storeTags('one');
      await PubchiController.applyTagSuggestion(TAGS, 0);
      const [found] = await PubchiController.discoverTagSuggestions(profileUri);
      return found!.applicationId;
    }

    it('finds a receipt behind many others', async () => {
      const applicationId = await applied();
      const [receipt] = await receipts('tag-applications');
      const uri = buildUri(author, 'user');
      const folder = `pubky://${owner}/priv/app.pubchi/v1/tag-applications/${await sha256Hex(uri)}/`;
      for (let index = 0; index < 60; index += 1) {
        const id = `0${index.toString(16).padStart(63, '0')}`;
        await HomeserverService.request({
          method: HttpMethod.PUT,
          url: `${folder}${id}.json`,
          bodyJson: { ...receipt, application_id: id, target: { ...receipt.target, uri } },
        });
      }

      const found = await PubchiController.discoverTagSuggestions(profileUri);

      expect(found).toMatchObject([{ applicationId, status: 'applied' }]);
    });

    it('records the undo and removes the tag', async () => {
      const applicationId = await applied();

      await expect(PubchiController.revertDiscoveredTagSuggestion(profileUri, applicationId)).resolves.toMatchObject({
        status: 'reverted',
      });

      expect(await publicTags()).toEqual([]);
      expect(await receipts('tag-applications')).toMatchObject([{ status: 'reverted' }]);
    });

    it('finishes the undo when the panel closes halfway', async () => {
      const applicationId = await applied();
      const original = home.spies.getFreshBytes.getMockImplementation()!;
      const { result, unmount } = renderHook(() => useDiscoveredTagSuggestions(owner, profileUri, true));
      await waitFor(() => expect(result.current.suggestions).toHaveLength(1));
      let started!: () => void;
      const reached = new Promise<void>((resolve) => (started = resolve));
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      home.spies.getFreshBytes.mockImplementation(async (url, options) => {
        started();
        await held;
        return original(url, options);
      });

      const undo = result.current.revert(applicationId);
      await reached;
      unmount();
      release();
      await undo;

      expect(await publicTags()).toEqual([]);
      expect(await receipts('tag-applications')).toMatchObject([{ status: 'reverted' }]);
    });

    it('leaves the receipt alone when nothing was removed', async () => {
      const applicationId = await applied();
      vi.spyOn(TagController, 'commitDeleteIfUnchanged').mockResolvedValue(false);

      await expect(PubchiController.revertDiscoveredTagSuggestion(profileUri, applicationId)).resolves.toBeUndefined();

      expect(await receipts('tag-applications')).toMatchObject([{ status: 'applied' }]);
    });
  });

  describe('draft posts', () => {
    it('publishes once, then removes the post and every tag it created', async () => {
      await storeDraft({ content: 'Hello #lightning', tags: ['alpha'] });

      await expect(PubchiController.applyDraftPost(DRAFT)).resolves.toBe('applied');
      expect(await publicPosts()).toHaveLength(1);
      expect(await publicTags()).toHaveLength(2);
      expect((await draftRecord()).published_tags?.map(({ label }) => label)).toEqual(['alpha', 'lightning']);

      await expect(PubchiController.revertDraftPost(DRAFT)).resolves.toBe('reverted');
      expect(await publicPosts()).toEqual([]);
      expect(await publicTags()).toEqual([]);
      expect(await receipts('draft-posts')).toMatchObject([{ status: 'reverted' }]);
    });

    it('keeps a tag the user added again after publishing', async () => {
      await storeDraft({ tags: ['alpha', 'beta'] });
      await PubchiController.applyDraftPost(DRAFT);
      const { composite_post_id: compositePostId } = await draftRecord();
      const own = TagNormalizer.from({
        taggedKind: TagKind.POST,
        taggedId: compositePostId!,
        label: 'alpha',
        taggerId: owner,
      });
      await HomeserverService.putBlob({ url: own.tagUrl, blob: own.tagBody });

      await expect(PubchiController.revertDraftPost(DRAFT)).resolves.toBe('reverted');

      expect(await publicPosts()).toEqual([]);
      expect(await publicTags()).toEqual([own.tagUrl]);
    });

    it('stays published and revertible when a tag could not be written', async () => {
      await storeDraft({ tags: ['alpha', 'beta'] });
      const beta = failBlobs((url) => url.includes('/tags/'), serverError);
      const { result } = renderHook(() => useDraftPostApplication(DRAFT));

      await act(async () => result.current.approve());

      expect(result.current.status).toBe('applied');
      expect(result.current.error).toBe('TAGS_NOT_ADDED');
      expect(await publicPosts()).toHaveLength(1);
      expect(await receipts('draft-posts')).toMatchObject([{ status: 'applied', post_uri: expect.any(String) }]);
      beta();
      await act(async () => result.current.revert());
      expect(result.current.status).toBe('reverted');
      expect(await publicPosts()).toEqual([]);
    });

    it('loads a parent this browser does not know before replying to it', async () => {
      const parent = buildPost(author, { content: 'Parent' });
      const compositeId = `${author}:${parent.id}`;
      const getOrFetch = vi.spyOn(PostController, 'getOrFetch').mockImplementation(async () => {
        await db.table('post_details').put({
          id: compositeId,
          content: 'Parent',
          kind: 'short',
          indexed_at: Date.now(),
          uri: buildUri(author, 'post', parent.id),
          attachments: null,
        });
        return null;
      });
      await storeDraft({ parent_uri: buildUri(author, 'post', parent.id) });

      await expect(PubchiController.applyDraftPost(DRAFT)).resolves.toBe('applied');

      expect(getOrFetch).toHaveBeenCalledWith({ compositeId });
      const [url] = await publicPosts();
      expect(new TextDecoder().decode(await HomeserverService.getBytes(url!))).toContain(parent.id);
    });

    it.each([
      ['the parent does not exist', () => vi.spyOn(PostController, 'getOrFetch').mockResolvedValue(null)],
      ['the parent cannot be loaded', () => vi.spyOn(PostController, 'getOrFetch').mockRejectedValue(unanswered())],
      [
        'the homeserver refuses the post',
        () => {
          vi.spyOn(PostController, 'getOrFetch').mockResolvedValue(null);
          return vi
            .spyOn(PostController, 'commitCreate')
            .mockRejectedValue(
              Err.auth(AuthErrorCode.FORBIDDEN, 'no', { service: ErrorService.Homeserver, operation: 'test' }),
            );
        },
      ],
    ])('offers Retry and Reject when nothing was published because %s', async (_name, arrange) => {
      arrange();
      await storeDraft({ parent_uri: buildUri(author, 'post', '0033SSE3B1FQ0') });
      const { result } = renderHook(() => useDraftPostApplication(DRAFT));

      await act(async () => result.current.approve());

      expect(result.current.status).toBe('failed');
      expect(result.current.error).toBeDefined();
      expect(await publicPosts()).toEqual([]);
      expect(await receipts('draft-posts')).toMatchObject([{ status: 'failed' }]);
      await act(async () => result.current.reject());
      expect(result.current.status).toBe('rejected');
    });

    it('offers Retry even when the failure cannot be saved to the receipt', async () => {
      vi.spyOn(PostController, 'getOrFetch').mockResolvedValue(null);
      await storeDraft({ parent_uri: buildUri(author, 'post', '0033SSE3B1FQ0') });
      failRequests(({ method }) => method === HttpMethod.PUT, unanswered, 1);

      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toThrow();

      expect((await draftRecord()).status).toBe('failed');
    });

    it.each([unanswered, serverError])('does not guess when the post write has no clear result', async (error) => {
      await storeDraft();
      failBlobs((url) => url.includes('/posts/'), error);

      await expect(PubchiController.applyDraftPost(DRAFT)).resolves.toBe('reconciliation-pending');
      await expect(PubchiController.reconcileDraftPost(DRAFT)).resolves.toBe('reconciliation-pending');
      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toThrow('no longer applicable');
    });

    it('does not say Reverted while the post is still public', async () => {
      await storeDraft();
      await PubchiController.applyDraftPost(DRAFT);
      await db.table('post_details').clear();
      vi.spyOn(PostApplication, 'getOrFetch').mockResolvedValue(null);

      await expect(PubchiController.revertDraftPost(DRAFT)).rejects.toMatchObject({ code: ClientErrorCode.NOT_FOUND });

      expect(await publicPosts()).toHaveLength(1);
      expect((await draftRecord()).status).toBe('reconciliation-pending');
      await expect(PubchiController.reconcileDraftPost(DRAFT)).resolves.toBe('applied');
    });

    it('says Reverted when this browser lost the post and the homeserver has none', async () => {
      await storeDraft();
      await PubchiController.applyDraftPost(DRAFT);
      await db.table('post_details').clear();
      for (const url of await publicPosts()) await HomeserverService.delete(url);
      vi.spyOn(PostApplication, 'getOrFetch').mockResolvedValue(null);

      await expect(PubchiController.revertDraftPost(DRAFT)).resolves.toBe('reverted');
    });

    it.each([unanswered, serverError])('blames the homeserver when only the receipt is lost', async (error) => {
      await storeDraft();
      const { result } = renderHook(() => useDraftPostApplication(DRAFT));
      failRequests(({ method, url }) => method === HttpMethod.PUT && url.includes('/draft-posts/'), error, 1);

      await act(async () => result.current.approve());

      expect(await publicPosts()).toHaveLength(1);
      expect(result.current.status).toBe('reconciliation-pending');
      expect(result.current.error).toBe('HOMESERVER_UNAVAILABLE');
    });

    it('reports a post the user deleted as reverted, not as one to publish again', async () => {
      await storeDraft();
      const restore = failRequests(
        ({ method, url }) => method === HttpMethod.PUT && url.includes('/draft-posts/'),
        serverError,
        1,
      );
      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toThrow();
      restore();
      await PostController.commitDelete({ compositePostId: (await draftRecord()).composite_post_id! });

      await expect(PubchiController.reconcileDraftPost(DRAFT)).resolves.toBe('reverted');
      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toThrow('no longer applicable');
      expect(await publicPosts()).toEqual([]);
    });

    it('says that a draft expired instead of offering a dead button', async () => {
      await storeDraft({}, Date.now() - 601_000);
      const { result } = renderHook(() => useDraftPostApplication(DRAFT));

      await act(async () => result.current.approve());

      expect(result.current.error).toBe('PROPOSAL_EXPIRED');
      expect(result.current.status).toBe('proposed');
      expect(await publicPosts()).toEqual([]);
    });

    it('publishes nothing for the next account when the user signs out during the approval', async () => {
      await storeDraft();
      const create = vi.spyOn(PostController, 'commitCreate');
      const original = home.spies.request.getMockImplementation()!;
      home.spies.request.mockImplementation(async (params) => {
        await original(params);
        signIn(author);
      });

      await expect(PubchiController.applyDraftPost(DRAFT)).rejects.toMatchObject({
        code: AuthErrorCode.SESSION_EXPIRED,
      });
      expect(create).not.toHaveBeenCalled();
    });
  });

  it('finds the newest proactive suggestions behind older files', async () => {
    const day = 24 * 60 * 60;
    const now = Math.floor(Date.UTC(2026, 11, 22, 12) / 1000);
    const ids = Array.from({ length: 12 }, (_, age) => `what-i-missed-202612${22 - age}`);
    for (const [age, id] of ids.entries()) {
      await HomeserverService.request({
        method: HttpMethod.PUT,
        url: `pubky://${owner}/priv/app.pubchi/v1/suggestions/${id}.json`,
        bodyJson: {
          schema: 'pubchi-suggestion',
          version: 1,
          bot,
          owner,
          updated_at: now - age * day,
          suggestion_id: id,
          kind: 'what-i-missed',
          title: 'Title',
          summary: 'Summary',
          source_uris: [profileUri],
          run_id: 'run-1',
          expires_at: now - age * day + 7 * day,
        },
      });
    }

    const listed = await PubchiApplication.listProactiveSuggestions(owner, now);

    expect(listed.map((item) => item.suggestion_id)).toEqual(ids.slice(0, 7).reverse());
  });

  describe('feeds', () => {
    const feedParams = {
      name: 'Bitcoin',
      icon: 'Activity',
      tags: ['bitcoin'],
      domain_tags: [],
      reach: 'all' as const,
      sort: 'recent' as const,
      content: null,
      layout: 'columns' as const,
    };
    const proposal = asOpaque<FeedProposalV2>({ schema: 'pubchi-feed-proposal', version: 2, owner, bot });
    const feedRecords = () => listFiles('/priv/app.pubchi/v1/feeds/');

    it('saves a proposed feed with its Pubchi record, and moves the record when the feed changes', async () => {
      const created = await PubchiController.commitApplyFeed({ params: feedParams, proposal });
      expect(created.provenanceSaved).toBe(true);
      expect(await feedRecords()).toEqual([`pubky://${owner}/priv/app.pubchi/v1/feeds/${created.feed!.id}.json`]);

      const updated = await PubchiController.commitApplyFeed({
        params: { ...feedParams, tags: ['lightning'] },
        existingFeedId: created.feed!.id,
        proposal,
      });

      expect(updated.feed!.id).not.toBe(created.feed!.id);
      expect(await feedRecords()).toEqual([`pubky://${owner}/priv/app.pubchi/v1/feeds/${updated.feed!.id}.json`]);
      expect(await listFiles('/priv/social/v1/feeds/')).toHaveLength(1);
    });

    it('keeps no Pubchi record for a feed built by hand', async () => {
      const { feed, provenanceSaved } = await PubchiController.commitApplyFeed({ params: feedParams });

      expect(feed).toMatchObject({ name: 'Bitcoin' });
      expect(provenanceSaved).toBe(true);
      expect(await feedRecords()).toEqual([]);
    });

    it('says when the feed was saved but its record was not', async () => {
      failRequests(({ method, url }) => method === HttpMethod.PUT && url.includes('/app.pubchi/'), serverError);

      const { feed, provenanceSaved } = await PubchiController.commitApplyFeed({ params: feedParams, proposal });

      expect(feed).not.toBeNull();
      expect(provenanceSaved).toBe(false);
    });

    it('refuses a proposal made for another account before saving anything', async () => {
      const foreign = asOpaque<FeedProposalV2>({ ...proposal, owner: author });

      await expect(PubchiController.commitApplyFeed({ params: feedParams, proposal: foreign })).rejects.toMatchObject({
        code: AuthErrorCode.FORBIDDEN,
      });
      expect(await listFiles('/priv/social/v1/feeds/')).toEqual([]);
    });
  });

  it('leaves a tag that existed before the approval in place', async () => {
    await storeTags('one');
    const own = buildTag(owner, profileUri, 'one');
    await HomeserverService.putBlob({ url: own.url, blob: own.body });

    await expect(PubchiController.applyTagSuggestion(TAGS, 0)).resolves.toBe('superseded');
    await expect(PubchiController.revertTagSuggestion(TAGS, 0)).rejects.toThrow('cannot be reverted');
    expect(await publicTags()).toEqual([own.url]);
  });
});
