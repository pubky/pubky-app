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
