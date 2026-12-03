import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PINAKES_VIEW_RESOLVE_PAUSE_MS } from '@/config/pinakes';
import kindOfBlueEnrichedFixture from '@/services/pinakes/fixtures/by-uri.mb-release-group.enriched.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import groupFixture from '@/services/pinakes/fixtures/group.video.json';
import relatedFixture from '@/services/pinakes/fixtures/search.related.json';
import { PinakesService } from '@/services/pinakes/pinakes';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { asInvalid } from '@/test-utils/type-assertions';
import { PinakesApplication } from './pinakes';

vi.mock('@/services/pinakes/pinakes', () => ({
  PinakesService: {
    fetchCardByUri: vi.fn(),
    fetchRelated: vi.fn(),
    fetchGroup: vi.fn(),
    getCachedGroup: vi.fn(),
    resolveCard: vi.fn(),
    fetchCardById: vi.fn(),
    seedCardByUri: vi.fn(),
  },
  isPinakesBusy: (value: unknown) => typeof value === 'object' && value !== null && 'busy' in value,
}));

const MALFORMED_CREDITS = asInvalid<TPinakesResourceDetail['credits']>([
  'wikipedia',
  { field: 'description', provider: 'wikipedia' },
  ...(kindOfBlueEnrichedFixture.credits ?? []),
]);

