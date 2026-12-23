import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import { PinakesStatus, type TPinakesCard } from '@/services/pinakes/pinakes.types';
import { PINAKES_RESOLVE_DEBOUNCE_MS, usePinakesCard } from './usePinakesCard';

const mocks = vi.hoisted(() => ({
  configured: true,
  fetchCardByUri: vi.fn(),
  resolveCard: vi.fn(),
  subscribeResolveOnView: vi.fn(),
}));

vi.mock('@/config/pinakes', () => ({ isPinakesConfigured: () => mocks.configured }));
vi.mock('@/controllers/pinakes/pinakes', () => ({
  PinakesController: {
    fetchCardByUri: mocks.fetchCardByUri,
    resolveCard: mocks.resolveCard,
    subscribeResolveOnView: mocks.subscribeResolveOnView,
    holdCalendarLinks: () => ({ pick: () => [], subscribe: () => () => {} }),
  },
}));

describe('usePinakesCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.configured = true;
  });

  it('reads the card for the link', async () => {
    mocks.fetchCardByUri.mockResolvedValue(videoFixture);

    const { result } = renderHook(() => usePinakesCard(videoFixture.uri));

    await waitFor(() => expect(result.current.data).toEqual(videoFixture));
    expect(mocks.fetchCardByUri).toHaveBeenCalledWith({ uri: videoFixture.uri });
  });

  it('answers no card for a link Pinakes does not know', async () => {
    mocks.fetchCardByUri.mockResolvedValue(null);

    const { result } = renderHook(() => usePinakesCard('https://example.com/unknown'));

    await waitFor(() => expect(result.current).toEqual({ data: null, isLoading: false, isError: false }));
  });

  it('makes no request when Pinakes is not configured', () => {
    mocks.configured = false;

    const { result } = renderHook(() => usePinakesCard(videoFixture.uri));

    expect(result.current).toEqual({ data: null, isLoading: false, isError: false });
    expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
  });

  it('makes no request without a link', () => {
    const { result } = renderHook(() => usePinakesCard(null));

    expect(result.current.data).toBeNull();
    expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
  });

  it.each([
    ['a post', `/post/${fakeOwner(2)}/00357R34CQ8Q0`],
    ['a profile', `/profile/${fakeOwner(2)}`],
  ])('neither reads nor asks Pinakes for a link to %s on the host the app runs on', async (_, path) => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => usePinakesCard(`${window.location.origin}${path}`, { resolve: true }));
      await act(() => vi.advanceTimersByTimeAsync(PINAKES_RESOLVE_DEBOUNCE_MS * 2));

      expect(result.current).toEqual({ data: null, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
      expect(mocks.resolveCard).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('recheck', () => {
    let n = 0;
    let URI = '';

    beforeEach(() => {
      n += 1;
      // A link's schedule is once per page load: each test its own link.
      URI = `https://www.fedlex.admin.ch/eli/cc/2022/${n}/de`;
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it('reads a link Pinakes did not know again, past the cache, and shows the card once it is read', async () => {
      // A mocked Pinakes that reads the link six seconds after it was published.
      mocks.fetchCardByUri.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(videoFixture);

      const { result } = renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      await advance(0);
      expect(result.current).toEqual({ data: null, isLoading: false, isError: false });

      await advance(2_000);
      expect(mocks.fetchCardByUri).toHaveBeenLastCalledWith({ uri: URI, fresh: true });
      // Still no card: the link's own preview stays, never a loading state in between.
      expect(result.current).toEqual({ data: null, isLoading: false, isError: false });

      await advance(4_000);
      expect(result.current.data).toEqual(videoFixture);
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(3);

      await advance(60_000);
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(3);
    });

    it('waits 2, 4, 8, 16 then 30 s between re-reads and stops after about two minutes', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);

      renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      await advance(0);
      const calls = () => mocks.fetchCardByUri.mock.calls.length;
      await advance(1_999);
      expect(calls()).toBe(1);
      await advance(1);
      expect(calls()).toBe(2);
      for (const delay of [4_000, 8_000, 16_000]) await advance(delay);
      expect(calls()).toBe(5);
      for (const delay of [30_000, 30_000, 30_000, 30_000, 60_000]) await advance(delay);
      expect(calls()).toBe(8);
    });

    it('pauses while the card is off screen and goes on when it is back', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);

      const { rerender } = renderHook(({ active }) => usePinakesCard(URI, { recheck: active, recent: true }), {
        initialProps: { active: false },
      });
      await advance(30_000);
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);

      rerender({ active: true });
      await advance(2_000);
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(2);
    });

    it('spreads one schedule per link over two minutes, however many previews show it', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);
      const freshReads = () => mocks.fetchCardByUri.mock.calls.filter(([params]) => params.fresh).length;

      // A post and its repost, mounted together.
      renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      await advance(0);
      const startedAt = Date.now();
      let lastReadAt = startedAt;
      for (let i = 0; i < 300; i++) {
        const before = freshReads();
        await advance(1_000);
        if (freshReads() > before) lastReadAt = Date.now();
      }

      expect(freshReads()).toBe(7);
      expect(lastReadAt - startedAt).toBeGreaterThanOrEqual(60_000);
    });

    it('keeps one schedule for previews of a link mounted a few seconds apart', async () => {
      const freshReadTimes: number[] = [];
      mocks.fetchCardByUri.mockImplementation(async (params: { fresh?: boolean }) => {
        if (params.fresh) freshReadTimes.push(Date.now());
        return null;
      });

      renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      await advance(3_000);
      renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
      for (let i = 0; i < 300; i++) await advance(1_000);

      expect(freshReadTimes.length).toBeLessThanOrEqual(7);
      expect(freshReadTimes.at(-1)! - freshReadTimes[0]).toBeGreaterThanOrEqual(60_000);
    });

    it('reads a link no more than its schedule, however often its preview remounts', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);

      for (let i = 0; i < 3; i++) {
        const { unmount } = renderHook(() => usePinakesCard(URI, { recheck: true, recent: true }));
        for (let s = 0; s < 6; s++) await advance(30_000);
        unmount();
      }

      expect(mocks.fetchCardByUri.mock.calls.filter(([params]) => params.fresh)).toHaveLength(7);
    });

    it('reads a link Pinakes does not know only once in an older post', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);

      renderHook(() => usePinakesCard(URI, { recheck: true }));
      for (let i = 0; i < 6; i++) await advance(30_000);

      expect(mocks.fetchCardByUri.mock.calls).toEqual([[{ uri: URI }]]);
    });

    it('reads a card Pinakes is still reading again, also in an older post', async () => {
      mocks.fetchCardByUri
        .mockResolvedValueOnce({ ...videoFixture, uri: URI, status: PinakesStatus.PENDING })
        .mockResolvedValue({ ...videoFixture, uri: URI });

      const { result } = renderHook(() => usePinakesCard(URI, { recheck: true }));
      await advance(0);
      await advance(2_000);

      expect(mocks.fetchCardByUri).toHaveBeenLastCalledWith({ uri: URI, fresh: true });
      expect(result.current.data).toEqual({ ...videoFixture, uri: URI });
    });

    it('reads a link Pinakes does not know again in an older post once Pinakes was asked to read it', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue({ ...videoFixture, uri: URI, status: PinakesStatus.PENDING });
      // Its resource page had Pinakes read the link, which answered it is reading it.
      const page = renderHook(() => usePinakesCard(URI, { resolve: true }));
      await advance(0);
      await advance(PINAKES_RESOLVE_DEBOUNCE_MS);
      await advance(0);
      page.unmount();

      renderHook(() => usePinakesCard(URI, { recheck: true }));
      await advance(0);
      await advance(2_000);

      expect(mocks.fetchCardByUri).toHaveBeenLastCalledWith({ uri: URI, fresh: true });
    });

    it('stops reading an older post’s link once Pinakes refused the read it was waiting for', async () => {
      let refuse: (card: null) => void = () => {};
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockReturnValue(new Promise((resolve) => (refuse = resolve)));
      // The composer has Pinakes read the link; the published post shows it while that read is in flight.
      renderHook(() => usePinakesCard(URI, { resolve: true }));
      await advance(0);
      await advance(PINAKES_RESOLVE_DEBOUNCE_MS);
      renderHook(() => usePinakesCard(URI, { recheck: true }));
      await advance(0);
      await act(async () => refuse(null));
      for (let i = 0; i < 6; i++) await advance(30_000);

      expect(mocks.fetchCardByUri).not.toHaveBeenCalledWith({ uri: URI, fresh: true });
    });

    it('does not read a known card again', async () => {
      mocks.fetchCardByUri.mockResolvedValue(videoFixture);

      renderHook(() => usePinakesCard(videoFixture.uri, { recheck: true, recent: true }));
      await advance(60_000);

      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolve', () => {
    let n = 0;
    // Each test its own links: a link is resolved once per page load.
    const link = (name: string) => `https://example.com/resolve-${n}-${name}`;

    beforeEach(() => {
      n += 1;
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it('asks Pinakes to read an unknown link once it has stayed, and shows the card it read', async () => {
      const uri = link('a');
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue(videoFixture);

      const { result } = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await advance(0);
      await advance(799);
      expect(mocks.resolveCard).not.toHaveBeenCalled();
      await advance(1);
      await advance(0);

      expect(mocks.resolveCard).toHaveBeenCalledWith({ uri });
      expect(result.current).toEqual({ data: videoFixture, isLoading: false, isError: false });
    });

    it('sends only the link as finally written, and none that was removed before the debounce', async () => {
      const typed = [link('h'), link('ht'), link('http')];
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue(null);

      const { rerender, unmount } = renderHook(({ uri }) => usePinakesCard(uri, { resolve: true }), {
        initialProps: { uri: typed[0] },
      });
      await advance(0);
      await advance(300);
      rerender({ uri: typed[1] });
      await advance(0);
      await advance(300);
      rerender({ uri: typed[2] });
      await advance(0);
      await advance(800);
      expect(mocks.resolveCard.mock.calls).toEqual([[{ uri: typed[2] }]]);

      rerender({ uri: link('removed') });
      await advance(0);
      await advance(300);
      unmount();
      await advance(2_000);
      expect(mocks.resolveCard).toHaveBeenCalledTimes(1);
    });

    it('resolves a link once, however many previews show it', async () => {
      const uri = link('twice');
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue(videoFixture);

      renderHook(() => usePinakesCard(uri, { resolve: true }));
      const second = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await advance(0);
      await advance(800);
      await advance(0);

      expect(mocks.resolveCard).toHaveBeenCalledTimes(1);
      expect(second.result.current.data).toEqual(videoFixture);
    });

    it('does not ask Pinakes to read a link it already knows', async () => {
      mocks.fetchCardByUri.mockResolvedValue(videoFixture);

      renderHook(() => usePinakesCard(link('known'), { resolve: true }));
      await advance(5_000);

      expect(mocks.resolveCard).not.toHaveBeenCalled();
    });

    it('asks again for a link Pinakes refused before (a budget used up)', async () => {
      const uri = link('later');
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValueOnce(null).mockResolvedValueOnce(videoFixture);

      const first = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await advance(0);
      await advance(800);
      await advance(0);
      first.unmount();
      const second = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await advance(0);
      await advance(800);
      await advance(0);

      expect(mocks.resolveCard).toHaveBeenCalledTimes(2);
      expect(second.result.current.data).toEqual(videoFixture);
    });

    it('keeps no card (the link’s own preview) when Pinakes refuses the link', async () => {
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue(null);

      const { result } = renderHook(() => usePinakesCard(link('refused'), { resolve: true }));
      await advance(0);
      await advance(800);

      expect(result.current).toEqual({ data: null, isLoading: false, isError: false });
    });

    it('leaves an unknown link to the resolve when asked to recheck it too, and rechecks a pending card', async () => {
      const unknown = link('recheck-unknown');
      const pending = link('recheck-pending');
      mocks.fetchCardByUri.mockImplementation(async ({ uri }: { uri: string }) =>
        uri === pending ? { ...videoFixture, uri, status: PinakesStatus.PENDING } : null,
      );
      mocks.resolveCard.mockResolvedValue(videoFixture);
      const fresh = (uri: string) =>
        mocks.fetchCardByUri.mock.calls.filter(([params]) => params.uri === uri && params.fresh).length;

      const { result } = renderHook(() => usePinakesCard(unknown, { resolve: true, recheck: true }));
      renderHook(() => usePinakesCard(pending, { resolve: true, recheck: true }));
      await advance(0);
      await advance(800);
      await advance(0);
      expect(result.current.data).toEqual(videoFixture);
      for (const delay of [2_000, 4_000, 8_000]) await advance(delay);

      expect(mocks.resolveCard).toHaveBeenCalledTimes(1);
      expect(fresh(unknown)).toBe(0);
      expect(fresh(pending)).toBeGreaterThan(0);
    });
  });
});

