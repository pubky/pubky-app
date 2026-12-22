import { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { ModerationModel } from '@/models/moderation/moderation';
import { toModerationResourceScope } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { ResourceMediaGate, ResourceModerationScope } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { nexusQueryClient } from '@/services/nexus/nexus.query-client';
import { NexusResourceService } from '@/services/nexus/resource/resource';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useSettingsStore } from '@/stores/settings/settings.store';

// The real reads (`useResourceTags` → `TagController` → `NexusResourceService`) and the real records, only
// `fetch` mocked: a resource whose links Nexus answers one after the other, or not at all.
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: vi.fn() }),
}));

const MODERATOR = 'moderator-pubky';
const URI = 'https://music.example/track/1';
/** Another link of the song, which the moderator tagged. */
const ALIAS = 'https://share.example/s/1';
const LINKS = [URI, ALIAS];

/** A label the moderator set, or a tag as Nexus lists it. */
type TLabel = string | { label: string; taggers: string[]; taggers_count: number };

const body = (uri: string, labels: TLabel[]) => ({
  resource: { id: uri, uri, scheme: 'https', indexed_at: 1 },
  tags: labels.map((label) => ({
    ...(typeof label === 'string' ? { label, taggers: [MODERATOR], taggers_count: 1 } : label),
    tag_uri: null,
  })),
  taggers_count: labels.length,
  replies_count: 0,
  embeds_count: 0,
  collections_count: 0,
});