describe('PinakesApplication', () => {
  it('returns the card the service reads', async () => {
    vi.mocked(PinakesService.fetchCardByUri).mockResolvedValue(videoFixture);

    await expect(PinakesApplication.fetchCardByUri(videoFixture.uri)).resolves.toBe(videoFixture);
    expect(PinakesService.fetchCardByUri).toHaveBeenCalledWith(videoFixture.uri, undefined);
  });

  it('returns a card with valid credits as Pinakes sends it', async () => {
    vi.mocked(PinakesService.fetchCardByUri).mockResolvedValue(kindOfBlueEnrichedFixture);

    await expect(PinakesApplication.fetchCardByUri(kindOfBlueEnrichedFixture.uri)).resolves.toEqual(
      kindOfBlueEnrichedFixture,
    );
  });

  it('drops malformed credits from a card', async () => {
    vi.mocked(PinakesService.fetchCardByUri).mockResolvedValue({
      ...kindOfBlueEnrichedFixture,
      credits: MALFORMED_CREDITS,
    });

    const card = await PinakesApplication.fetchCardByUri(kindOfBlueEnrichedFixture.uri);

    expect(card?.credits).toEqual(kindOfBlueEnrichedFixture.credits);
  });

  it('answers no card as null', async () => {
    vi.mocked(PinakesService.fetchCardByUri).mockResolvedValue(null);

    await expect(PinakesApplication.fetchCardByUri('https://example.com/a')).resolves.toBeNull();
  });

  it('returns the related cards the service reads, with their credits validated', async () => {
    vi.mocked(PinakesService.fetchRelated).mockResolvedValue([
      ...relatedFixture.items,
      { ...kindOfBlueEnrichedFixture, credits: MALFORMED_CREDITS },
    ]);

    const cards = await PinakesApplication.fetchRelated(videoFixture.id, 5);

    expect(cards.slice(0, -1)).toEqual(relatedFixture.items);
    expect(cards.at(-1)?.credits).toEqual(kindOfBlueEnrichedFixture.credits);
    expect(PinakesService.fetchRelated).toHaveBeenCalledWith(videoFixture.id, 5);
  });

  it('returns the group the service reads, with its members’ credits validated', async () => {
    vi.mocked(PinakesService.fetchGroup).mockResolvedValue({
      ...groupFixture,
      members: [...groupFixture.members, { ...kindOfBlueEnrichedFixture, credits: MALFORMED_CREDITS }],
    });

    const group = await PinakesApplication.fetchGroup(groupFixture.id);

    expect(group?.members.slice(0, -1)).toEqual(groupFixture.members);
    expect(group?.members.at(-1)?.credits).toEqual(kindOfBlueEnrichedFixture.credits);
    expect(PinakesService.fetchGroup).toHaveBeenCalledWith(groupFixture.id);
  });

  it('answers a gone group as null', async () => {
    vi.mocked(PinakesService.fetchGroup).mockResolvedValue(null);

    await expect(PinakesApplication.fetchGroup(groupFixture.id)).resolves.toBeNull();
  });

  it('gives a group already read without asking Pinakes, its members’ credits validated as read', () => {
    vi.mocked(PinakesService.getCachedGroup).mockReturnValue({
      ...groupFixture,
      members: [...groupFixture.members, { ...kindOfBlueEnrichedFixture, credits: MALFORMED_CREDITS }],
    });

    const group = PinakesApplication.getCachedGroup(groupFixture.id);

    expect(group?.members.slice(0, -1)).toEqual(groupFixture.members);
    expect(group?.members.at(-1)?.credits).toEqual(kindOfBlueEnrichedFixture.credits);
    expect(PinakesService.getCachedGroup).toHaveBeenCalledWith(groupFixture.id);
    expect(PinakesService.fetchGroup).not.toHaveBeenCalled();
  });

  it('gives no group when none was read, and null for a gone one', () => {
    vi.mocked(PinakesService.getCachedGroup).mockReturnValueOnce(undefined).mockReturnValueOnce(null);

    expect(PinakesApplication.getCachedGroup(groupFixture.id)).toBeUndefined();
    expect(PinakesApplication.getCachedGroup(groupFixture.id)).toBeNull();
  });

  describe('resolveCard', () => {
    const URI = 'https://www.fedlex.admin.ch/eli/cc/2022/151/de';
    const pending = { ...videoFixture, id: 'r-1', uri: URI, status: 'pending', name: null };
    const read = { ...videoFixture, id: 'r-1', uri: URI, name: 'Verordnung' };

    afterEach(() => {
      vi.useRealTimers();
      vi.clearAllMocks();
    });

    it('returns a card read at once and puts it in the link’s card cache', async () => {
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(read);

      await expect(PinakesApplication.resolveCard(URI)).resolves.toBe(read);
      expect(PinakesService.seedCardByUri).toHaveBeenCalledWith(URI, read);
      expect(PinakesService.fetchCardById).not.toHaveBeenCalled();
    });

    it('reads a pending answer again by its ID until the card is read, then caches it', async () => {
      vi.useFakeTimers();
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(pending);
      vi.mocked(PinakesService.fetchCardById).mockResolvedValueOnce(pending).mockResolvedValueOnce(read);

      const result = PinakesApplication.resolveCard(URI);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(PinakesService.fetchCardById).toHaveBeenCalledTimes(1);
      expect(PinakesService.fetchCardById).toHaveBeenCalledWith('r-1');
      await vi.advanceTimersByTimeAsync(4_000);

      await expect(result).resolves.toBe(read);
      expect(PinakesService.fetchCardById).toHaveBeenCalledTimes(2);
      expect(PinakesService.seedCardByUri).toHaveBeenCalledWith(URI, read);
    });

    it('stops after about two minutes with the card still pending, and caches nothing', async () => {
      vi.useFakeTimers();
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(pending);
      vi.mocked(PinakesService.fetchCardById).mockResolvedValue(pending);

      const result = PinakesApplication.resolveCard(URI);
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

      await expect(result).resolves.toBe(pending);
      expect(PinakesService.fetchCardById).toHaveBeenCalledTimes(7);
      expect(PinakesService.seedCardByUri).not.toHaveBeenCalled();
    });

    it('answers busy with its Retry-After when Pinakes’ budget is used up for now, reading nothing again', async () => {
      const busy = { busy: true as const, retryAfterMs: 30_000 };
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(busy);

      await expect(PinakesApplication.resolveCard(URI)).resolves.toEqual(busy);
      expect(PinakesService.fetchCardById).not.toHaveBeenCalled();
      expect(PinakesService.seedCardByUri).not.toHaveBeenCalled();
    });

    it('returns a pending answer as it is without polling, when asked not to (a link read on view)', async () => {
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(pending);

      await expect(PinakesApplication.resolveCard(URI, { poll: false })).resolves.toEqual(pending);
      expect(PinakesService.fetchCardById).not.toHaveBeenCalled();
      expect(PinakesService.seedCardByUri).not.toHaveBeenCalled();
    });

    it('answers null when Pinakes refused the link', async () => {
      vi.mocked(PinakesService.resolveCard).mockResolvedValue(null);

      await expect(PinakesApplication.resolveCard(URI)).resolves.toBeNull();
      expect(PinakesService.seedCardByUri).not.toHaveBeenCalled();
    });
  });
});

