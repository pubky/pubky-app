import {
  type BackfillOutcome,
  type History,
  InvalidQueryError,
  type MoreHint,
  type NexusResponse,
  type SocialIndexer,
  type SocialView,
  UnavailableQueryError,
} from '@synonymdev/pubky-indexer/social';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { INDEXER_PAGE_BACKFILL_BUDGET_MS } from '@/config/indexer';
import type { AppError } from '@/libs/error/error';
import { ClientErrorCode, NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import { NEXUS_LOCAL_INDEX_OPERATION } from '@/libs/observability/sentry.constants';
import { shouldDropAppErrorFromSentry } from '@/libs/observability/sentry.utils';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { IndexerService } from '@/services/indexer/indexer';
import { meansUnreachable, nexusHealth } from '@/services/nexus/nexus.health';
import { nexusRetryPolicy } from '@/services/nexus/nexus.query-client';
import { ReadSourceService } from '@/services/read-source/read-source';
import { indexerStatusOf } from '@/test-utils/indexer';
import { asOpaque } from '@/test-utils/type-assertions';
import {
  buildNexusUrl,
  fetchNexus,
  fetchNexusNoContent,
  getNexusResponseStartedAt,
  queryNexus,
  unavailableCapability,
} from './nexus.utils';

const SOURCES_ENV = 'PUBKY_RUNTIME_INDEXER_SOURCES';

const answer = (json: unknown, more?: MoreHint[]): NexusResponse =>
  more
    ? { status: 200, json, coverage: { kind: 'scope', capability: 'feed.all' }, more }
    : { status: 200, json, coverage: { kind: 'scope', capability: 'feed.all' } };
const notFound = (known: boolean, more?: MoreHint[]): NexusResponse => ({
  status: 404,
  json: { error: 'missing' },
  coverage: known ? { kind: 'exact' } : { kind: 'scope', capability: 'outside.on_demand', note: 'not loaded yet' },
  ...(more ? { more } : {}),
});

/** A post stream page of these keys. */
const page = (keys: string[], more?: MoreHint[]): NexusResponse =>
  answer({ post_keys: keys, last_post_score: keys.length > 0 ? 1 : null }, more);
const olderOf = (author: string): MoreHint => ({ kind: 'backfill', author });
const keysOf = (from: number, count: number) => Array.from({ length: count }, (_, i) => `alice:${from + i}`);
/** Each step asked of the index, as its author and the priority it was asked at. */
const stepsOf = (indexer: ReturnType<typeof fakeIndexer>) =>
  indexer.backfill.mock.calls.map(([author, , , options]) => `${author} ${options?.priority ?? 'foreground'}`);

/** A step that read a page of older history short of the start. */
const STEP: BackfillOutcome = { status: 'ran', complete: false, events: 100, files: 0, posts: 1, sinceMs: 50 };
const COMPLETE: BackfillOutcome = { ...STEP, complete: true, sinceMs: null };

/** A view whose authors' loaded history starts at these times, unknown for anyone else; `members` are in the scope. */
const viewSince = (since: Record<string, number> = {}, members: readonly string[] = []) =>
  asOpaque<SocialView>({
    historyOf: (author: string): History => ({ complete: false, sinceMs: since[author] ?? null, held: false }),
    membershipOf: (user: string) => (members.includes(user) ? 'member' : 'visited'),
  });

function fakeIndexer(...responses: Array<NexusResponse | Error>) {
  const request = vi.fn<SocialIndexer['request']>();
  for (const response of responses) {
    if (response instanceof Error) request.mockRejectedValueOnce(response);
    else request.mockResolvedValueOnce(response);
  }
  const indexer = {
    request,
    ensureUser: vi.fn<SocialIndexer['ensureUser']>().mockResolvedValue(undefined),
    ensurePost: vi.fn<SocialIndexer['ensurePost']>().mockResolvedValue(undefined),
    ensureFile: vi.fn<SocialIndexer['ensureFile']>().mockResolvedValue(undefined),
    backfill: vi.fn<SocialIndexer['backfill']>().mockResolvedValue(STEP),
    view: vi.fn<SocialIndexer['view']>().mockReturnValue(viewSince()),
    status: vi.fn<SocialIndexer['status']>().mockReturnValue(indexerStatusOf({ seed: 'me', asOf: 1 })),
  };
  vi.spyOn(IndexerService, 'current').mockReturnValue(asOpaque<SocialIndexer>(indexer));
  return indexer;
}

let routeCount = 0;
/** A distinct URL per test, so the Nexus transport cache never answers for an earlier test. */
const uniqueUrl = (route: string) => buildNexusUrl(`${route}${route.includes('?') ? '&' : '?'}n=${(routeCount += 1)}`);

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (error: unknown) => error,
  );
}

