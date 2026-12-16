import { buildPost, buildUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getModerationDecisionsUrl } from '@/config/moderation';
import { Logger } from '@/libs/logger/logger';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { asOpaque } from '@/test-utils/type-assertions';
import { DECISIONS_PATH, ModerationDecisionService } from './moderation-decision';
import wire from './moderation-decision.wire.fixture.json';

vi.mock('@/config/moderation', () => ({ getModerationDecisionsUrl: vi.fn() }));
vi.mock('@/services/homeserver/homeserver', () => ({ HomeserverService: { createCustomPop: vi.fn() } }));

const mockFetch = vi.fn();
const ORIGIN = 'https://moderation.example';
const ALICE = fakeOwner(1);
const GENERATION = 'gen-alice-1';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });

describe('ModerationDecisionService.fetchDecisions', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', asOpaque<typeof fetch>(mockFetch));
    vi.mocked(getModerationDecisionsUrl).mockReturnValue(ORIGIN);
    vi.mocked(HomeserverService.createCustomPop).mockResolvedValue({ grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff' });
    warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('signs exactly the data the moderation service requires, fenced to pubky/generation, without ambient credentials', async () => {
    mockFetch.mockResolvedValue(json({ decisions: [], next_cursor: null }));

    await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(DECISIONS_PATH).toBe('/v1/decisions');
    // The service (pubky-moderation `decisions::auth::expected_data`) accepts nothing else for an unpaged read.
    expect(HomeserverService.createCustomPop).toHaveBeenCalledWith(
      {
        aud: 'pubky-moderation',
        method: 'GET',
        path: '/v1/decisions',
      },
      { pubky: ALICE, generation: GENERATION },
    );
    expect(mockFetch).toHaveBeenCalledWith(
      new URL(`${ORIGIN}/v1/decisions`),
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Pubky-Pop grant=aaa.bbb.ccc, pop=ddd.eee.fff' },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('joins the path to an origin that has a trailing slash', async () => {
    vi.mocked(getModerationDecisionsUrl).mockReturnValue(`${ORIGIN}/`);
    mockFetch.mockResolvedValue(json({ decisions: [], next_cursor: null }));

    await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(mockFetch).toHaveBeenCalledWith(new URL(`${ORIGIN}/v1/decisions`), expect.anything());
  });

  it('reads every statement the service sent, including paginated DecisionPage responses', async () => {
    mockFetch.mockResolvedValue(
      json({
        decisions: [wire.content_visibility_restricted, wire.content_removed, wire.account_disabled],
        next_cursor: '1762419600000000.8c1f8c1f8c1f8c1f8c1f8c1f8c1f8c1f',
      }),
    );

    const result = await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.decisions.map((decision) => decision?.restriction)).toEqual([
      'content_visibility_restricted',
      'content_removed',
      'account_disabled',
    ]);
    expect(result.decisions[0]).toEqual({
      id: wire.content_visibility_restricted.id,
      restriction: 'content_visibility_restricted',
      targetUri: wire.content_visibility_restricted.target_uri,
      territorialScope: 'Everywhere pubky.app is offered',
      endsAt: null,
      decidedAt: wire.content_visibility_restricted.decided_at,
      basis: 'own_initiative',
      facts: wire.content_visibility_restricted.facts,
      automatedDetection: true,
      automatedDecision: true,
      automatedMeans: wire.content_visibility_restricted.automated_means,
      ground: 'terms',
      groundReference: wire.content_visibility_restricted.ground_reference,
      explanation: wire.content_visibility_restricted.explanation,
    });
    expect(result.decisions[2]).toMatchObject({ restriction: 'account_disabled', targetUri: null });
  });

  it('parses social v1 post version, v1 reference, first-strike child exploitation, and notice payloads', async () => {
    const author = fakeOwner(1);
    const v1Post = buildPost(author, { kind: 'note', content: 'flagged' });
    const v1Ref = buildUri(author, 'post', v1Post.id);
    const firstStrikeBan = {
      ...wire.account_disabled,
      id: '11111111-1111-8111-8111-111111111111',
      facts:
        'The account reached the limit that the moderation policy sets for child sexual abuse content: a confirmed violation.',
    };
    const illegalRemoval = {
      ...wire.content_removed,
      id: '22222222-2222-8222-8222-222222222222',
      target_uri: v1Post.url,
      ground: 'illegal_content',
      ground_reference: 'Directive 2011/93/EU, Articles 3 to 7 (child sexual abuse offences)',
      explanation:
        'Content that sexually abuses or exploits children is a criminal offence under the laws that implement that Directive, and the Community Guidelines also prohibit content that exploits children.',
    };
    const manualNotice = {
      ...wire.content_visibility_restricted,
      id: '33333333-3333-8333-8333-333333333333',
      target_uri: v1Ref,
      basis: 'notice',
      ends_at: '2026-12-31T23:59:59+00:00',
      automated_detection: false,
      automated_decision: false,
      automated_means: null,
    };

    mockFetch.mockResolvedValue(json({ decisions: [firstStrikeBan, illegalRemoval, manualNotice], next_cursor: null }));

    const result = await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.decisions[0]).toMatchObject({
      restriction: 'account_disabled',
      targetUri: null,
      facts: firstStrikeBan.facts,
    });
    expect(result.decisions[1]).toMatchObject({
      restriction: 'content_removed',
      targetUri: v1Post.url,
      ground: 'illegal_content',
      groundReference: illegalRemoval.ground_reference,
    });
    expect(result.decisions[2]).toMatchObject({
      restriction: 'content_visibility_restricted',
      targetUri: v1Ref,
      basis: 'notice',
      endsAt: '2026-12-31T23:59:59+00:00',
      automatedDetection: false,
      automatedDecision: false,
      automatedMeans: null,
    });
  });

  it('keeps a statement it cannot read or whose fields exceed model.rs bounds as a null entry, in place', async () => {
    const maxTargetUri = `pubky://${ALICE}/pub/${'a'.repeat(2048 - `pubky://${ALICE}/pub/`.length)}`;
    mockFetch.mockResolvedValue(
      json({
        decisions: [
          { ...wire.content_removed, target_uri: maxTargetUri },
          { ...wire.content_removed, id: 'not-a-uuid' },
          { ...wire.content_removed, restriction: 'a_restriction_from_the_future' },
          { ...wire.content_removed, automated_means: null },
          { ...wire.content_removed, automated_detection: false, automated_decision: false },
          { ...wire.content_removed, target_uri: null },
          { ...wire.account_disabled, target_uri: wire.content_removed.target_uri },
          { ...wire.content_removed, facts: '   ' },
          { ...wire.content_removed, ends_at: 'not-a-date' },
          { ...wire.content_removed, target_uri: `${maxTargetUri}x` },
          { ...wire.content_removed, territorial_scope: 'x'.repeat(201) },
          { ...wire.content_removed, facts: 'x'.repeat(2001) },
          { ...wire.content_removed, automated_means: 'x'.repeat(1001) },
          { ...wire.content_removed, ground_reference: 'x'.repeat(501) },
          { ...wire.content_removed, explanation: 'x'.repeat(2001) },
          'nonsense',
          wire.account_disabled,
        ],
      }),
    );

    const result = await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.decisions.map((decision) => decision?.restriction ?? null)).toEqual([
      'content_removed',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      'account_disabled',
    ]);
  });

  it.each([
    ['target_uri', 2048],
    ['territorial_scope', 200],
    ['facts', 2000],
    ['automated_means', 1000],
    ['ground_reference', 500],
    ['explanation', 2000],
  ] as const)(
    'counts Unicode code points for %s (accepting %i code points with non-BMP emoji and rejecting %i + 1)',
    async (field, limit) => {
      const exactLimit = `${'a'.repeat(limit - 1)}👍`;
      const trimmedExactLimit = `  ${exactLimit}  `;
      const oneOverLimit = `${'a'.repeat(limit)}👍`;
      // Sanity check: UTF-16 length exceeds the cap while Unicode scalar count equals it.
      expect(exactLimit.length).toBe(limit + 1);

      mockFetch.mockResolvedValue(
        json({
          decisions: [
            { ...wire.content_removed, [field]: exactLimit },
            { ...wire.content_removed, [field]: trimmedExactLimit },
            { ...wire.content_removed, [field]: oneOverLimit },
          ],
        }),
      );

      const result = await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

      expect(result.status).toBe('ready');
      if (result.status !== 'ready') return;
      expect(result.decisions.map((decision) => decision !== null)).toEqual([true, true, false]);
    },
  );

  it('ignores statements beyond the 100 the service returns per page', async () => {
    mockFetch.mockResolvedValue(json({ decisions: Array.from({ length: 150 }, () => wire.content_removed) }));

    const result = await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(result.status === 'ready' && result.decisions.length).toBe(100);
  });

  it.each([
    { grant: 'not-a-jws', pop: 'ddd.eee.fff' },
    { grant: 'aaa.bbb', pop: 'ddd.eee.fff' },
    { grant: 'aaa..ccc', pop: 'ddd.eee.fff' },
    { grant: 'aaa.bbb.ccc=', pop: 'ddd.eee.fff' },
    { grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff\r\nX-Injected: 1' },
    { grant: 'aaa.bbb.ccc', pop: 'ddd.eee.fff.ggg' },
  ])('refuses malformed compact-JWS credentials %j without calling fetch or logging tokens', async (bad) => {
    vi.mocked(HomeserverService.createCustomPop).mockResolvedValue(bad);

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[ModerationDecisionService:fetchDecisions] malformed credentials');
  });

  it('logs the name of a failure, never the error itself', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch Authorization: Pubky-Pop grant=aaa.bbb.ccc'));

    await ModerationDecisionService.fetchDecisions(ALICE, GENERATION);

    expect(warn).toHaveBeenCalledWith(expect.any(String), { name: 'TypeError' });
  });

  it('is ready and empty for a user with no statements', async () => {
    mockFetch.mockResolvedValue(json({ decisions: [], next_cursor: null }));

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'ready',
      decisions: [],
    });
  });

  it('asks nothing when no moderation service is configured', async () => {
    vi.mocked(getModerationDecisionsUrl).mockReturnValue(undefined);

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(HomeserverService.createCustomPop).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns unavailable without throwing when runtime config lookup throws', async () => {
    vi.mocked(getModerationDecisionsUrl).mockImplementation(() => {
      throw new Error('Runtime config not initialized');
    });

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(HomeserverService.createCustomPop).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[ModerationDecisionService:fetchDecisions] failed', { name: 'Error' });
  });

  it('asks nothing without a grant session to sign with and does not log a second warning', async () => {
    vi.mocked(HomeserverService.createCustomPop).mockResolvedValue(null);

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('is unavailable, not an error, when signing throws unexpectedly', async () => {
    vi.mocked(HomeserverService.createCustomPop).mockRejectedValue(new Error('no signer'));

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 500, 503])('is unavailable for HTTP %i and logs the status', async (status) => {
    mockFetch.mockResolvedValue(
      new Response('no', { status, headers: status === 503 ? { 'retry-after': '1' } : undefined }),
    );

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unexpected status'), { status });
  });

  it.each([
    ['a body without decisions', { items: [] }],
    ['decisions that are not a list', { decisions: 'none' }],
    ['null', null],
    ['an array', []],
  ])('is unavailable for %s', async (_label, body) => {
    mockFetch.mockResolvedValue(json(body));

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable for a body that is not JSON', async () => {
    mockFetch.mockResolvedValue(new Response('<html></html>', { status: 200 }));

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable when the network fails', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(ModerationDecisionService.fetchDecisions(ALICE, GENERATION)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('gives up after eight seconds', async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );

    const pending = ModerationDecisionService.fetchDecisions(ALICE, GENERATION);
    await vi.advanceTimersByTimeAsync(8000);

    await expect(pending).resolves.toEqual({ status: 'unavailable' });
  });
});