describe('useResourceLinkModeration, a resource whose links do not all answer', () => {
  /** Settles a link's `by-uri` read: the labels on it, or a failure. */
  let answer: Record<string, (labels: TLabel[] | 'fails') => Promise<void>>;
  let answers: Map<string, Promise<Response>>;
  /** From here on each link's read waits for an answer of its own. */
  const expectReads = () => {
    answer = {};
    answers = new Map();
    for (const link of LINKS) {
      let resolve: (response: Response) => void = () => {};
      answers.set(link, new Promise<Response>((done) => (resolve = done)));
      answer[link] = async (labels) => {
        resolve(
          labels === 'fails'
            ? new Response('', { status: 500 })
            : new Response(JSON.stringify(body(link, labels)), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
        );
        await settle();
      };
    }
  };
  /** Answers a `by_ids` request for these links; unset, the route fails. */
  let answerBatch: ((uris: string[]) => Promise<Response>) | null = null;
  /** The answers read so far are old: the next card reads every link again. */
  const expire = async () => {
    await nexusQueryClient.invalidateQueries({ refetchType: 'none' });
    expectReads();
  };

  /** Counts every time the media is mounted, also for a moment. */
  const onMedia = vi.fn();
  function Media() {
    useEffect(() => {
      onMedia();
    }, []);
    return <span data-testid="media" />;
  }
  const card = (spellingsByUri = true, own: string | null = null) =>
    render(
      <ResourceModerationScope uri={URI} spellings={[ALIAS]} spellingsByUri={spellingsByUri} own={own}>
        <ResourceMediaGate>
          <Media />
        </ResourceMediaGate>
      </ResourceModerationScope>,
    );
  const media = () => screen.queryByTestId('media');
  const overlay = () => screen.queryByRole('button', { name: 'Show moderated content' });
  const stored = () => ModerationModel.table.get(URI);
  /** The record an earlier page load kept: a read of both links found the label. */
  const store = (byUri = true) =>
    ModerationModel.table.put({
      id: URI,
      type: ModerationType.RESOURCE,
      is_blurred: true,
      created_at: 1,
      scope: toModerationResourceScope(URI, [ALIAS], byUri),
    });
  /** Lets the reads, the record and what follows them settle. */
  const settle = async () => {
    for (let round = 0; round < 20; round += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  };

  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    useAuthStore.setState({ currentUserPubky: null });
    onMedia.mockClear();
    nexusQueryClient.clear();
    NexusResourceService.clearBatch({ byIdsMissing: true });
    expectReads();
    answerBatch = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (init?.method === 'POST' && answerBatch) return answerBatch(JSON.parse(String(init.body)).uris);
      const link = new URL(String(input)).searchParams.get('uri') ?? '';
      return answers.get(link) ?? new Response('', { status: 500 });
    });
    await db.initialize();
    await ModerationModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    NexusResourceService.clearBatch();
    nexusQueryClient.clear();
  });

  it('keeps a stored blur while the tagged link has not answered, and after it has', async () => {
    await store();
    card();
    await answer[URI]([]);

    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });

    await answer[ALIAS](['nudity']);
    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('keeps a stored blur when the tagged link’s read fails', async () => {
    await store();
    card();
    await answer[URI]([]);
    await answer[ALIAS]('fails');

    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('holds a new resource’s media until every link has answered', async () => {
    card();
    await answer[URI]([]);

    // Pending: no media, and nothing to reveal yet.
    expect(media()).toBeNull();
    expect(overlay()).toBeNull();
    expect(await stored()).toBeUndefined();

    await answer[ALIAS](['nudity']);
    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('shows a new resource’s media once the other link’s read failed, as after any failed read', async () => {
    card();
    await answer[URI]([]);
    expect(media()).toBeNull();

    await answer[ALIAS]('fails');
    expect(media()).toBeInTheDocument();
  });

  it('blurs on the first link that has the label, before the other answers', async () => {
    card();
    await answer[URI](['nudity']);

    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('removes the record and shows the media once every link has answered without the label', async () => {
    await store();
    card();
    await answer[ALIAS]([]);
    expect(media()).toBeNull();
    expect(await stored()).toMatchObject({ is_blurred: true });

    await answer[URI]([]);
    await waitFor(async () => expect(await stored()).toBeUndefined());
    expect(media()).toBeInTheDocument();
  });

  describe('read again, with the other link’s old answer still kept', () => {
    /** A first card of the resource, both of whose links answered without a label. */
    const readClear = async () => {
      const first = card();
      await answer[URI]([]);
      await answer[ALIAS]([]);
      expect(media()).toBeInTheDocument();
      await expire();
      return first;
    };

    it('holds a new card’s media until the other link has answered again', async () => {
      (await readClear()).unmount();
      onMedia.mockClear();

      card();
      await answer[URI](['music']);
      expect(overlay()).toBeNull();
      await answer[ALIAS](['nudity']);

      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await stored()).toMatchObject({ is_blurred: true });
    });

    it('keeps a stored blur when the other link’s new read fails', async () => {
      (await readClear()).unmount();
      onMedia.mockClear();
      await store();

      card();
      await answer[URI](['music']);
      await answer[ALIAS]('fails');

      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await stored()).toMatchObject({ is_blurred: true });
    });

    it('keeps the media of a clear card that is still on the page, until the label is found', async () => {
      await readClear();
      onMedia.mockClear();

      // Another card of it comes to the page and reads the links again.
      card();
      await answer[URI](['music']);
      expect(screen.getAllByTestId('media')).toHaveLength(1);
      expect(onMedia).not.toHaveBeenCalled();

      await answer[ALIAS](['nudity']);
      expect(media()).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Show moderated content' })).toHaveLength(2);
    });

    it('keeps a blurred card’s record while the link that had the label is without it and the other is read', async () => {
      card();
      await answer[URI](['nudity']);
      await answer[ALIAS]([]);
      expect(overlay()).toBeInTheDocument();
      await expire();

      card();
      await answer[URI](['music']);
      expect(media()).toBeNull();
      expect(await stored()).toMatchObject({ is_blurred: true });

      await answer[ALIAS]([]);
      await waitFor(() => expect(screen.getAllByTestId('media')).toHaveLength(2));
      expect(await stored()).toBeUndefined();
    });
  });

  it.each([
    ['the card’s own link', URI, ALIAS],
    ['its other link', ALIAS, URI],
  ])('keeps the blur of a newer answer of %s when the slower link answers', async (_name, link, slowLink) => {
    card();
    await answer[link]([]);
    const answerSlow = answer[slowLink];

    // While the slow link is read, the other is read again (a scheduled reread, another card): now it has the label.
    expectReads();
    await act(async () => {
      void NexusResourceService.fetchTagsByUri({ uri: link, viewerId: null, fresh: true });
    });
    await answer[link](['nudity']);
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });

    await answerSlow(['music']);
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('blurs a link read alone by the label of its older answer when its new read fails', async () => {
    // Read without a card (a tag list): no record says it is moderated.
    void NexusResourceService.fetchTagsByUri({ uri: URI, viewerId: null });
    await answer[URI](['nudity']);
    await expire();

    render(
      <ResourceModerationScope uri={URI}>
        <ResourceMediaGate>
          <Media />
        </ResourceMediaGate>
      </ResourceModerationScope>,
    );
    await answer[URI]('fails');

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
  });

  it('holds the media, and reads again, when its read is cancelled (another tab signed in or out)', async () => {
    await store();
    card();
    await settle();

    // Every query is dropped with the viewer's data, the records too.
    expectReads();
    await act(async () => {
      clearAllQueryClients();
      await ModerationModel.table.clear();
    });
    await settle();
    expect(onMedia).not.toHaveBeenCalled();

    await answer[URI]([]);
    await answer[ALIAS](['nudity']);
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
  });

  it('holds the media when only the slower link’s read is cancelled', async () => {
    card();
    await answer[URI]([]);
    expectReads();
    await act(async () => clearAllQueryClients());
    await settle();
    expect(onMedia).not.toHaveBeenCalled();

    await answer[URI]([]);
    await answer[ALIAS](['nudity']);
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
  });

  it.each([
    ['another link', false],
    ['the card’s own link, whose reveal is read first', true],
  ])('blurs a clear link at once when %s arrives with the label in an answer already read', async (_name, isOwn) => {
    void NexusResourceService.fetchTagsByUri({ uri: ALIAS, viewerId: null });
    await answer[ALIAS](['nudity']);
    const link = (spellings: string[]) => (
      <ResourceModerationScope uri={URI} spellings={spellings} spellingsByUri own={isOwn ? spellings[0] : null}>
        <ResourceMediaGate key={spellings.length}>
          <Media />
        </ResourceMediaGate>
      </ResourceModerationScope>
    );
    const { rerender } = render(link([]));
    await answer[URI]([]);
    expect(media()).toBeInTheDocument();
    await expire();
    onMedia.mockClear();

    // The card arrives with its other link, and media of its own: both links are read again.
    rerender(link([ALIAS]));
    expect(onMedia).not.toHaveBeenCalled();
    await settle();
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('keeps it also where the taggers listed on both links are as many as one link counts', async () => {
    await store();
    card();
    await answer[URI]([{ label: 'nudity', taggers: ['a', 'b', 'c', 'd', 'e'], taggers_count: 6 }]);
    await answer[ALIAS]([{ label: 'nudity', taggers: ['f'], taggers_count: 1 }]);

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('keeps a stored blur when the label has more taggers than Nexus lists, the moderator not among them', async () => {
    await store();
    card();
    await answer[URI]([{ label: 'nudity', taggers: ['a', 'b', 'c', 'd', 'e'], taggers_count: 6 }]);
    await answer[ALIAS]([]);

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('clears a card once its links are read without the label, also when the card that read them is gone', async () => {
    card();
    await answer[URI](['nudity']);
    await answer[ALIAS]([]);
    expect(overlay()).toBeInTheDocument();
    await expire();

    const second = card();
    await answer[URI]([]);
    second.unmount();
    expect(overlay()).toBeInTheDocument();

    // The same answer as before: the read's end is what tells the card left.
    await answer[ALIAS]([]);
    await waitFor(() => expect(media()).toBeInTheDocument());
    expect(await stored()).toBeUndefined();
  });

  it('holds a new card’s media on an old answer of a link the batch has yet to be asked for', async () => {
    const first = card();
    await answer[URI]([]);
    await answer[ALIAS]([]);
    first.unmount();
    onMedia.mockClear();
    await expire();

    // The page load's first `by_ids` request asks for the card's own link; its other link follows.
    NexusResourceService.clearBatch();
    const labels: Record<string, string> = { [URI]: 'music', [ALIAS]: 'nudity' };
    const batches: { uris: string[]; send: () => Promise<void> }[] = [];
    answerBatch = (uris) =>
      new Promise((resolve) => {
        const send = async () => {
          const views = uris.map((uri) => {
            const { resource, ...rest } = body(uri, [labels[uri]]);
            return { details: resource, ...rest };
          });
          resolve(new Response(JSON.stringify(views), { headers: { 'Content-Type': 'application/json' } }));
          await settle();
        };
        batches.push({ uris, send });
      });
    card(false);
    await waitFor(() => expect(batches).toHaveLength(1));
    expect(batches[0].uris).toEqual([URI]);
    await batches[0].send();
    await waitFor(() => expect(batches).toHaveLength(2));
    expect(batches[1].uris).toEqual([ALIAS]);
    expect(overlay()).toBeNull();

    await batches[1].send();
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
  });

  it('keeps a blur over a remount on a Nexus without the batch, where a feed card asks for its own link alone', async () => {
    const first = card(false);
    await answer[URI]([]);
    // The other link is read by its own card: the label on it blurs this one too.
    await act(async () => {
      void NexusResourceService.fetchTagsByUri({ uri: ALIAS, viewerId: null });
    });
    await answer[ALIAS](['nudity']);
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });

    first.unmount();
    onMedia.mockClear();
    card(false);
    await settle();

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  describe('a share link whose resource was found moderated on its own link, before a reload', () => {
    /** The record the resource's page, or a card on its own link, kept. */
    const storeOwn = () =>
      ModerationModel.table.put({
        id: ALIAS,
        type: ModerationType.RESOURCE,
        is_blurred: true,
        created_at: 1,
        scope: toModerationResourceScope(ALIAS),
      });
    const storedOwn = () => ModerationModel.table.get(ALIAS);

    it('stays blurred where its own link is not asked for (no batch), until a tap, which lasts', async () => {
      await storeOwn();
      const first = card(false, ALIAS);
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await storedOwn()).toMatchObject({ is_blurred: true });

      await act(async () => overlay()!.click());
      await settle();
      expect(media()).toBeInTheDocument();
      expect(await storedOwn()).toMatchObject({ is_blurred: false });

      // After another reload: nothing read is left, the records are
      first.unmount();
      nexusQueryClient.clear();
      expectReads();
      card(false, ALIAS);
      await settle();
      expect(media()).toBeInTheDocument();
      await answer[URI]([]);
      expect(media()).toBeInTheDocument();
      expect(overlay()).toBeNull();
    });

    it('is blurred again when the label a tap revealed was removed and is set again', async () => {
      await storeOwn();
      card(false, ALIAS);
      await answer[URI]([]);
      await act(async () => overlay()!.click());
      await settle();
      expect(media()).toBeInTheDocument();

      // The resource's page reads its own link without the label, then with it.
      await act(async () => ModerationModel.table.delete(ALIAS));
      await settle();
      expect(media()).toBeInTheDocument();
      await act(async () => void (await storeOwn()));
      await settle();
      expect(media()).toBeNull();
      expect(overlay()).toBeInTheDocument();
    });

    /** A link in a post before its card is read (nothing of the card yet), then the card with the own link. */
    const lateCard = (spellingsByUri: boolean) => {
      const show = (isRead: boolean) => (
        <ResourceModerationScope
          uri={URI}
          spellings={isRead ? [ALIAS] : []}
          spellingsByUri={spellingsByUri}
          own={isRead ? ALIAS : null}
        >
          {isRead && (
            <ResourceMediaGate>
              <Media />
            </ResourceMediaGate>
          )}
        </ResourceModerationScope>
      );
      const { rerender } = render(show(false));
      return { cardArrives: () => rerender(show(true)) };
    };

    it.each([
      ['with no batch, so the own link is not asked for', false, null],
      ['its own link still read', true, null],
      ['its own link failing', true, 'fails'],
      ['its own link labelled', true, ['nudity']],
    ] as const)('mounts nothing of a card that comes after the link was found clear, %s', async (_, byUri, own) => {
      await storeOwn();
      const { cardArrives } = lateCard(byUri);
      await answer[URI]([]);

      cardArrives();
      await settle();
      if (own) await answer[ALIAS](own === 'fails' ? own : [...own]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('mounts nothing of such a card before a first label on its own link is read', async () => {
      const { cardArrives } = lateCard(true);
      await answer[URI]([]);

      cardArrives();
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('mounts the media of such a card once, when neither link has a label', async () => {
      const { cardArrives } = lateCard(true);
      await answer[URI]([]);

      cardArrives();
      await answer[ALIAS]([]);
      await waitFor(() => expect(media()).toBeInTheDocument());
      expect(onMedia).toHaveBeenCalledTimes(1);
    });

    it('ends a reveal of its own link once both links answer without the label: set again, it blurs', async () => {
      await storeOwn();
      await ModerationModel.table.update(ALIAS, { is_blurred: false });
      const first = card(true, ALIAS);
      await answer[URI]([]);
      await answer[ALIAS]([]);
      await waitFor(async () => expect(await ModerationModel.table.count()).toBe(0));
      expect(media()).toBeInTheDocument();

      // Set again: read by another card while this one is shown, then by a new one after a reload
      await expire();
      await act(async () => void NexusResourceService.fetchTagsByUri({ uri: ALIAS, viewerId: null }));
      await answer[ALIAS](['nudity']);
      await waitFor(() => expect(overlay()).toBeInTheDocument());
      expect(media()).toBeNull();

      first.unmount();
      nexusQueryClient.clear();
      expectReads();
      onMedia.mockClear();
      card(true, ALIAS);
      await answer[URI]([]);
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it.each(['still read', 'failed'])('stays blurred while the read of its own link is %s', async (state) => {
      await storeOwn();
      card(true, ALIAS);
      await answer[URI]([]);
      if (state === 'failed') await answer[ALIAS]('fails');

      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('shows, and drops that record, once both links have answered without the label', async () => {
      await storeOwn();
      card(true, ALIAS);
      await answer[URI]([]);
      await answer[ALIAS]([]);

      await waitFor(() => expect(media()).toBeInTheDocument());
      await settle();
      expect(overlay()).toBeNull();
      expect(await storedOwn()).toBeUndefined();
    });
  });

  it('keeps a stored blur when the batch failed and a feed card read its own link alone', async () => {
    // The page load's first `by_ids` request fails: the link is read by itself, its other link is not asked for.
    NexusResourceService.clearBatch();
    await store(false);
    card(false);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    await answer[URI]([]);

    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });
});