describe('PinakesApplication.subscribeResolveOnView', () => {
  let n = 0;
  // Each test its own links and its own page load.
  const link = (name: string) => `https://www.youtube.com/watch?v=view${n}${name}`;
  const resolveCard = vi.mocked(PinakesService.resolveCard);
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
  const ask = (uri: string) => {
    const listener = vi.fn();
    return { listener, release: PinakesApplication.subscribeResolveOnView(uri, listener) };
  };

  beforeEach(() => {
    n += 1;
    vi.clearAllMocks();
    PinakesApplication.clearViewResolves();
  });

  it('asks Pinakes to read the link at once, never polling it, and tells the card it read', async () => {
    const uri = link('a');
    let answer: (card: typeof videoFixture) => void = () => {};
    resolveCard.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const { listener } = ask(uri);

    expect(resolveCard).toHaveBeenCalledWith(uri);
    expect(listener).not.toHaveBeenCalled();
    answer(videoFixture);
    await settled();
    expect(listener).toHaveBeenCalledWith(videoFixture);
    // Not polled by its ID: the card read's own re-reads follow a pending answer.
    expect(PinakesService.fetchCardById).not.toHaveBeenCalled();
  });

  it('asks at most two links at once, the others in turn', async () => {
    const answers: ((card: null) => void)[] = [];
    resolveCard.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));

    for (const name of ['p', 'q', 'r', 's']) ask(link(name));
    expect(resolveCard).toHaveBeenCalledTimes(2);

    answers[0](null);
    await settled();
    expect(resolveCard).toHaveBeenCalledTimes(3);
    expect(resolveCard.mock.calls[2][0]).toBe(link('r'));
  });

  it('sends no waiting ask nobody wants any more (a link typed on, a box scrolled past)', async () => {
    const answers: ((card: null) => void)[] = [];
    resolveCard.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));

    ask(link('w1'));
    ask(link('w2'));
    const gone = ask(link('w3'));
    ask(link('w4'));
    expect(resolveCard).toHaveBeenCalledTimes(2);
    gone.release();

    answers[0](null);
    await settled();
    expect(resolveCard).toHaveBeenCalledTimes(3);
    expect(resolveCard.mock.calls[2][0]).toBe(link('w4'));
    expect(gone.listener).not.toHaveBeenCalled();
  });

  it('asks no other link once Pinakes failed (a 5xx or no answer, told as busy), sending the waiting ones none', async () => {
    let fail: (answer: { busy: true; retryAfterMs: null }) => void = () => {};
    resolveCard
      .mockImplementationOnce(() => new Promise((resolve) => (fail = resolve)))
      .mockImplementation(() => new Promise(() => {}));

    ask(link('down-1'));
    ask(link('down-2'));
    const waiting = ask(link('down-3'));
    expect(resolveCard).toHaveBeenCalledTimes(2);
    fail({ busy: true, retryAfterMs: null });
    await settled();
    const late = ask(link('down-4'));
    await settled();

    // down-3, waiting its turn, is not sent once the pause began; down-4 neither.
    expect(resolveCard).toHaveBeenCalledTimes(2);
    expect(waiting.listener).toHaveBeenCalledWith(null);
    expect(late.listener).toHaveBeenCalledWith(null);
  });

  it('asks a link once per page load, however many ask for it, also when Pinakes refused it', async () => {
    const uri = link('once');
    resolveCard.mockResolvedValue(null);

    const first = ask(uri);
    await settled();
    expect(first.listener).toHaveBeenCalledWith(null);
    first.release();
    const second = ask(uri);
    await settled();

    expect(resolveCard).toHaveBeenCalledTimes(1);
    expect(second.listener).toHaveBeenCalledWith(null);
  });

  it('asks nothing while Pinakes said it is busy, until its Retry-After has passed, then once more', async () => {
    vi.useFakeTimers();
    try {
      const busy = link('busy');
      resolveCard.mockResolvedValueOnce({ busy: true, retryAfterMs: 30_000 }).mockResolvedValue(videoFixture);

      const first = ask(busy);
      await vi.advanceTimersByTimeAsync(0);
      expect(first.listener).toHaveBeenCalledWith(null);
      // Another link while paused: not asked.
      const paused = ask(link('other'));
      await vi.advanceTimersByTimeAsync(0);
      expect(resolveCard).toHaveBeenCalledTimes(1);
      expect(paused.listener).toHaveBeenCalledWith(null);

      await vi.advanceTimersByTimeAsync(30_000);
      first.release();
      const again = ask(busy);
      await vi.advanceTimersByTimeAsync(0);

      expect(resolveCard).toHaveBeenCalledTimes(2);
      expect(again.listener).toHaveBeenCalledWith(videoFixture);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses for its own default when Pinakes is busy with no Retry-After', async () => {
    vi.useFakeTimers();
    try {
      resolveCard.mockResolvedValueOnce({ busy: true, retryAfterMs: null }).mockResolvedValue(videoFixture);
      ask(link('x'));
      await vi.advanceTimersByTimeAsync(0);
      expect(resolveCard).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(PINAKES_VIEW_RESOLVE_PAUSE_MS - 1_000);
      ask(link('y'));
      await vi.advanceTimersByTimeAsync(0);
      expect(resolveCard).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1_000);
      ask(link('z'));
      await vi.advanceTimersByTimeAsync(0);
      expect(resolveCard).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for a resolve of the link already in flight instead of asking (the composer’s)', async () => {
    const listener = vi.fn();

    PinakesApplication.subscribeResolveOnView(link('joined'), listener, { joined: Promise.resolve(videoFixture) });
    await settled();

    expect(resolveCard).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledWith(videoFixture);
  });

  it('tells a listener nothing once it unsubscribed', async () => {
    resolveCard.mockResolvedValue(videoFixture);

    const { listener, release } = ask(link('left'));
    release();
    await settled();

    expect(listener).not.toHaveBeenCalled();
  });
});