describe('queryNexus routing by indexer sources', () => {
  let fetch: MockInstance<typeof globalThis.fetch>;

  const useSources = (sources: string) => {
    process.env[SOURCES_ENV] = sources;
    resetRuntimeConfigForTests();
  };

  beforeEach(() => {
    fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(JSON.stringify({ from: 'nexus' })));
  });

  afterEach(() => {
    delete process.env[SOURCES_ENV];
    resetRuntimeConfigForTests();
    vi.restoreAllMocks();
  });

  describe('nexus', () => {
    it('asks Nexus and never the local index', async () => {
      useSources('nexus');
      const current = vi.spyOn(IndexerService, 'current');

      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'nexus' });

      expect(fetch).toHaveBeenCalledOnce();
      expect(current).not.toHaveBeenCalled();
    });
  });

  describe('local', () => {
    beforeEach(() => useSources('local'));

    it('returns the index’s answer with no request to Nexus and no freshness stamp', async () => {
      const indexer = fakeIndexer(answer({ post_keys: ['alice:0033'], last_post_score: 1 }));
      const body = JSON.stringify({ post_ids: ['alice:0033'] });
      const url = uniqueUrl('stream/posts/by_ids');

      const data = await queryNexus<object>({ url, method: HttpMethod.POST, body });

      expect(data).toEqual({ post_keys: ['alice:0033'], last_post_score: 1 });
      expect(getNexusResponseStartedAt(data)).toBeUndefined();
      expect(indexer.request).toHaveBeenCalledExactlyOnceWith({ url, method: 'POST', body });
      expect(fetch).not.toHaveBeenCalled();
    });

    it('raises the Nexus 404 for a post the index proves absent, at once and kept out of Sentry', async () => {
      const indexer = fakeIndexer(notFound(true));
      const url = uniqueUrl('post/alice/0033');

      const error = await rejection(queryNexus({ url }));

      expect(error).toMatchObject({
        service: ErrorService.Nexus,
        operation: NEXUS_LOCAL_INDEX_OPERATION,
        code: ClientErrorCode.NOT_FOUND,
        context: { endpoint: url, statusCode: 404 },
      });
      expect(shouldDropAppErrorFromSentry(asOpaque<AppError>(error))).toBe(true);
      expect(indexer.request).toHaveBeenCalledOnce();
      expect(fetch).not.toHaveBeenCalled();
    });

    it('raises a non-retryable 422, kept out of Sentry, for a read the index cannot serve', async () => {
      fakeIndexer(new UnavailableQueryError('stream/posts/keys', 'feed.wot', 'reaches past the crawled hops'));

      const error = await rejection(queryNexus({ url: uniqueUrl('stream/posts/keys?source=wot') }));

      expect(error).toMatchObject({ code: ClientErrorCode.UNPROCESSABLE, context: { statusCode: 422 } });
      expect(unavailableCapability(error)).toBe('feed.wot');
      expect(nexusRetryPolicy(5).shouldRetry(0, error)).toBe(false);
      expect(shouldDropAppErrorFromSentry(asOpaque<AppError>(error))).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('raises the same 422 while no index runs, signed out', async () => {
      vi.spyOn(IndexerService, 'current').mockReturnValue(null);

      const error = await rejection(queryNexus({ url: uniqueUrl('user/alice/details') }));

      expect(error).toMatchObject({ code: ClientErrorCode.UNPROCESSABLE });
      expect(unavailableCapability(error)).toBe('visitor.network');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('keeps a malformed read reportable', async () => {
      fakeIndexer(new InvalidQueryError('stream/posts/keys', 'limit', 'must be a non-negative integer'));

      const error = await rejection(queryNexus({ url: uniqueUrl('stream/posts/keys?limit=-1') }));

      expect(error).toMatchObject({ code: ClientErrorCode.BAD_REQUEST, context: { statusCode: 400 } });
      expect(unavailableCapability(error)).toBeNull();
      expect(shouldDropAppErrorFromSentry(asOpaque<AppError>(error))).toBe(false);
    });

    it('loads what an unproven 404 names, once, and asks once more', async () => {
      const indexer = fakeIndexer(
        notFound(false, [{ kind: 'post', author: 'alice', postId: '0033' }]),
        answer({ ok: 1 }),
      );

      await expect(queryNexus({ url: uniqueUrl('post/alice/0033') })).resolves.toEqual({ ok: 1 });

      expect(indexer.ensurePost).toHaveBeenCalledExactlyOnceWith('alice', '0033');
      expect(indexer.request).toHaveBeenCalledTimes(2);
    });

    it('stops after the one retry and raises the 404 when the second answer still cannot vouch for it', async () => {
      const hint: MoreHint = { kind: 'user', user: 'bob' };
      const indexer = fakeIndexer(notFound(false, [hint]), notFound(false, [hint]));

      await expect(queryNexus({ url: uniqueUrl('user/bob/details') })).rejects.toMatchObject({
        code: ClientErrorCode.NOT_FOUND,
      });

      expect(indexer.ensureUser).toHaveBeenCalledExactlyOnceWith('bob');
      expect(indexer.request).toHaveBeenCalledTimes(2);
    });

    it('still asks again when loading a hint fails', async () => {
      const indexer = fakeIndexer(notFound(false, [{ kind: 'user', user: 'bob' }]), answer({ ok: 2 }));
      indexer.ensureUser.mockRejectedValueOnce(new Error('homeserver down'));

      await expect(queryNexus({ url: uniqueUrl('user/bob/details') })).resolves.toEqual({ ok: 2 });
    });

    it('extends an answer about one user with the history it names', async () => {
      const indexer = fakeIndexer(answer({ posts: 1 }, [{ kind: 'backfill', author: 'alice' }]), answer({ posts: 9 }));

      await expect(queryNexus({ url: uniqueUrl('user/alice/counts') })).resolves.toEqual({ posts: 9 });

      expect(indexer.backfill).toHaveBeenCalledExactlyOnceWith('alice', 'activity', 1);
    });

    it('answers the /v0 file details from the index, loading the file records it lacks first', async () => {
      const path = '/pub/pubky.app/files/0033';
      const indexer = fakeIndexer(answer([], [{ kind: 'file', author: 'olga', path }]), answer([{ id: '0033' }]));
      const url = buildNexusUrl('files/by_ids', { version: 'v0' });
      const body = JSON.stringify({ uris: [`pubky://olga${path}`] });

      await expect(queryNexus({ url, method: HttpMethod.POST, body })).resolves.toEqual([{ id: '0033' }]);

      expect(indexer.ensureFile).toHaveBeenCalledExactlyOnceWith('olga', path);
      expect(indexer.request).toHaveBeenCalledTimes(2);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('loads the posts a by_ids read lacks, once, and asks once more', async () => {
      const indexer = fakeIndexer(
        answer([], [{ kind: 'post', author: 'olga', postId: '0033' }]),
        answer([{ id: 'olga:0033' }]),
      );
      const body = JSON.stringify({ post_ids: ['olga:0033'] });

      await expect(
        queryNexus({ url: uniqueUrl('stream/posts/by_ids'), method: HttpMethod.POST, body }),
      ).resolves.toEqual([{ id: 'olga:0033' }]);

      expect(indexer.ensurePost).toHaveBeenCalledExactlyOnceWith('olga', '0033');
      expect(indexer.request).toHaveBeenCalledTimes(2);
    });

    // A card reads its post through by_ids: a settled answer without the post is its not-found state
    it('keeps a by_ids read unsettled until the post it lacks is loaded', async () => {
      const indexer = fakeIndexer(
        answer([], [{ kind: 'post', author: 'olga', postId: '0034' }]),
        answer([{ id: 'olga:0034' }]),
      );
      const load = Promise.withResolvers<void>();
      indexer.ensurePost.mockReturnValueOnce(load.promise);
      const body = JSON.stringify({ post_ids: ['olga:0034'] });
      let settled = false;

      const read = queryNexus({ url: uniqueUrl('stream/posts/by_ids'), method: HttpMethod.POST, body }).finally(() => {
        settled = true;
      });
      await vi.waitFor(() => expect(indexer.ensurePost).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(settled).toBe(false);

      load.resolve();
      await expect(read).resolves.toEqual([{ id: 'olga:0034' }]);
    });

    it('answers a by_ids read at once without a post the index proves absent', async () => {
      const indexer = fakeIndexer(answer([]));
      const body = JSON.stringify({ post_ids: ['olga:0035'] });

      await expect(
        queryNexus({ url: uniqueUrl('stream/posts/by_ids'), method: HttpMethod.POST, body }),
      ).resolves.toEqual([]);

      expect(indexer.ensurePost).not.toHaveBeenCalled();
      expect(indexer.request).toHaveBeenCalledOnce();
    });

    it('loads the author of a stream the index has not loaded, and asks once more', async () => {
      const indexer = fakeIndexer(
        answer({ post_keys: [] }, [{ kind: 'user', user: 'olga' }]),
        answer({ post_keys: ['olga:1'] }),
      );

      await expect(queryNexus({ url: uniqueUrl('stream/posts/keys?source=author&author_id=olga') })).resolves.toEqual({
        post_keys: ['olga:1'],
      });

      expect(indexer.ensureUser).toHaveBeenCalledExactlyOnceWith('olga');
    });

    describe('a post stream page', () => {
      const AUTHOR_PAGE = 'stream/posts/keys?source=author&author_id=alice&limit=3&start=100';

      it('loads older history into a short page, round after round, until it is full', async () => {
        const indexer = fakeIndexer(
          page(keysOf(0, 1), [olderOf('alice')]),
          page(keysOf(0, 2), [olderOf('alice')]),
          page(keysOf(0, 3), [olderOf('alice')]),
        );

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 3) });

        // The full page still names history, for the page after it: that step goes in the background.
        expect(stepsOf(indexer)).toEqual(['alice foreground', 'alice foreground', 'alice background']);
        expect(indexer.backfill).toHaveBeenNthCalledWith(1, 'alice', 'activity', 1, {
          force: true,
          priority: 'foreground',
        });
        expect(indexer.request).toHaveBeenCalledTimes(3);
      });

      it('serves a full page at once, reading ahead in the background the history it names', async () => {
        const indexer = fakeIndexer(page(keysOf(0, 3), [olderOf('alice'), olderOf('bob')]));
        // Steps that never settle: the page must not wait for them.
        indexer.backfill.mockReturnValue(new Promise<BackfillOutcome>(() => undefined));

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 3) });

        expect(indexer.backfill).toHaveBeenCalledWith('alice', 'activity', 1, { force: true, priority: 'background' });
        expect(stepsOf(indexer)).toEqual(['alice background', 'bob background']);
        expect(indexer.request).toHaveBeenCalledOnce();
      });

      it('serves a full page that names no history without a step', async () => {
        const indexer = fakeIndexer(page(keysOf(0, 3)));

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 3) });

        expect(indexer.backfill).not.toHaveBeenCalled();
        expect(indexer.request).toHaveBeenCalledOnce();
      });

      it('ends at a short page once a step reaches the start of the history', async () => {
        const indexer = fakeIndexer(page(keysOf(0, 1), [olderOf('alice')]), page(keysOf(0, 2), [olderOf('alice')]));
        indexer.backfill.mockResolvedValueOnce(COMPLETE);

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 2) });

        expect(indexer.backfill).toHaveBeenCalledOnce();
        expect(indexer.request).toHaveBeenCalledTimes(2);
      });

      it('ends at a short page the index names no older history for', async () => {
        const indexer = fakeIndexer(page(keysOf(0, 1), [olderOf('alice')]), page(keysOf(0, 2)));

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 2) });

        expect(indexer.backfill).toHaveBeenCalledOnce();
        expect(indexer.request).toHaveBeenCalledTimes(2);
      });

      it('keeps stepping through rounds that add no post while the history moves back', async () => {
        const short = page(keysOf(0, 1), [olderOf('alice')]);
        const indexer = fakeIndexer(short, short, short, short, page(keysOf(0, 3)));

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 3) });

        expect(indexer.backfill).toHaveBeenCalledTimes(4);
        expect(indexer.request).toHaveBeenCalledTimes(5);
      });

      it('keeps stepping while steps fetch the files of older posts already known, reading no events', async () => {
        const short = page(keysOf(0, 1), [olderOf('alice')]);
        const indexer = fakeIndexer(short, short, page(keysOf(0, 3)));
        indexer.backfill.mockResolvedValue({ ...STEP, events: 0, files: 10 });

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 3) });

        expect(indexer.backfill).toHaveBeenCalledTimes(2);
        expect(indexer.request).toHaveBeenCalledTimes(3);
      });

      it('ends without asking again when every step of a round fails or is skipped', async () => {
        const indexer = fakeIndexer(page(keysOf(0, 1), [olderOf('alice'), olderOf('bob')]));
        indexer.backfill.mockRejectedValueOnce(new Error('homeserver down'));
        indexer.backfill.mockResolvedValueOnce({ ...STEP, status: 'skipped', events: 0, posts: 0 });

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 1) });

        expect(indexer.backfill).toHaveBeenCalledTimes(2);
        expect(indexer.request).toHaveBeenCalledOnce();
      });

      it('steps no further for an author whose step failed, and goes on with the others', async () => {
        const both = [olderOf('ann'), olderOf('ben')];
        const indexer = fakeIndexer(page([], both), page(['ben:1'], both), page(['ben:1', 'ben:2', 'ben:3'], both));
        indexer.backfill.mockImplementation(async (author) => {
          if (author === 'ann') throw new Error('homeserver down');
          return STEP;
        });

        await queryNexus({ url: uniqueUrl('stream/posts/keys?source=following&observer_id=me&limit=3&start=900') });

        // The full page reads ahead for ben alone: ann's failed step ended her part in this read.
        expect(stepsOf(indexer)).toEqual(['ann foreground', 'ben foreground', 'ben foreground', 'ben background']);
        expect(indexer.request).toHaveBeenCalledTimes(3);
      });

      it('stops after 20 rounds, a safety net for steps that never end the extension', async () => {
        const short = page(keysOf(0, 1), [olderOf('alice')]);
        const indexer = fakeIndexer(...Array.from({ length: 21 }, () => short), page(keysOf(0, 3)));

        await expect(queryNexus({ url: uniqueUrl(AUTHOR_PAGE) })).resolves.toMatchObject({ post_keys: keysOf(0, 1) });

        expect(indexer.backfill).toHaveBeenCalledTimes(20);
        expect(indexer.request).toHaveBeenCalledTimes(21);
      });

      it('serves the page as it stands once its steps outlast the budget, which ends the scroll at that page', async () => {
        vi.useFakeTimers();
        try {
          const indexer = fakeIndexer(page(keysOf(0, 1), [olderOf('alice')]), page(keysOf(0, 2), [olderOf('alice')]));
          // A step that never settles, as on a homeserver that holds the request open.
          indexer.backfill.mockReturnValue(new Promise<BackfillOutcome>(() => undefined));

          const served = queryNexus({ url: uniqueUrl(AUTHOR_PAGE) });
          await vi.advanceTimersByTimeAsync(INDEXER_PAGE_BACKFILL_BUDGET_MS);

          // The index is asked once more for what landed meanwhile; the short page reads as the end, with Load older.
          await expect(Promise.race([served, Promise.resolve('waiting')])).resolves.toMatchObject({
            post_keys: keysOf(0, 2),
          });
          expect(indexer.backfill).toHaveBeenCalledOnce();
          expect(indexer.request).toHaveBeenCalledTimes(2);
        } finally {
          vi.useRealTimers();
        }
      });

      it('starts no round of steps once the budget is spent, serving the page as it stands', async () => {
        vi.useFakeTimers();
        try {
          const short = page(keysOf(0, 1), [olderOf('alice')]);
          const indexer = fakeIndexer();
          // The read after the first round answers only as the budget runs out.
          indexer.request
            .mockResolvedValueOnce(short)
            .mockImplementationOnce(
              () => new Promise((resolve) => setTimeout(() => resolve(short), INDEXER_PAGE_BACKFILL_BUDGET_MS)),
            )
            .mockResolvedValueOnce(page(keysOf(0, 3)));

          const served = queryNexus({ url: uniqueUrl(AUTHOR_PAGE) });
          await vi.advanceTimersByTimeAsync(INDEXER_PAGE_BACKFILL_BUDGET_MS);

          await expect(served).resolves.toMatchObject({ post_keys: keysOf(0, 1) });
          expect(indexer.backfill).toHaveBeenCalledOnce();
          expect(indexer.request).toHaveBeenCalledTimes(2);
        } finally {
          vi.useRealTimers();
        }
      });

      it('leaves a member’s older posts to the first read while it runs, and steps back anyone else', async () => {
        const both = [olderOf('ann'), olderOf('olga')];
        const indexer = fakeIndexer(page(['ann:1'], both), page(['ann:1', 'olga:1'], both), page(['ann:1', 'olga:1']));
        indexer.view.mockReturnValue(viewSince({}, ['ann']));
        indexer.status.mockReturnValue(indexerStatusOf({ seed: 'me', firstSyncPending: true, asOf: null }));

        await queryNexus({ url: uniqueUrl('stream/posts/keys?source=following&observer_id=me&limit=3&start=900') });

        expect(indexer.backfill.mock.calls.map(([author]) => author)).toEqual(['olga', 'olga']);
      });

      it('never extends a head poll, even when its answer names older history', async () => {
        const indexer = fakeIndexer(page([], [olderOf('alice')]));

        await queryNexus({ url: uniqueUrl('stream/posts/keys?source=author&author_id=alice&limit=3&end=100') });

        expect(indexer.backfill).not.toHaveBeenCalled();
        expect(indexer.request).toHaveBeenCalledOnce();
      });
    });

    it('sends no ingest anywhere', async () => {
      await fetchNexusNoContent({ url: uniqueUrl('ingest/alice'), method: HttpMethod.PUT });

      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('local,nexus', () => {
    beforeEach(() => useSources('local,nexus'));

    it('returns the index’s answer without asking Nexus', async () => {
      fakeIndexer(answer({ from: 'index' }));

      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'index' });
      expect(fetch).not.toHaveBeenCalled();
    });

    it('asks Nexus for a read the index cannot serve', async () => {
      fakeIndexer(new UnavailableQueryError('tags/hot', 'unserved', 'needs the global ranking'));

      await expect(queryNexus({ url: uniqueUrl('tags/hot?reach=all') })).resolves.toEqual({ from: 'nexus' });
      expect(fetch).toHaveBeenCalledOnce();
    });

    it('asks Nexus for a 404 the index cannot vouch for, after its one retry', async () => {
      const hint: MoreHint = { kind: 'user', user: 'carol' };
      fakeIndexer(notFound(false, [hint]), notFound(false, [hint]));

      await expect(queryNexus({ url: uniqueUrl('user/carol/details') })).resolves.toEqual({ from: 'nexus' });
      expect(fetch).toHaveBeenCalledOnce();
    });

    it('raises a proven 404 without asking Nexus', async () => {
      fakeIndexer(notFound(true));

      await expect(queryNexus({ url: uniqueUrl('post/alice/0034') })).rejects.toMatchObject({
        code: ClientErrorCode.NOT_FOUND,
      });
      expect(fetch).not.toHaveBeenCalled();
    });

    it('still sends the ingest to Nexus', async () => {
      await fetchNexusNoContent({ url: uniqueUrl('ingest/alice'), method: HttpMethod.PUT });

      expect(fetch).toHaveBeenCalledOnce();
    });
  });

  describe('nexus,local', () => {
    const ALICE = 'alice-pubky' as Pubky;

    const turnNexusUnreachable = async () => {
      for (let i = 0; i < 3; i += 1) {
        nexusHealth.observe(
          Promise.reject(
            Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Failed to fetch', {
              service: ErrorService.Nexus,
              operation: 'test',
            }),
          ),
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    };

    beforeEach(() => {
      useSources('nexus,local');
      localStorage.clear();
      ReadSourceService.reset();
      nexusHealth.reset();
      ReadSourceService.setOwner(ALICE);
    });

    afterEach(async () => {
      await ReadSourceService.settled();
      ReadSourceService.reset();
      nexusHealth.reset();
      localStorage.clear();
    });

    it('asks Nexus and never the local index by default', async () => {
      const current = vi.spyOn(IndexerService, 'current');

      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'nexus' });

      expect(fetch).toHaveBeenCalledOnce();
      expect(current).not.toHaveBeenCalled();
    });

    it('asks the local index alone once the user turns Nexus off, and sends Nexus nothing', async () => {
      ReadSourceService.setUseNexus(false);
      fakeIndexer(answer({ from: 'index' }), new UnavailableQueryError('tags/hot', 'unserved', 'needs the ranking'));

      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'index' });
      await expect(queryNexus({ url: uniqueUrl('tags/hot?reach=all') })).rejects.toMatchObject({
        code: ClientErrorCode.UNPROCESSABLE,
      });
      await fetchNexusNoContent({ url: uniqueUrl('ingest/alice'), method: HttpMethod.PUT });

      expect(fetch).not.toHaveBeenCalled();
    });

    it('keeps asking Nexus while it is unreachable until the user accepts the failover', async () => {
      const indexer = fakeIndexer(answer({ from: 'index' }));
      await turnNexusUnreachable();

      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'nexus' });
      expect(indexer.request).not.toHaveBeenCalled();

      ReadSourceService.answerFailover(true);
      await expect(queryNexus({ url: uniqueUrl('user/alice/details') })).resolves.toEqual({ from: 'index' });
      expect(fetch).toHaveBeenCalledOnce();
    });

    it('counts its calls toward whether Nexus answers, a 404 never', async () => {
      fetch.mockImplementation(async () => new Response('missing', { status: 404 }));
      for (let i = 0; i < 4; i += 1) {
        await expect(queryNexus({ url: uniqueUrl('user/carol/details'), notFoundRetries: 0 })).rejects.toMatchObject({
          code: ClientErrorCode.NOT_FOUND,
        });
      }
      expect(nexusHealth.reachable()).toBe(true);

      // A 500 is never retried, so each call fails at once.
      fetch.mockImplementation(async () => new Response('down', { status: 500 }));
      for (let i = 0; i < 3; i += 1) {
        await expect(queryNexus({ url: uniqueUrl('user/carol/details') })).rejects.toMatchObject({
          context: { statusCode: 500 },
        });
      }
      expect(nexusHealth.reachable()).toBe(false);
    });

    it('ends a request Nexus does not answer at its timeout, as Nexus not answering', async () => {
      const timeouts: AbortController[] = [];
      vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
        const controller = new AbortController();
        timeouts.push(controller);
        return controller.signal;
      });
      fetch.mockImplementation(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (!signal) throw new Error('sent without a timeout');
            signal.addEventListener('abort', () => reject(signal.reason));
          }),
      );

      for (let i = 0; i < 3; i += 1) {
        const outcome = fetchNexus({ url: uniqueUrl('user/carol/details') }).catch((error: unknown) => error);
        await vi.waitFor(() => expect(timeouts).toHaveLength(i + 1));
        timeouts[i].abort(new DOMException('The operation timed out.', 'TimeoutError'));
        expect(meansUnreachable(await outcome)).toBe(true);
      }
    });
  });
});