describe('usePinakesCard resolveOnView', () => {
  let n = 0;
  // Each test its own links.
  const link = (name: string) => `https://www.youtube.com/watch?v=view${n}${name}`;
  type Listener = (card: typeof videoFixture | null) => void;
  /** The listeners subscribed, by link, and what was released. */
  const subscribed = new Map<string, Listener>();
  const release = vi.fn();

  beforeEach(() => {
    n += 1;
    vi.clearAllMocks();
    mocks.configured = true;
    subscribed.clear();
    mocks.fetchCardByUri.mockResolvedValue(null);
    mocks.subscribeResolveOnView.mockImplementation(({ uri }: { uri: string }, listener: Listener) => {
      subscribed.set(uri, listener);
      return () => release(uri);
    });
  });

  it('has Pinakes read a link it does not know on view, waiting for it, and shows the card it read', async () => {
    const uri = link('a');

    const { result } = renderHook(() => usePinakesCard(uri, { recheck: true, resolveOnView: true }));

    // The queue, the pause and the attempts are the application's (`subscribeResolveOnView`).
    await waitFor(() => expect(subscribed.has(uri)).toBe(true));
    expect(mocks.subscribeResolveOnView).toHaveBeenCalledWith({ uri, joined: undefined }, expect.any(Function));
    expect(mocks.resolveCard).not.toHaveBeenCalled();
    expect(result.current.isResolving).toBe(true);
    await act(async () => subscribed.get(uri)!(videoFixture));
    expect(result.current).toEqual({ data: videoFixture, isLoading: false, isError: false });
  });

  it('keeps no card once Pinakes answered none, and is no longer resolving', async () => {
    const uri = link('none');

    const { result } = renderHook(() => usePinakesCard(uri, { resolveOnView: true }));
    await waitFor(() => expect(subscribed.has(uri)).toBe(true));
    await act(async () => subscribed.get(uri)!(null));

    expect(result.current).toEqual({ data: null, isLoading: false, isError: false });
  });

  it('releases its ask when the preview is gone (a link typed on, a box scrolled past)', async () => {
    const uri = link('gone');

    const { unmount } = renderHook(() => usePinakesCard(uri, { resolveOnView: true }));
    await waitFor(() => expect(subscribed.has(uri)).toBe(true));
    expect(release).not.toHaveBeenCalled();
    unmount();

    expect(release).toHaveBeenCalledWith(uri);
  });

  it('never asks about a pubky link, a link that is not http(s), nor a link Pinakes knows', async () => {
    mocks.fetchCardByUri.mockImplementation(async ({ uri }: { uri: string }) =>
      uri.includes('known') ? videoFixture : null,
    );

    for (const uri of [
      'pubky://o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo/pub/pubky.app/posts/0034A0X7NJ52G',
      'isbn:9780141036144',
      link('known'),
    ]) {
      const { result } = renderHook(() => usePinakesCard(uri, { resolveOnView: true }));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
    }

    expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
    expect(mocks.resolveCard).not.toHaveBeenCalled();
  });

  it('asks nothing without resolveOnView', async () => {
    const { result } = renderHook(() => usePinakesCard(link('off'), { recheck: false }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
    expect(mocks.resolveCard).not.toHaveBeenCalled();
  });

  describe('re-reads of a link asked on view', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const answer = async (uri: string, card: typeof videoFixture | null) => {
      await advance(0);
      expect(subscribed.has(uri)).toBe(true);
      await act(async () => subscribed.get(uri)!(card));
    };

    it('reads an older post’s link once when Pinakes refused the ask, or was too busy for it', async () => {
      const uri = link('refused');

      renderHook(() => usePinakesCard(uri, { recheck: true, resolveOnView: true }));
      await answer(uri, null);
      for (let i = 0; i < 6; i++) await advance(30_000);

      expect(mocks.fetchCardByUri.mock.calls).toEqual([[{ uri }]]);
    });

    it('reads an older post’s link again once Pinakes answered the ask with a card it is reading', async () => {
      const uri = link('accepted');

      renderHook(() => usePinakesCard(uri, { recheck: true, resolveOnView: true }));
      await answer(uri, { ...videoFixture, uri, status: PinakesStatus.PENDING });
      await advance(2_000);

      expect(mocks.fetchCardByUri).toHaveBeenLastCalledWith({ uri, fresh: true });
    });

    it('reads a recent post’s link again also when Pinakes refused the ask', async () => {
      const uri = link('recent');

      renderHook(() => usePinakesCard(uri, { recheck: true, recent: true, resolveOnView: true }));
      await answer(uri, null);
      await advance(2_000);

      expect(mocks.fetchCardByUri).toHaveBeenLastCalledWith({ uri, fresh: true });
    });
  });
});

describe('usePinakesCard isResolving', () => {
  it('lets a preview of a link that is being read on demand (a post just published) wait for that read, asking nothing', async () => {
    vi.useFakeTimers();
    try {
      const uri = 'https://example.com/isresolving-joined';
      let answer: (card: typeof videoFixture) => void = () => {};
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      // The composer has Pinakes read the link.
      const composer = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PINAKES_RESOLVE_DEBOUNCE_MS + 10);
      });
      expect(mocks.resolveCard).toHaveBeenCalledTimes(1);

      // The published post's preview of it, read while that read is in flight.
      const post = renderHook(() => usePinakesCard(uri));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PINAKES_RESOLVE_DEBOUNCE_MS + 10);
      });
      expect(post.result.current).toEqual({ data: null, isLoading: false, isError: false, isResolving: true });
      expect(mocks.resolveCard).toHaveBeenCalledTimes(1);

      await act(async () => {
        answer(videoFixture);
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(post.result.current).toEqual({ data: videoFixture, isLoading: false, isError: false });
      expect(composer.result.current.data).toEqual(videoFixture);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says nothing is being read for an unknown link no one asked Pinakes to read', async () => {
    mocks.fetchCardByUri.mockResolvedValue(null);
    const { result } = renderHook(() => usePinakesCard('https://example.com/isresolving-nobody'));

    await waitFor(() => expect(result.current).toEqual({ data: null, isLoading: false, isError: false }));
    expect(mocks.resolveCard).not.toHaveBeenCalled();
  });

  it('says a resolve is in flight for a link Pinakes did not know, until it is answered', async () => {
    vi.useFakeTimers();
    try {
      const uri = 'https://example.com/isresolving-1';
      mocks.fetchCardByUri.mockResolvedValue(null);
      mocks.resolveCard.mockResolvedValue(null);
      const { result } = renderHook(() => usePinakesCard(uri, { resolve: true }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(result.current.data).toBeNull();
      expect(result.current.isResolving).toBe(true);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(PINAKES_RESOLVE_DEBOUNCE_MS + 10);
      });
      expect(result.current.isResolving).toBeFalsy();
    } finally {
      vi.useRealTimers();
    }
  });

  const searchCard = (status: PinakesStatus, name: string | null): TPinakesCard => ({
    id: videoFixture.id,
    uri: videoFixture.uri,
    status,
    type: videoFixture.type ?? null,
    type_path: videoFixture.type_path,
    name,
    description: videoFixture.description ?? null,
    image: videoFixture.image ?? null,
    site: videoFixture.site ?? null,
    point: null,
    start: null,
    end: null,
    attribution: null,
    group: null,
    also_on: videoFixture.also_on,
    embed: null,
    post: null,
    open_in: videoFixture.open_in,
    because: null,
    labels: null,
    refs: videoFixture.refs,
    collections: videoFixture.collections,
    credits: null,
  });

  it.each([PinakesStatus.OK, PinakesStatus.MISSING, PinakesStatus.ERROR])(
    'uses a settled %s search card directly without calling by-uri or resolve',
    (status) => {
      const givenCard = searchCard(status, status === PinakesStatus.ERROR ? null : videoFixture.name);
      const { result } = renderHook(() => usePinakesCard(videoFixture.uri, { card: givenCard, recheck: true }));

      expect(result.current).toEqual({ data: givenCard, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
      expect(mocks.resolveCard).not.toHaveBeenCalled();
      expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
    },
  );

  it('still reads by-uri when the given card is pending', async () => {
    const pendingCard = searchCard(PinakesStatus.PENDING, null);
    mocks.fetchCardByUri.mockResolvedValue(videoFixture);

    const { result } = renderHook(() => usePinakesCard(videoFixture.uri, { card: pendingCard }));

    await waitFor(() => expect(result.current.data).toEqual(videoFixture));
    expect(mocks.fetchCardByUri).toHaveBeenCalledWith({ uri: videoFixture.uri });
  });

  it('makes no request and answers null when Pinakes is not configured even with a card', () => {
    mocks.configured = false;
    try {
      const { result } = renderHook(() =>
        usePinakesCard(videoFixture.uri, { card: searchCard(PinakesStatus.OK, videoFixture.name) }),
      );

      expect(result.current).toEqual({ data: null, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
    } finally {
      mocks.configured = true;
    }
  });

  describe('event search card enrichment', () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mocks.configured = true;
    });

    const eventSearchCard = (overrides: Partial<TPinakesCard> = {}): TPinakesCard => ({
      ...searchCard(PinakesStatus.OK, eventFixture.name),
      id: eventFixture.id,
      uri: eventFixture.uri,
      type: eventFixture.type,
      type_path: eventFixture.type_path,
      site: eventFixture.site,
      point: eventFixture.point,
      start: eventFixture.start,
      end: eventFixture.end,
      refs: eventFixture.refs,
      also_on: eventFixture.also_on,
      open_in: eventFixture.open_in,
      collections: eventFixture.collections,
      ...overrides,
    });

    it('skips by-uri for an off-screen event search card while returning it as placeholder', () => {
      const givenCard = eventSearchCard();
      const { result } = renderHook(() =>
        usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen: false, recheck: false }),
      );

      expect(result.current).toEqual({ data: givenCard, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
    });

    it('enriches an on-screen event search card via by-uri while keeping it as immediate placeholder', async () => {
      const givenCard = eventSearchCard();
      mocks.fetchCardByUri.mockResolvedValue(eventFixture);

      const { result } = renderHook(() => usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen: true }));

      expect(result.current).toEqual({ data: givenCard, isLoading: false, isError: false });
      await waitFor(() => expect(result.current.data).toEqual(eventFixture));
      expect(mocks.fetchCardByUri).toHaveBeenCalledWith({ uri: eventFixture.uri });
      expect(mocks.resolveCard).not.toHaveBeenCalled();
      expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
    });

    it('keeps what its row knows of the calendars named before it was read', async () => {
      const givenCard = { ...eventSearchCard(), known_calendar_links: ['https://cal.example/'] };
      mocks.fetchCardByUri.mockResolvedValue(eventFixture);

      const { result } = renderHook(() => usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen: true }));

      await waitFor(() =>
        expect(result.current.data).toEqual({ ...eventFixture, known_calendar_links: ['https://cal.example/'] }),
      );
    });

    it('keeps the event search card and never resolves when by-uri answers null', async () => {
      const givenCard = eventSearchCard();
      mocks.fetchCardByUri.mockResolvedValue(null);

      const { result } = renderHook(() =>
        usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen: true, resolveOnView: true }),
      );

      await waitFor(() => expect(mocks.fetchCardByUri).toHaveBeenCalledWith({ uri: eventFixture.uri }));
      expect(result.current).toEqual({ data: givenCard, isLoading: false, isError: false });
      expect(mocks.resolveCard).not.toHaveBeenCalled();
      expect(mocks.subscribeResolveOnView).not.toHaveBeenCalled();
    });

    it.each([{ tz: 'America/Chicago' }, { all_day: true }])(
      'skips by-uri when an event search card already carries %o',
      (extra) => {
        const withZone = { ...eventSearchCard(), ...extra };
        const { result } = renderHook(() => usePinakesCard(eventFixture.uri, { card: withZone, isOnScreen: true }));

        expect(result.current).toEqual({ data: withZone, isLoading: false, isError: false });
        expect(mocks.fetchCardByUri).not.toHaveBeenCalled();
      },
    );

    it('keeps the enriched event card when scrolled off screen without refetching', async () => {
      const givenCard = eventSearchCard();
      mocks.fetchCardByUri.mockResolvedValue(eventFixture);

      const { result, rerender } = renderHook(
        ({ isOnScreen }) => usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen }),
        { initialProps: { isOnScreen: true } },
      );

      await waitFor(() => expect(result.current.data).toEqual(eventFixture));
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);

      rerender({ isOnScreen: false });

      expect(result.current).toEqual({ data: eventFixture, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);
    });

    it('fetches once when scrolling on screen and keeps the enriched card after scrolling off screen', async () => {
      const givenCard = eventSearchCard();
      mocks.fetchCardByUri.mockResolvedValue(eventFixture);

      const { result, rerender } = renderHook(
        ({ isOnScreen }) => usePinakesCard(eventFixture.uri, { card: givenCard, isOnScreen }),
        { initialProps: { isOnScreen: false } },
      );

      expect(result.current).toEqual({ data: givenCard, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).not.toHaveBeenCalled();

      rerender({ isOnScreen: true });
      await waitFor(() => expect(result.current.data).toEqual(eventFixture));
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);

      rerender({ isOnScreen: false });
      expect(result.current).toEqual({ data: eventFixture, isLoading: false, isError: false });
      expect(mocks.fetchCardByUri).toHaveBeenCalledTimes(1);
    });
  });
});
