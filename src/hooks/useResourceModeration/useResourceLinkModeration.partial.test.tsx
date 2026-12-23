import { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { ModerationModel } from '@/models/moderation/moderation';
import { toModerationResourceScope } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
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
  const expectReads = (links = LINKS) => {
    answer = {};
    answers = new Map();
    for (const link of links) {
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

  describe('a card on the resource’s own link that brings another link, which the moderator tagged', () => {
    /** The link before its card is read, with media of its own (`preview`), then its card, with media of its own. */
    const lateCard = () => {
      const show = (isRead: boolean, media: string | null) => (
        <ResourceModerationScope uri={URI} spellings={isRead ? [ALIAS] : []} spellingsByUri own={isRead ? URI : null}>
          {media && (
            <ResourceMediaGate media={media}>
              <Media key={media} />
            </ResourceMediaGate>
          )}
        </ResourceModerationScope>
      );
      return { show, ...render(show(false, null)) };
    };

    it('mounts nothing of a late card before its other link is read, nor after with the label on it', async () => {
      const { show, rerender } = lateCard();
      await answer[URI]([]);

      rerender(show(true, 'cover'));
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      expect(screen.getByTestId('resource-media-pending')).toBeInTheDocument();

      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it.each([[[]], ['fails']] as const)('mounts its media once where the other link answers %j', async (labels) => {
      const { show, rerender } = lateCard();
      await answer[URI]([]);
      rerender(show(true, 'cover'));
      await settle();
      expect(onMedia).not.toHaveBeenCalled();

      await answer[ALIAS](labels === 'fails' ? labels : [...labels]);
      await waitFor(() => expect(media()).toBeInTheDocument());
      expect(onMedia).toHaveBeenCalledTimes(1);
    });

    it('keeps what the link shows already while the other link is read, and blurs it with the label', async () => {
      const { show, rerender } = lateCard();
      await answer[URI]([]);
      rerender(show(false, 'preview'));
      expect(onMedia).toHaveBeenCalledTimes(1);
      const shown = media();

      rerender(show(true, 'preview'));
      await settle();
      expect(media()).toBe(shown);
      expect(onMedia).toHaveBeenCalledTimes(1);

      await answer[ALIAS](['nudity']);
      expect(media()).toBeNull();
      expect(overlay()).toBeInTheDocument();
    });

    it('holds another image that comes with the card in the place of the one shown', async () => {
      const { show, rerender } = lateCard();
      await answer[URI]([]);
      rerender(show(false, 'preview'));
      onMedia.mockClear();

      rerender(show(true, 'cover'));
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      expect(media()).toBeNull();
      await answer[ALIAS]([]);
      await waitFor(() => expect(onMedia).toHaveBeenCalledTimes(1));
    });
  });

  describe('a resource found moderated on a share link, then opened on its own link after a reload', () => {
    /** The feed card of the share link (`ALIAS`), or of the own link (`URI`), no link asked for but its own. */
    const feedCard = (uri: string) =>
      render(
        <ResourceModerationScope uri={uri} spellings={LINKS.filter((link) => link !== uri)} own={URI}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
    const reload = () => {
      nexusQueryClient.clear();
      NexusResourceService.clearBatch({ byIdsMissing: true });
      expectReads();
    };
    /** The share link's card finds the label, and is left. */
    const findOnShareLink = async ({ tap = false } = {}) => {
      const first = feedCard(ALIAS);
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      if (tap) {
        await act(async () => overlay()!.click());
        await settle();
      }
      first.unmount();
      onMedia.mockClear();
      reload();
    };

    it('mounts nothing of it before a tap, which lasts', async () => {
      await findOnShareLink();
      const second = feedCard(URI);
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();

      await act(async () => overlay()!.click());
      await settle();
      expect(onMedia).toHaveBeenCalledTimes(1);
      second.unmount();
      reload();
      feedCard(ALIAS);
      await answer[ALIAS](['nudity']);
      expect(media()).toBeInTheDocument();
      expect(overlay()).toBeNull();
    });

    it('shows it where the viewer revealed it on the share link', async () => {
      await findOnShareLink({ tap: true });
      feedCard(URI);
      await answer[URI]([]);
      expect(media()).toBeInTheDocument();
    });

    it('ends once its page reads both links without the label', async () => {
      await findOnShareLink();
      const reader = card(true, URI);
      for (const link of LINKS) await answer[link]([]);
      await waitFor(() => expect(media()).toBeInTheDocument());
      await waitFor(async () => expect(await ModerationModel.table.count()).toBe(0));
      reader.unmount();
      onMedia.mockClear();
      reload();

      feedCard(URI);
      await answer[URI]([]);
      await waitFor(() => expect(onMedia).toHaveBeenCalledTimes(1));
    });

    it.each([
      ['its own link', LINKS],
      ['the share link', [...LINKS].reverse()],
    ])('stays while the share link keeps the label, both labelled and %s answering first', async (_name, order) => {
      const first = render(
        <ResourceModerationScope uri={ALIAS} spellings={[URI]} spellingsByUri own={URI}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
      for (const link of order) await answer[link](['nudity']);
      first.unmount();
      reload();

      // The label is removed from the own link alone, whose page is not told of the other.
      render(
        <ResourceModerationScope uri={URI} spellingsByUri own={URI}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('says nothing of another resource, also one that shares the link', async () => {
      await findOnShareLink();
      const other = 'https://other.example/track/2';
      answers.set(other, Promise.resolve(new Response(JSON.stringify(body(other, [])))));
      render(
        <ResourceModerationScope uri={other} spellings={[ALIAS]} own={other}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
      await waitFor(() => expect(media()).toBeInTheDocument());
      expect(await stored()).toMatchObject({ is_blurred: true });
    });
  });

  describe('a reveal whose label is removed, then set again', () => {
    const open = (uri: string, others: string[] = []) =>
      render(
        <ResourceModerationScope uri={uri} spellings={others} spellingsByUri own={others.length > 0 ? URI : null}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
    const other = (uri: string) => (uri === URI ? ALIAS : URI);
    const reload = () => {
      nexusQueryClient.clear();
      expectReads();
      onMedia.mockClear();
    };
    /** Opens a card, answers its links in turn with the label on `labelled`, and leaves it. */
    const visit = async (uri: string, others: string[], labelled: string | null, then?: () => Promise<void>) => {
      reload();
      const shown = open(uri, others);
      for (const link of [uri, ...others]) await answer[link](link === labelled ? ['nudity'] : []);
      await then?.();
      shown.unmount();
    };
    const tap = async () => {
      await act(async () => overlay()!.click());
      await settle();
      expect(media()).toBeInTheDocument();
    };
    const reveals = () => ModerationModel.table.filter((record) => !record.is_blurred).toArray();
    /** A feed card on a Nexus without `by_ids`: its own link alone is asked for. */
    const feedCard = () =>
      render(
        <ResourceModerationScope uri={ALIAS} spellings={[URI]} own={URI}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );

    /** Who reads that the label is gone: each opens its card, once or before and after its other links are known. */
    const READERS: [string, (labelled: string) => Promise<void>][] = [
      ['a card that reads the labelled link alone', (labelled) => visit(labelled, [], null)],
      [
        'the own link’s card, its other link known only later',
        async () => {
          reload();
          const show = (others: string[]) => (
            <ResourceModerationScope uri={URI} spellings={others} spellingsByUri own={others.length > 0 ? URI : null}>
              <ResourceMediaGate>
                <Media />
              </ResourceMediaGate>
            </ResourceModerationScope>
          );
          const shown = render(show([]));
          await answer[URI]([]);
          shown.rerender(show([ALIAS]));
          await answer[ALIAS]([]);
          shown.unmount();
        },
      ],
      ['the own link’s page', () => visit(URI, [ALIAS], null)],
      ['the share link’s card', () => visit(ALIAS, [URI], null)],
    ];

    describe.each([
      ['the own link', URI],
      ['the share link', ALIAS],
    ])('on %s', (_on, labelled) => {
      describe.each([
        ['the own link', URI, true],
        ['the share link', ALIAS, true],
        ['the labelled link, before its card is read', labelled, false],
      ])('revealed on %s', (_revealedOn, revealedOn, hasCard) => {
        it.each(READERS)('blurs again after %s read it gone, whichever link is opened first', async (_reader, read) => {
          const others = hasCard ? [other(revealedOn)] : [];
          await visit(revealedOn, others, labelled, tap);
          await read(labelled);
          expect(await reveals()).toEqual([]);

          for (const uri of [labelled, ALIAS, URI]) {
            await visit(uri, uri === labelled ? [] : [other(uri)], labelled, async () => {
              expect(overlay()).toBeInTheDocument();
              expect(onMedia).not.toHaveBeenCalled();
            });
          }
          expect(await reveals()).toEqual([]);
        });
      });

      it('stays revealed while the label is there, also after the other link alone is read without it', async () => {
        await visit(ALIAS, [URI], labelled, tap);
        await visit(other(labelled), [], null);
        for (const uri of [URI, ALIAS]) {
          await visit(uri, [other(uri)], labelled, async () => {
            expect(media()).toBeInTheDocument();
            expect(onMedia).toHaveBeenCalledTimes(1);
          });
        }
      });

      it.each([
        ['the own link', LINKS],
        ['the share link', [ALIAS, URI]],
      ])('blurs where the label is on the other link alone now, %s opened first', async (_first, order) => {
        await visit(ALIAS, [URI], labelled, tap);
        // Each card reads both links at once: no read before says the first is without it
        for (const uri of order) {
          await visit(uri, [other(uri)], other(labelled), async () => expect(overlay()).toBeInTheDocument());
        }
        expect(await reveals()).toEqual([]);
      });

      it('forgets the first of two labels once a read finds it gone, the second still there', async () => {
        reload();
        const shown = open(URI, [ALIAS]);
        for (const link of LINKS) await answer[link](['nudity']);
        await tap();
        shown.unmount();

        await visit(URI, [ALIAS], other(labelled), async () => expect(media()).toBeInTheDocument());
        await visit(URI, [ALIAS], labelled, async () => expect(overlay()).toBeInTheDocument());
      });
    });

    it('does not show the own link, labelled itself, for a reveal of a label on a link its page does not read', async () => {
      await visit(ALIAS, [URI], ALIAS, tap);
      reload();
      const page = open(URI);
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      await answer[URI](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      page.unmount();
    });

    it('blurs a share link labelled itself, for a reveal of the own link’s label, where that link is not read', async () => {
      await visit(URI, [], URI, tap);
      reload();
      const shown = feedCard();
      await settle();
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      shown.unmount();
      // The own link's reveal is of its own label, and stands
      await visit(URI, [], URI, async () => expect(media()).toBeInTheDocument());
    });

    it.each([
      ['its own link', LINKS],
      ['the share link', [ALIAS, URI]],
    ])(
      'keeps the reveal of one of two labels on the page that reads both, %s answering first',
      async (_first, order) => {
        reload();
        const feed = feedCard();
        await answer[ALIAS](['nudity']);
        await tap();
        feed.unmount();

        reload();
        const page = open(URI, [ALIAS]);
        await settle();
        for (const link of order) await answer[link](['nudity']);
        expect(media()).toBeInTheDocument();
        expect(overlay()).toBeNull();
        // Loaded once: not taken away while the second link is still read
        expect(onMedia).toHaveBeenCalledTimes(1);
        page.unmount();
      },
    );

    it('keeps the own link’s label revealed by a tap on a card that finds the share link’s label gone', async () => {
      await visit(URI, [], URI);
      reload();
      const labelledCard = feedCard();
      await answer[ALIAS](['nudity']);
      labelledCard.unmount();

      reload();
      const card = feedCard();
      await answer[ALIAS]([]);
      expect(overlay()).toBeInTheDocument();
      await tap();
      card.unmount();
      for (const reveal of await reveals()) expect(reveal.labelled).toEqual([URI]);
      await visit(URI, [], URI, async () => expect(media()).toBeInTheDocument());
    });

    it('stays blurred where its read fails and the own link’s reveal is of another label', async () => {
      const record = { type: ModerationType.RESOURCE, created_at: 1 };
      await ModerationModel.table.bulkPut([
        { ...record, id: URI, is_blurred: false, scope: toModerationResourceScope(URI), labelled: [URI] },
        { ...record, id: ALIAS, is_blurred: true, scope: toModerationResourceScope(ALIAS), labelled: [ALIAS] },
      ]);
      reload();
      const card = feedCard();
      await answer[ALIAS]('fails');
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      card.unmount();
    });

    /** As many other labels as one read answers with: the moderator's may be past them. */
    const CUT = Array.from({ length: 20 }, (_, index) => `label-${index}`);

    describe('beside a blur of the other link’s own label', () => {
      it.each([
        ['the share link answers first', [ALIAS, URI], { [ALIAS]: [], [URI]: ['nudity'] }],
        ['the own link answers first', LINKS, { [ALIAS]: [], [URI]: ['nudity'] }],
        ['the share link’s read is cut', [ALIAS, URI], { [ALIAS]: CUT, [URI]: ['nudity'] }],
        ['the own link’s read is cut', [ALIAS, URI], { [ALIAS]: [], [URI]: CUT }],
        ['the own link’s read fails', [ALIAS, URI], { [ALIAS]: [], [URI]: 'fails' }],
        ['both reads fail', [ALIAS, URI], { [ALIAS]: 'fails', [URI]: 'fails' }],
      ] as [string, string[], Record<string, string[] | 'fails'>][])(
        'mounts nothing on the share link it was made on, where %s, until a tap, which is of both',
        async (_name, order, labels) => {
          await visit(ALIAS, [URI], ALIAS, tap);
          await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());

          reload();
          const card = open(ALIAS, [URI]);
          await settle();
          for (const link of order) {
            expect(media()).toBeNull();
            await answer[link](labels[link]);
          }
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          await tap();
          card.unmount();
          await visit(URI, [], URI, async () => expect(media()).toBeInTheDocument());
        },
      );

      it.each([
        ['is cut', CUT],
        ['fails', 'fails'],
      ] as [string, string[] | 'fails'][])(
        'mounts nothing on the share link where the own link was revealed and its read %s, until it is without the label',
        async (_name, labels) => {
          await visit(URI, [], URI, tap);
          const read = async (answered: string[] | 'fails', then: () => void) => {
            reload();
            const card = feedCard();
            await settle();
            expect(media()).toBeNull();
            await answer[ALIAS](answered);
            then();
            card.unmount();
          };
          const isHeld = () => {
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
          };
          await read(['nudity'], isHeld);
          await read(labels, isHeld);
          await read([], () => expect(media()).toBeInTheDocument());
        },
      );
    });

    it('is of the label stored for the own link too, tapped on a card that does not ask for that link', async () => {
      await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
      reload();
      const card = feedCard();
      await answer[ALIAS](['nudity']);
      await tap();
      card.unmount();
      for (const uri of LINKS) await visit(uri, [], uri, async () => expect(media()).toBeInTheDocument());
    });

    describe('on the card that was tapped, still on the page', () => {
      const readAgain = async (labels: Record<string, string[]>) => {
        expectReads();
        for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        for (const link of LINKS) await answer[link](labels[link]);
      };
      const tapOn = async (labels: Record<string, string[]>) => {
        reload();
        open(ALIAS, [URI]);
        for (const link of LINKS) await answer[link](labels[link]);
        await tap();
      };

      it.each([
        ['the own link to the share link', URI, ALIAS],
        ['the share link to the own link', ALIAS, URI],
      ])('blurs once the label moved from %s, with no answer without one in between', async (_name, from, to) => {
        await tapOn({ [URI]: [], [ALIAS]: [], [from]: ['nudity'] });
        await readAgain({ [from]: [], [to]: ['nudity'] });
        expect(overlay()).toBeInTheDocument();
        expect(media()).toBeNull();
        expect(await reveals()).toEqual([]);
      });

      it('keeps its media loaded while the label is where it was', async () => {
        await tapOn({ [URI]: ['nudity'], [ALIAS]: [] });
        await readAgain({ [URI]: ['nudity'], [ALIAS]: ['other'] });
        await readAgain({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
      });

      it('blurs once the label it was tapped for is set again, beside another link’s that was not read', async () => {
        await visit(URI, [], URI);
        reload();
        feedCard();
        await answer[ALIAS](['nudity']);
        await tap();
        for (const labels of [[], ['nudity']]) {
          expectReads();
          void NexusResourceService.fetchTagsByUri({ uri: ALIAS, fresh: true }).catch(() => {});
          await settle();
          await answer[ALIAS](labels);
          expect(Boolean(media())).toBe(labels.length === 0);
        }
        expect(overlay()).toBeInTheDocument();
      });

      it.each([
        ['the own link', 'its own', LINKS],
        ['the share link', 'its own', [ALIAS, URI]],
        ['the own link', 'a wider', LINKS],
        ['the share link', 'a wider', [ALIAS, URI]],
      ])(
        'is loaded once while both are read again, %s first, the old blur of %s read gone',
        async (_first, read, order) => {
          await visit(ALIAS, [URI], ALIAS, tap);
          await visit(URI, [], URI);
          if (read === 'a wider')
            await ModerationModel.table.update(URI, { scope: toModerationResourceScope(URI, [ALIAS]) });
          reload();
          open(ALIAS, [URI]);
          await answer[ALIAS](['nudity']);
          expect(media()).toBeNull();
          await answer[URI]([]);
          expect(media()).toBeInTheDocument();
          expect(await ModerationModel.table.get(URI)).not.toMatchObject({ is_blurred: true });

          for (let round = 0; round < 2; round += 1) {
            expectReads();
            for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
            await settle();
            for (const link of order) await answer[link](link === ALIAS ? ['nudity'] : []);
          }
          expect(media()).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(1);
        },
      );

      it('forgets the first of two labels once it is gone', async () => {
        await tapOn({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
        await readAgain({ [URI]: [], [ALIAS]: ['nudity'] });
        expect(media()).toBeInTheDocument();
        await readAgain({ [URI]: ['nudity'], [ALIAS]: [] });
        expect(overlay()).toBeInTheDocument();
      });
    });

    it('keeps the reveal made on the page when the other labelled link is revealed too', async () => {
      await visit(URI, [], URI, tap);
      reload();
      const feed = feedCard();
      await answer[ALIAS](['nudity']);
      await tap();
      feed.unmount();
      await visit(URI, [], URI, async () => expect(media()).toBeInTheDocument());
      await visit(ALIAS, [], ALIAS, async () => expect(media()).toBeInTheDocument());
    });

    it.each(['is not asked for', 'fails'])(
      'ends it on a card whose other link %s, by the labelled link’s own answer',
      async (other) => {
        const show = () => (other === 'fails' ? open(ALIAS, [URI]) : feedCard());
        const read = async (labels: string[], then: () => Promise<void> | void) => {
          reload();
          const shown = show();
          await answer[ALIAS](labels);
          if (other === 'fails') await answer[URI]('fails');
          await then();
          shown.unmount();
        };
        await read(['nudity'], tap);
        await read([], () => {});
        expect(await reveals()).toEqual([]);
        await read(['nudity'], () => {
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
        });
      },
    );

    it('leaves no reveal of a label this read has found gone, tapped while a wider read’s blur is left', async () => {
      const third = 'https://third.example/1';
      await ModerationModel.table.put({
        id: URI,
        type: ModerationType.RESOURCE,
        is_blurred: true,
        created_at: 1,
        scope: toModerationResourceScope(URI, [third], true),
        labelled: [URI],
      });
      await visit(ALIAS, [URI], null, async () => {
        expect(overlay()).toBeInTheDocument();
        await tap();
      });
      expect(await reveals()).toEqual([]);
      await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
    });

    it('shows the own link’s page, without a label itself, once it is read', async () => {
      await visit(ALIAS, [URI], ALIAS, tap);
      await visit(URI, [], null, async () => expect(media()).toBeInTheDocument());
      // The label is still on the share link: its reveal stands
      await visit(ALIAS, [URI], ALIAS, async () => expect(media()).toBeInTheDocument());
    });
  });

  it('keeps a blur stored under the link where the own link’s record cannot be read', async () => {
    await store();
    const get = ModerationModel.table.get.bind(ModerationModel.table);
    vi.spyOn(ModerationModel.table, 'get').mockImplementation(((id: string) =>
      id === ALIAS ? Promise.reject(new Error('unreadable')) : get(id)) as never);
    card(true, ALIAS);
    await answer[URI]([]);
    await answer[ALIAS]('fails');

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
  });

  // The share link is cleaned of its tracking before it is acted on, and Pinakes names only the raw one: the own
  // link's page never reads the link the share card read its tags on.
  it('ends the blur of a tracked share link once the page of its own link reads all it knows without the label', async () => {
    const raw = 'https://youtu.be/x4maoo4A3x4?si=TRACKED';
    const uri = 'https://www.youtube.com/watch?v=x4maoo4A3x4';
    const video = { uri, refs: [raw], aliases: [raw] };
    const share = getResourceTarget(video, raw);
    const page = getResourceTarget(video, uri);
    const all = [share.uri, ...share.spellings];
    expect(page.spellings).not.toContain(share.uri);
    const show = ({ uri: link, spellings }: typeof share) =>
      render(
        <ResourceModerationScope uri={link} spellings={spellings} spellingsByUri own={getResourceOwnLink(video)}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
    expectReads(all);
    const first = show(share);
    for (const link of all) await answer[link](link === page.uri ? ['nudity'] : []);
    expect(overlay()).toBeInTheDocument();
    first.unmount();

    // The label is removed, and the page opened after a reload.
    nexusQueryClient.clear();
    expectReads(all);
    show(page);
    expect(onMedia).not.toHaveBeenCalled();
    for (const link of [page.uri, ...page.spellings]) await answer[link]([]);
    await waitFor(() => expect(media()).toBeInTheDocument());
    expect(await ModerationModel.table.get(page.uri)).toBeUndefined();
  });

  it('ends a reveal made on a tracked share link once the page of its own link reads its label gone', async () => {
    const raw = 'https://youtu.be/x4maoo4A3x4?si=TRACKED';
    const uri = 'https://www.youtube.com/watch?v=x4maoo4A3x4';
    const video = { uri, refs: [raw], aliases: [raw] };
    const share = getResourceTarget(video, raw);
    const page = getResourceTarget(video, uri);
    const visit = async ({ uri: link, spellings }: typeof share, isLabelled: boolean, then?: () => Promise<void>) => {
      nexusQueryClient.clear();
      expectReads([link, ...spellings]);
      onMedia.mockClear();
      const shown = render(
        <ResourceModerationScope uri={link} spellings={spellings} spellingsByUri own={getResourceOwnLink(video)}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
      for (const read of [link, ...spellings]) await answer[read](isLabelled && read === page.uri ? ['nudity'] : []);
      await then?.();
      shown.unmount();
    };
    await visit(share, true, async () => {
      await act(async () => overlay()!.click());
      await settle();
    });
    expect(await ModerationModel.table.get(share.uri)).toMatchObject({ is_blurred: false });

    await visit(page, false);
    for (const target of [page, share, page]) {
      await visit(target, true, async () => {
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
      });
    }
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
