import { type ReactNode, useEffect } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
import { db } from '@/database/franky/franky';
import { clearAllQueryClients } from '@/libs/query-client/query-client.factory';
import { ModerationModel } from '@/models/moderation/moderation';
import { toLinkRecordId, toResourceRecordId, toResourceRecordPrefix } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { getResourceOwnLink, getResourceTarget } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceMediaGate, ResourceModerationScope } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { LocalModerationService } from '@/services/local/moderation/moderation';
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
  /** What is kept for the cards on a link: the links with the label there, and whether one of them is blurred. */
  const storedFor = async (resource: string) => {
    const records = await ModerationModel.table.where('id').startsWith(toResourceRecordPrefix(resource)).toArray();
    if (records.length === 0) return undefined;
    return {
      is_blurred: records.some((record) => record.is_blurred),
      labelled: records.map(({ link }) => link),
      along: records.filter((record) => record.is_shown_along).map(({ link }) => link),
    };
  };
  const stored = () => storedFor(URI);
  /** How many labels are stored, on any link for any resource; not the links kept as gone. */
  const countLabels = () => ModerationModel.table.where('type').equals(ModerationType.RESOURCE).count();
  const put = (resource: string, link: string, isBlurred = true) =>
    ModerationModel.table.put({
      id: toResourceRecordId(resource, link),
      type: ModerationType.RESOURCE,
      link,
      is_blurred: isBlurred,
      created_at: 1,
    });
  /** The record an earlier page load kept: the label was found on `link`, one of the card's. */
  const store = (link = ALIAS) => put(URI, link);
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

  describe('blurred, the read of its other link having failed, while both are read again', () => {
    /** Another reader of the two links (a card's footer after a write) reads them again. */
    const readAgain = async () => {
      expectReads();
      for (const uri of LINKS) {
        void NexusResourceService.fetchTagsByUri({ uri, viewerId: null, fresh: true }).catch(() => {});
      }
      await settle();
    };
    beforeEach(async () => {
      card();
      await answer[URI](['nudity']);
      await answer[ALIAS]('fails');
      expect(overlay()).toBeInTheDocument();
      expect(NexusResourceService.getCachedTags({ uri: ALIAS, viewerId: null })).toBeUndefined();
      await readAgain();
      // The label is gone from the first link, and may have moved to the other, of which no answer is kept
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('mounts nothing where the other link answers with the label', async () => {
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
    });

    it.each([[[]], ['fails']] as const)('mounts its media, once, where it answers %j', async (labels) => {
      await answer[ALIAS](labels as [] | 'fails');
      expect(media()).toBeInTheDocument();
      expect(onMedia).toHaveBeenCalledTimes(1);
    });
  });

  describe('blurred, the read of its other link having failed, while another card’s footer reads that one in a batch', () => {
    /** Settles the batch of the other link: its labels, or nothing said of it. */
    let answerOther: (labels: TLabel[] | null) => Promise<void>;
    const toResponse = (views: unknown[]) =>
      new Response(JSON.stringify(views), { headers: { 'Content-Type': 'application/json' } });
    const toView = (uri: string, labels: TLabel[]) => {
      const { resource, ...rest } = body(uri, labels);
      return { details: resource, ...rest };
    };
    /** Names no link that was asked for: those it leaves out are not known to be untagged. */
    const STRANGER = toView('https://elsewhere.example/x', []);

    beforeEach(async () => {
      NexusResourceService.clearBatch();
      answerBatch = async (uris) =>
        toResponse([
          ...(uris.includes(URI) ? [toView(URI, ['nudity'])] : []),
          ...(uris.includes(ALIAS) ? [STRANGER] : []),
        ]);
      card(false);
      await waitFor(() => expect(overlay()).toBeInTheDocument());
      await answer[ALIAS]('fails');
      expect(NexusResourceService.getCachedTags({ uri: ALIAS, viewerId: null })).toBeUndefined();

      answerBatch = (uris) =>
        uris.includes(ALIAS)
          ? new Promise((resolve) => {
              answerOther = async (labels) => {
                resolve(toResponse([labels ? toView(ALIAS, labels) : STRANGER]));
                await settle();
              };
            })
          : Promise.resolve(toResponse([toView(URI, [])]));
      vi.mocked(globalThis.fetch).mockClear();
      void TagController.fetchResourceTags({ uri: ALIAS, viewerId: null, byIdsOnly: true });
      await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
      // The card's own link alone is read again, by a reader of its own: its label is gone
      await act(() => TagController.fetchResourceTags({ uri: URI, viewerId: null, fresh: true }));
      await settle();
      expect(NexusResourceService.getCachedTags({ uri: URI, viewerId: null })).toEqual([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('mounts nothing where the batch answers with the label', async () => {
      await answerOther(['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
    });

    it.each([[[]], [null]])('mounts its media, once, where it answers %j', async (labels) => {
      await answerOther(labels);
      expect(media()).toBeInTheDocument();
      expect(onMedia).toHaveBeenCalledTimes(1);
    });
  });

  it.each<[TLabel[] | 'fails', number]>([
    [['nudity'], 0],
    [[], 1],
    ['fails', 1],
  ])(
    'holds a new card’s media while a page left before still reads its other link, not asked for here (%j)',
    async (labels, mounts) => {
      const page = card();
      await settle();
      page.unmount();
      await answer[URI]([]);
      card(false);
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      await answer[ALIAS](labels);
      expect(onMedia).toHaveBeenCalledTimes(mounts);
      if (mounts === 0) expect(overlay()).toBeInTheDocument();
      else expect(media()).toBeInTheDocument();
    },
  );

  describe('the label found on its other link only after its page was left', () => {
    const SHARE = 'https://share.example/s/2';
    /** A card as a feed shows it, on a Nexus without `by_ids`: it asks for `uri` alone. */
    const feedCard = (uri = URI, spellings: string[] = [ALIAS], own: string | null = null) =>
      render(
        <ResourceModerationScope uri={uri} spellings={spellings} own={own}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
    const reload = () => {
      nexusQueryClient.clear();
      expectReads([...LINKS, SHARE]);
      vi.mocked(globalThis.fetch).mockClear();
    };
    const tap = async () => {
      await act(async () => overlay()!.click());
      await settle();
    };
    const leaveEarly = async (first: TLabel[] = []) => {
      const page = card();
      await answer[URI](first);
      page.unmount();
      await answer[ALIAS](['nudity']);
      reload();
      onMedia.mockClear();
    };

    it('holds the media of a card that lists that link but does not ask for it, until a tap', async () => {
      await leaveEarly();
      const feed = feedCard();
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => String(input).includes('share.example'))).toBe(
        false,
      );

      await tap();
      expect(onMedia).toHaveBeenCalledTimes(1);
      feed.unmount();
      // The reveal is kept, also where the page then reads that link with the label still there
      for (const spellingsByUri of [false, true]) {
        reload();
        onMedia.mockClear();
        const next = card(spellingsByUri);
        await answer[URI]([]);
        if (spellingsByUri) await answer[ALIAS](['nudity']);
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        next.unmount();
      }
    });

    it.each([
      ['a link in a text, which knows no other', URI, [], null, 0],
      ['a share link of it, by the own link', SHARE, [], URI, 0],
      ['another resource', SHARE, [], null, 1],
    ])('holds the media of the resource’s other cards (%s)', async (_on, uri, spellings, own, mounts) => {
      await leaveEarly();
      feedCard(uri, spellings, own);
      await answer[uri]([]);
      expect(onMedia).toHaveBeenCalledTimes(mounts);
    });

    it('holds it by the finding of the link alone, read by a card of its own', async () => {
      const text = feedCard(ALIAS, []);
      await settle();
      text.unmount();
      await answer[ALIAS](['nudity']);
      await ModerationModel.table.where('type').equals(ModerationType.RESOURCE).delete();
      reload();
      feedCard();
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
    });

    it('lets go of it once that link answers without the label, whoever reads it', async () => {
      await leaveEarly();
      const feed = feedCard();
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      const text = feedCard(ALIAS, []);
      await answer[ALIAS]([]);
      expect(overlay()).toBeNull();
      // The two cards' media, each once
      expect(onMedia).toHaveBeenCalledTimes(2);
      feed.unmount();
      text.unmount();
      reload();
      feedCard();
      await answer[URI]([]);
      expect(media()).toBeInTheDocument();
      expect(await countLabels()).toBe(0);
    });

    it.each([
      ['a link in a text, which knows no other', URI, [] as string[], null],
      ['a card that lists that link', URI, [ALIAS], null],
    ])('holds the media of a card opened before the links answer: %s', async (_on, uri, spellings, own) => {
      const page = card();
      await settle();
      page.unmount();
      feedCard(uri, spellings, own);
      await answer[ALIAS](['nudity']);
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it.each([
      ['the first answer of the session', false, null],
      ['the first answer of the session, a footer reading another link', false, 'https://else.example/1'],
      ['a batch with a footer’s read of another link', true, 'https://else.example/1'],
      ['a batch with a footer’s read of the first link', true, URI],
    ])('holds it where Nexus reads its links in batches: %s', async (_on, isServed, footerLink) => {
      NexusResourceService.clearBatch();
      const toView = (uri: string, labels: TLabel[]) => {
        const { resource, ...rest } = body(uri, labels);
        return { details: resource, ...rest };
      };
      const batches: { uris: string[]; send: () => Promise<void> }[] = [];
      answerBatch = (uris) =>
        new Promise((resolve) => {
          const views = uris.map((uri) => toView(uri, uri === ALIAS ? ['nudity'] : []));
          const response = new Response(JSON.stringify(views), { headers: { 'Content-Type': 'application/json' } });
          batches.push({
            uris,
            send: async () => {
              resolve(response);
              await settle();
            },
          });
        });
      const isRead = (uri: string) => batches.some(({ uris }) => uris.includes(uri));
      if (isServed) {
        const first = feedCard(SHARE, []);
        await waitFor(() => expect(batches).toHaveLength(1));
        await batches.shift()!.send();
        first.unmount();
        onMedia.mockClear();
      }
      const readFooter = () =>
        void (footerLink && TagController.fetchResourceTags({ uri: footerLink, viewerId: null, byIdsOnly: true }));
      readFooter();
      const page = card(false);
      await waitFor(() => expect(isRead(URI)).toBe(true));
      page.unmount();
      while (!isRead(ALIAS)) {
        await batches.shift()!.send();
        await waitFor(() => expect(batches.length).toBeGreaterThan(0));
      }
      while (batches.length > 0) await batches.shift()!.send();
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
      expect(onMedia).not.toHaveBeenCalled();
    });

    it.each([
      ['without the label', [] as TLabel[]],
      ['not at all', 'fails' as const],
      ['once it is asked, which this card does not', null],
    ])(
      'stores nothing of a later answer for a page whose reads are over, that link having answered %s',
      async (_on, first) => {
        const text = feedCard(URI, []);
        await answer[URI](['nudity']);
        await tap();
        text.unmount();
        reload();
        const page = card(first !== null);
        await settle();
        page.unmount();
        if (first) await answer[ALIAS](first);
        await answer[URI](['nudity']);
        expectReads();
        const other = feedCard(ALIAS, []);
        if (first !== null) void TagController.fetchResourceTags({ uri: ALIAS, viewerId: null, fresh: true });
        await settle();
        await answer[ALIAS](['nudity']);
        expect(await storedFor(URI)).toMatchObject({ labelled: [URI] });
        other.unmount();
        reload();
        onMedia.mockClear();
        card();
        for (const link of LINKS) await answer[link](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
      },
    );

    it('stores nothing for a page left by another viewer', async () => {
      const page = card();
      await answer[URI]([]);
      page.unmount();
      useAuthStore.setState({ currentUserPubky: 'viewer-pubky' });
      expectReads();
      const text = feedCard(ALIAS, []);
      await answer[ALIAS](['nudity']);
      expect(await stored()).toBeUndefined();
      text.unmount();
    });

    it('stays blurred where it was stored so, whatever else the viewer has revealed, by a page left before it is read', async () => {
      const text = feedCard(URI, []);
      await answer[URI](['nudity']);
      await tap();
      text.unmount();
      const other = feedCard(ALIAS, []);
      await answer[ALIAS](['nudity']);
      other.unmount();
      reload();
      card().unmount();
      for (const link of LINKS) await answer[link](['nudity']);
      expect(await stored()).toMatchObject({ is_blurred: true, along: [] });
      reload();
      onMedia.mockClear();
      const feed = feedCard();
      await answer[URI](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      await tap();
      feed.unmount();
    });

    it('is stored for the resource where the page is left while that link is read once more', async () => {
      const page = card();
      await answer[URI]([]);
      await answer[ALIAS]([]);
      expect(media()).toBeInTheDocument();
      expectReads();
      void TagController.fetchResourceTags({ uri: ALIAS, viewerId: null, fresh: true });
      await settle();
      page.unmount();
      await answer[ALIAS](['nudity']);
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
    });

    it('blurs a card that has read the link without the label before another tab found it there', async () => {
      const page = card();
      await answer[URI]([]);
      await answer[ALIAS]([]);
      expect(media()).toBeInTheDocument();
      const find = async () => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        await act(() => LocalModerationService.keepLabelsFound([{ link: ALIAS, answeredAt: Date.now() }]));
        await settle();
      };
      await find();
      expect(overlay()).toBeInTheDocument();
      expect(await stored()).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
      await tap();
      page.unmount();

      // Gone by the first of two answers, and there again before the second: the reveal is over
      reload();
      onMedia.mockClear();
      card();
      await answer[ALIAS]([]);
      await find();
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('shows nothing by an old reveal while the end of that is still to be stored', async () => {
      await leaveEarly();
      const feed = feedCard();
      await answer[URI]([]);
      await tap();
      feed.unmount();
      reload();
      onMedia.mockClear();
      let go = () => {};
      const held = new Promise<void>((resolve) => (go = resolve));
      const end = vi.spyOn(LocalModerationService, 'endResourceLabels').mockReturnValue(held);
      card();
      await answer[ALIAS]([]);
      await new Promise((resolve) => setTimeout(resolve, 2));
      await act(() => LocalModerationService.keepLabelsFound([{ link: ALIAS, answeredAt: Date.now() }]));
      await settle();
      await answer[URI]([]);
      const [isHeld, mounts] = [overlay() !== null, onMedia.mock.calls.length];
      // Before anything is expected: the notes of the tests to come wait for it
      end.mockRestore();
      go();
      await settle();
      expect([isHeld, mounts]).toEqual([true, 0]);
    });

    it('keeps the tap on it also where the blur itself could not be stored', async () => {
      await LocalModerationService.keepLabelsFound([{ link: ALIAS, answeredAt: 5 }]);
      await LocalModerationService.endResourceLabels([{ link: ALIAS, answeredAt: 6 }]);
      await LocalModerationService.keepLabelsFound([{ link: ALIAS, answeredAt: 7 }]);
      const sync = vi.spyOn(ModerationController, 'syncResource').mockRejectedValue(new Error('full'));
      feedCard();
      await answer[URI]([]);
      expect(await countLabels()).toBe(0);
      await tap();
      expect(await stored()).toMatchObject({ is_blurred: false, labelled: [ALIAS] });
      sync.mockRestore();
    });

    it('holds it again where the label was gone, and found again with nobody there, after a reveal', async () => {
      await leaveEarly();
      const feed = feedCard();
      await answer[URI]([]);
      await tap();
      feed.unmount();
      for (const labels of [[], ['nudity']]) {
        expectReads();
        void TagController.fetchResourceTags({ uri: ALIAS, viewerId: null, fresh: true });
        await settle();
        await answer[ALIAS](labels);
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      reload();
      onMedia.mockClear();
      feedCard();
      await answer[URI]([]);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
    });

    it('is shown along with the label of the first link, where the viewer had revealed that', async () => {
      const page = card();
      await answer[URI](['nudity']);
      await tap();
      page.unmount();
      await answer[ALIAS](['nudity']);
      expect(await stored()).toMatchObject({ is_blurred: false, along: [ALIAS] });
      reload();
      onMedia.mockClear();
      feedCard();
      await answer[URI](['nudity']);
      expect(media()).toBeInTheDocument();
      expect(onMedia).toHaveBeenCalledTimes(1);
    });

    it('asks nothing more by leaving: neither of a card that has read its links, nor of one still reading', async () => {
      const page = card();
      await settle();
      const calls = vi.mocked(globalThis.fetch).mock.calls.length;
      page.unmount();
      await answer[URI]([]);
      await answer[ALIAS]([]);
      card().unmount();
      await settle();
      expect(vi.mocked(globalThis.fetch).mock.calls).toHaveLength(calls);
      // Nor of the link that has failed
      reload();
      const failed = card();
      await answer[URI]('fails');
      const asked = vi.mocked(globalThis.fetch).mock.calls.length;
      failed.unmount();
      await answer[ALIAS]([]);
      expect(vi.mocked(globalThis.fetch).mock.calls).toHaveLength(asked);
      expect(await ModerationModel.table.count()).toBe(0);
    });
  });

  it.each([
    ['its own link alone', [] as string[], URI],
    ['the other link', [ALIAS], ALIAS],
  ])(
    'shows a new card’s media at once by the answers kept, %s being read again and that failing',
    async (_on, others, link) => {
      const show = (spellingsByUri: boolean) =>
        render(
          <ResourceModerationScope uri={URI} spellings={others} spellingsByUri={spellingsByUri} own={null}>
            <ResourceMediaGate>
              <Media />
            </ResourceMediaGate>
          </ResourceModerationScope>,
        );
      const first = show(true);
      await answer[URI]([]);
      await answer[ALIAS]([]);
      first.unmount();
      onMedia.mockClear();
      expectReads();
      void NexusResourceService.fetchTagsByUri({ uri: link, viewerId: null, fresh: true }).catch(() => {});
      await settle();
      show(false);
      await settle();
      expect(media()).toBeInTheDocument();
      await answer[link]('fails');
      expect(media()).toBeInTheDocument();
      expect(onMedia).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the media of a clear card while another reader reads its other link', async () => {
    card();
    await answer[URI]([]);
    await answer[ALIAS]([]);
    expect(media()).toBeInTheDocument();
    expectReads();
    void NexusResourceService.fetchTagsByUri({ uri: ALIAS, viewerId: null, fresh: true }).catch(() => {});
    await settle();
    expect(media()).toBeInTheDocument();
    await answer[ALIAS]('fails');
    expect(media()).toBeInTheDocument();
    expect(onMedia).toHaveBeenCalledTimes(1);
  });

  it('lets go of a blur whose other link’s read waits, its next try paused by a hidden tab', async () => {
    card();
    await answer[URI](['nudity']);
    await answer[ALIAS]('fails');
    expect(overlay()).toBeInTheDocument();
    expectReads();
    const read = vi.mocked(globalThis.fetch).getMockImplementation()!;
    // A failure that is tried again, unlike `answer`'s
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) =>
      new URL(String(input)).searchParams.get('uri') === ALIAS ? new Response('', { status: 503 }) : read(input, init),
    );
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    for (const uri of LINKS) {
      void NexusResourceService.fetchTagsByUri({ uri, viewerId: null, fresh: true }).catch(() => {});
    }
    await settle();
    await answer[URI]([]);
    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();

    await waitFor(() => expect(media()).toBeInTheDocument(), { timeout: 4000 });
    await settle();
    expect(onMedia).toHaveBeenCalledTimes(1);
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

    it('keeps a blurred card so while the link that had the label is without it and the other is read', async () => {
      card();
      await answer[URI](['nudity']);
      await answer[ALIAS]([]);
      expect(overlay()).toBeInTheDocument();
      await expire();

      card();
      await answer[URI](['music']);
      expect(media()).toBeNull();
      expect(overlay()).toBeInTheDocument();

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
    await store(URI);
    card();
    await answer[URI]([{ label: 'nudity', taggers: ['a', 'b', 'c', 'd', 'e'], taggers_count: 6 }]);
    await answer[ALIAS]([{ label: 'nudity', taggers: ['f'], taggers_count: 1 }]);

    expect(overlay()).toBeInTheDocument();
    expect(onMedia).not.toHaveBeenCalled();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });

  it('keeps a stored blur when the label has more taggers than Nexus lists, the moderator not among them', async () => {
    await store(URI);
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
    const storeOwn = () => put(ALIAS, ALIAS);
    const storedOwn = () => storedFor(ALIAS);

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
      onMedia.mockClear();
      card(false, ALIAS);
      await settle();
      // The label revealed is the own link's: this one's may still be found
      expect(onMedia).not.toHaveBeenCalled();
      expect(overlay()).toBeNull();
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
      await act(async () => ModerationModel.table.clear());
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
      await put(ALIAS, ALIAS, false);
      const first = card(true, ALIAS);
      await answer[URI]([]);
      await answer[ALIAS]([]);
      await waitFor(async () => expect(await countLabels()).toBe(0));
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

    it('holds what comes with the card once another reader has ended the reveal tapped here, until the other link answers', async () => {
      const { show, rerender } = lateCard();
      rerender(show(false, 'preview'));
      await answer[URI](['nudity']);
      await act(async () => overlay()!.click());
      await settle();
      await act(() => ModerationController.endResourceLabels([{ link: URI, answeredAt: Date.now() }]));
      await settle();
      // The answer tapped for is the same here
      expect(media()).toBeInTheDocument();
      onMedia.mockClear();

      rerender(show(true, 'cover'));
      await settle();
      expect(onMedia).not.toHaveBeenCalled();
      await answer[ALIAS](['nudity']);
      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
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
      await waitFor(async () => expect(await countLabels()).toBe(0));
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

    it.each([
      ['says nothing of another resource', [], true],
      // As a read of its tags does: the label is known to be on one of this one's links
      ['blurs another resource that has the link too', [ALIAS], false],
    ])('%s', async (_name, spellings, isShown) => {
      await findOnShareLink();
      const other = 'https://other.example/track/2';
      answers.set(other, Promise.resolve(new Response(JSON.stringify(body(other, [])))));
      render(
        <ResourceModerationScope uri={other} spellings={spellings} own={other}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>,
      );
      await settle();
      expect(Boolean(media())).toBe(isShown);
      expect(Boolean(overlay())).toBe(!isShown);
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
    /** The share link alone is read again. */
    const readShare = async (labels: string[]) => {
      expectReads();
      void NexusResourceService.fetchTagsByUri({ uri: ALIAS, fresh: true }).catch(() => {});
      await settle();
      await answer[ALIAS](labels);
    };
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
      for (const reveal of await reveals()) expect(reveal.link).toBe(URI);
      await visit(URI, [], URI, async () => expect(media()).toBeInTheDocument());
    });

    it('stays blurred where its read fails and the own link’s reveal is of another label', async () => {
      await put(URI, URI, false);
      await put(ALIAS, ALIAS);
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

    describe('on a share link whose own link, stored blurred, is known only once its card is read', () => {
      /** The card's media comes with the card, which names the own link. */
      const show = (hasCard: boolean, byUri: boolean) => (
        <ResourceModerationScope
          uri={ALIAS}
          spellings={hasCard ? [URI] : []}
          spellingsByUri={byUri}
          own={hasCard ? URI : null}
        >
          {hasCard && (
            <ResourceMediaGate>
              <Media />
            </ResourceMediaGate>
          )}
        </ResourceModerationScope>
      );

      it.each([
        ['both links answer, the share link first', true, [ALIAS, URI], { [ALIAS]: [], [URI]: ['nudity'] }],
        ['both links answer, the own link first', true, LINKS, { [ALIAS]: [], [URI]: ['nudity'] }],
        ['the own link’s read fails', true, [ALIAS, URI], { [ALIAS]: [], [URI]: 'fails' }],
        ['the own link is not asked for', false, [ALIAS], { [ALIAS]: [] }],
        ['the own link is not asked for and the read is cut', false, [ALIAS], { [ALIAS]: CUT }],
        ['the own link is not asked for and the read fails', false, [ALIAS], { [ALIAS]: 'fails' }],
      ] as [string, boolean, string[], Record<string, string[] | 'fails'>][])(
        'mounts nothing, where %s',
        async (_name, byUri, order, labels) => {
          await visit(ALIAS, [], ALIAS, tap);
          await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());

          reload();
          const card = render(show(false, byUri));
          // The share link's reveal is read, its tags are not
          await settle();
          card.rerender(show(true, byUri));
          await settle();
          expect(onMedia).not.toHaveBeenCalled();
          for (const link of order) await answer[link](labels[link]);
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          card.unmount();
        },
      );

      /** One place, whose media the card changes only where it brings `card`. */
      const place = (hasCard: boolean, card?: ReactNode) => (
        <ResourceModerationScope uri={ALIAS} spellings={hasCard ? [URI] : []} spellingsByUri own={hasCard ? URI : null}>
          <ResourceMediaGate media={hasCard && card ? 'card' : 'preview'}>
            {card ? hasCard ? card : <span data-testid="preview" /> : <Media />}
          </ResourceMediaGate>
        </ResourceModerationScope>
      );

      it('mounts nothing where the share link’s own preview was tapped before that', async () => {
        await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());

        reload();
        const card = render(place(false, <Media />));
        await answer[ALIAS](['nudity']);
        await act(async () => overlay()!.click());
        await settle();
        expect(screen.getByTestId('preview')).toBeInTheDocument();

        card.rerender(place(true, <Media />));
        await settle();
        expect(onMedia).not.toHaveBeenCalled();
        await answer[URI](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        await tap();
        card.unmount();
      });

      it.each([[[]], [['nudity']], ['fails']] as const)(
        'shows what the card brings with a tap on the share link’s preview, nothing stored of the own link, which answers %j',
        async (own) => {
          reload();
          const card = render(place(false, <Media />));
          await answer[ALIAS](['nudity']);
          await act(async () => overlay()!.click());
          await settle();
          card.rerender(place(true, <Media />));
          await settle();
          expect(media()).toBeInTheDocument();
          await answer[URI](own === 'fails' ? own : [...own]);
          expect(media()).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(1);
          card.unmount();
        },
      );

      it.each([[[]], [['nudity']]])(
        'goes on with what plays, tapped before that, the own link answering %j',
        async (own) => {
          reload();
          const card = render(place(false));
          await answer[ALIAS](['nudity']);
          // Also before the tap is stored
          act(() => overlay()!.click());
          card.rerender(place(true));
          await settle();
          expect(media()).toBeInTheDocument();
          await answer[URI](own);
          expect(media()).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(1);
          card.unmount();
        },
      );

      it.each([
        [true, []],
        [true, ['nudity']],
        [false, []],
      ])(
        'goes on with what plays, revealed on an earlier visit (own link asked for: %s, with %j)',
        async (byUri, own) => {
          await visit(ALIAS, [], ALIAS, tap);
          reload();
          const place = (hasCard: boolean) => (
            <ResourceModerationScope
              uri={ALIAS}
              spellings={hasCard ? [URI] : []}
              spellingsByUri={byUri}
              own={hasCard ? URI : null}
            >
              <ResourceMediaGate>
                <Media />
              </ResourceMediaGate>
            </ResourceModerationScope>
          );
          const card = render(place(false));
          await answer[ALIAS](['nudity']);
          const playing = media();
          expect(playing).toBeInTheDocument();
          card.rerender(place(true));
          await settle();
          expect(media()).toBe(playing);
          if (byUri) await answer[URI](own);
          await settle();
          expect(media()).toBe(playing);
          card.unmount();
        },
      );

      it('leaves nothing of a tap from before for when the card names no own link any more', async () => {
        reload();
        const card = render(place(false));
        await answer[ALIAS](['nudity']);
        await tap();
        card.rerender(place(true));
        await settle();
        await answer[URI]([]);
        await readShare([]);
        await readShare(['nudity']);
        expect(overlay()).toBeInTheDocument();
        card.rerender(place(false));
        await settle();
        expect(overlay()).toBeInTheDocument();
        card.unmount();
      });
    });

    describe('with the label on both links', () => {
      const both = async (labels: Record<string, string[]>, order = [ALIAS, URI]) => {
        expectReads();
        for (const uri of order) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        for (const link of order) {
          // As two reads do: a moment apart
          await new Promise((resolve) => setTimeout(resolve, 3));
          await answer[link](labels[link]);
        }
      };
      const blurBoth = async () => {
        reload();
        const card = open(ALIAS, [URI]);
        for (const link of [ALIAS, URI]) await answer[link](['nudity']);
        await settle();
        card.unmount();
        expect(await stored()).toMatchObject({ is_blurred: true });
      };

      it.each([
        ['share', ALIAS, URI],
        ['own', URI, ALIAS],
      ])('a tap is not of the %s link’s, gone by then: moved there, it blurs', async (_name, gone, left) => {
        await blurBoth();
        reload();
        const card = open(ALIAS, [URI]);
        await answer[gone]([]);
        await act(async () => new Promise((resolve) => setTimeout(resolve, 3)));
        await answer[left](['nudity']);
        await settle();
        await tap();
        expect((await reveals()).map(({ link }) => link)).not.toContain(gone);

        await both({ [gone]: ['nudity'], [left]: [] }, [left, gone]);
        await settle();
        expect(media()).toBeNull();
        card.unmount();
        reload();
        const again = open(ALIAS, [URI]);
        await answer[left]([]);
        await answer[gone](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        again.unmount();
      });

      it.each([
        ['share', ALIAS, URI],
        ['own', URI, ALIAS],
      ])(
        'a reveal of the other link’s alone does not lift the blur of the %s link’s',
        async (_name, blurred, tapped) => {
          await visit(blurred, [], blurred);
          await visit(tapped, [], tapped, tap);
          // The page that reads both, then the share link's card
          reload();
          const page = open(URI, [ALIAS]);
          for (const link of LINKS) await answer[link](['nudity']);
          await settle();
          page.unmount();
          for (const order of [LINKS, [ALIAS, URI]]) {
            reload();
            const card = open(ALIAS, [URI]);
            for (const link of order) await answer[link](['nudity']);
            await settle();
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
            card.unmount();
          }
          await visit(blurred, [], blurred, async () => expect(overlay()).toBeInTheDocument());
        },
      );

      it.each([[LINKS], [[ALIAS, URI]]])(
        'nor does a reveal of the share link’s alone, made once the own link’s blur is of both (%j)',
        async (order) => {
          reload();
          const page = open(URI, [ALIAS]);
          for (const link of order) await answer[link](['nudity']);
          await settle();
          page.unmount();
          await visit(ALIAS, [], ALIAS, tap);

          for (const [uri, other] of [[ALIAS, URI], LINKS]) {
            reload();
            const card = open(uri, [other]);
            for (const link of order) await answer[link](['nudity']);
            await settle();
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
            card.unmount();
          }
          await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
        },
      );

      /** A Nexus with `by_ids`: every link of a card in one answer, or none of them. */
      const answerTogether = (labels: Record<string, string[]>) => {
        NexusResourceService.clearBatch();
        answerBatch = async (uris) => {
          const views = uris.map((uri) => {
            const { resource, ...rest } = body(uri, labels[uri]);
            return { details: resource, ...rest };
          });
          return new Response(JSON.stringify(views), { headers: { 'Content-Type': 'application/json' } });
        };
      };
      const answerApart = () => {
        answerBatch = null;
        NexusResourceService.clearBatch({ byIdsMissing: true });
      };

      it.each([
        ['the share link', 'has the label', [ALIAS, URI]],
        ['the own link', 'has the label', LINKS],
        ['the share link', 'fails', [ALIAS, URI]],
        ['the own link', 'fails', LINKS],
      ] as const)(
        'nor does a reveal of the share link’s alone, both labels brought to the own link’s card by one answer (read again, %s first, the own link %s)',
        async (_first, own, order) => {
          await visit(ALIAS, [], ALIAS, tap);
          answerTogether({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
          reload();
          const page = open(URI, [ALIAS]);
          await waitFor(() => expect(overlay()).toBeInTheDocument());
          await settle();
          page.unmount();
          answerApart();

          reload();
          const card = open(ALIAS, [URI]);
          await settle();
          expect(media()).toBeNull();
          for (const link of order) {
            await answer[link](link === ALIAS ? [] : own === 'fails' ? 'fails' : ['nudity']);
            expect(media()).toBeNull();
          }
          await settle();
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          card.unmount();
          await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
        },
      );

      it('nor does a reveal under one link lift, by a second, the blur of a third', async () => {
        const THIRD = 'https://third.example/t/1';
        const readAll = async (
          uri: string,
          others: string[],
          labels: Record<string, string[]>,
          then?: () => Promise<void>,
        ) => {
          nexusQueryClient.clear();
          expectReads([URI, ALIAS, THIRD]);
          onMedia.mockClear();
          const shown = open(uri, others);
          for (const link of [uri, ...others]) await answer[link](labels[link]);
          await settle();
          await then?.();
          shown.unmount();
        };
        const labels = { [URI]: ['nudity'], [ALIAS]: ['nudity'], [THIRD]: [] as string[] };
        await readAll(URI, [ALIAS, THIRD], labels, tap);
        labels[THIRD] = ['nudity'];
        await readAll(THIRD, [], labels);
        for (let round = 0; round < 2; round += 1) {
          await readAll(THIRD, [ALIAS, URI], labels, async () => {
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
          });
        }
      });

      it('goes from the own link’s page, which does not know the share link, once both have answered without it', async () => {
        await blurBoth();
        await visit(URI, [], URI);
        // The share link may still have it
        await visit(URI, [], null, async () => expect(overlay()).toBeInTheDocument());
        await visit(ALIAS, [URI], null, async () => expect(media()).toBeInTheDocument());
        await visit(URI, [], null, async () => expect(media()).toBeInTheDocument());
      });

      it('goes there at once where a card has read the share link without it, also one that asks for no other', async () => {
        await blurBoth();
        await visit(URI, [], URI);
        reload();
        const card = feedCard();
        await answer[ALIAS]([]);
        await settle();
        card.unmount();
        await visit(URI, [], null, async () => expect(media()).toBeInTheDocument());
      });
    });

    describe('on a page left before all of its links have answered', () => {
      /** The page of both links is opened with the label gone from `labelled`, and left once `answered` have answered. */
      const leaveEarly = async (labelled: string, answered: string[]) => {
        await visit(URI, [ALIAS], labelled, tap);
        reload();
        const page = open(URI, [ALIAS]);
        for (const link of answered) await answer[link]([]);
        expect(onMedia).not.toHaveBeenCalled();
        page.unmount();
      };
      /** A card opened with the records read before its links answer: it loads nothing at any time. */
      const openHeld = async (uri: string, others: string[], ...labelled: string[]) => {
        reload();
        const shown = open(uri, others);
        await settle();
        for (const link of [uri, ...others]) {
          expect(onMedia).not.toHaveBeenCalled();
          await answer[link](labelled.includes(link) ? ['nudity'] : []);
        }
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        shown.unmount();
      };
      /** The label is set again: no card shows the media before a tap. */
      const expectHeldAgain = async (labelled: string) => {
        await openHeld(URI, [ALIAS], labelled);
        expect(await reveals()).toEqual([]);
        reload();
        const feed = card(false);
        await settle();
        await answer[URI](labelled === URI ? ['nudity'] : []);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        feed.unmount();
        await visit(URI, [ALIAS], labelled, tap);
      };

      it.each([
        ['the own link', URI],
        ['the share link', ALIAS],
      ])('ends the reveal of %s’s label, the other link’s answer still to come', async (_name, labelled) => {
        await leaveEarly(labelled, [labelled]);
        await answer[other(labelled)]([]);
        await expectHeldAgain(labelled);
      });

      it.each([
        ['the own link', URI],
        ['the share link', ALIAS],
      ])('ends the reveal of %s’s label by an answer that comes only after that', async (_name, labelled) => {
        await leaveEarly(labelled, [other(labelled)]);
        await answer[labelled]([]);
        await expectHeldAgain(labelled);
      });

      it('ends it on a card of that link alone, left before it has answered', async () => {
        await visit(URI, [], URI, tap);
        reload();
        open(URI).unmount();
        await answer[URI]([]);
        await openHeld(URI, [], URI);
      });

      it.each([
        ['the own link', URI],
        ['the share link', ALIAS],
      ])('ends both reveals where both labels are gone, and %s has one again', async (_name, labelled) => {
        reload();
        const page = open(URI, [ALIAS]);
        for (const link of LINKS) await answer[link](['nudity']);
        await tap();
        page.unmount();
        reload();
        open(URI, [ALIAS]).unmount();
        for (const link of LINKS) await answer[link]([]);
        await openHeld(URI, [ALIAS], labelled);
      });

      it.each([
        ['on that page', LINKS],
        ['on a feed card that knows the label only as stored', [ALIAS]],
      ])('ends a reveal made after the answer without the label, %s', async (where, labels) => {
        for (const labelled of labels) {
          await visit(URI, [ALIAS], labelled);
          reload();
          const page = open(URI, [ALIAS]);
          await answer[labelled]([]);
          expect(overlay()).toBeInTheDocument();
          if (where === 'on that page') await tap();
          page.unmount();
          await answer[other(labelled)]([]);
          if (where !== 'on that page') {
            reload();
            const feed = card(false);
            await answer[URI]([]);
            await tap();
            feed.unmount();
          }
          await openHeld(URI, [ALIAS], labelled);
          await visit(URI, [ALIAS], null);
        }
      });

      it('goes on playing by a stored reveal, a label shown along, while the links are read for another viewer', async () => {
        reload();
        const first = open(URI, [ALIAS]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await tap();
        first.unmount();
        reload();
        open(URI, [ALIAS]);
        for (const link of [ALIAS, URI]) await answer[link](['nudity']);
        expect(await stored()).toMatchObject({ is_blurred: false, along: [URI] });
        expect(media()).toBeInTheDocument();
        onMedia.mockClear();

        expectReads();
        await act(async () => useAuthStore.setState({ currentUserPubky: MODERATOR }));
        await settle();
        for (const link of [ALIAS, URI]) {
          await answer[link]([]);
          expect(media()).toBeInTheDocument();
        }
        expect(onMedia).not.toHaveBeenCalled();
        expect(await countLabels()).toBe(0);
      });

      it('keeps the moderator’s own reveal of a label they set on the page meanwhile', async () => {
        await visit(URI, [ALIAS], URI, tap);
        reload();
        useAuthStore.setState({ currentUserPubky: MODERATOR });
        open(URI, [ALIAS]);
        await answer[URI]([]);
        const tag = { uri: URI, label: 'nudity', viewerId: MODERATOR, tagUri: 'pubky://tag' };
        await act(async () => NexusResourceService.applyViewerTag(tag, true));
        await settle();
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        await tap();
        await answer[ALIAS]([]);
        expectReads();
        void TagController.fetchResourceTags({ uri: URI, viewerId: MODERATOR, fresh: true });
        await settle();
        await answer[URI](['nudity']);
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        // The write would be put into the answers of the tests to come
        NexusResourceService.applyViewerTag(tag, false);
      });

      it('ends it where the links are read in batches', async () => {
        NexusResourceService.clearBatch();
        let labels: string[] = [];
        const batches: { uris: string[]; send: () => Promise<void> }[] = [];
        answerBatch = (uris) =>
          new Promise((resolve) => {
            const views = uris.map((uri) => {
              const { resource, ...rest } = body(uri, labels.includes(uri) ? ['nudity'] : []);
              return { details: resource, ...rest };
            });
            const send = async () => {
              resolve(new Response(JSON.stringify(views), { headers: { 'Content-Type': 'application/json' } }));
              await settle();
            };
            batches.push({ uris, send });
          });
        /** The first request of a page load is of the card's own link, the next one of its other link. */
        const openPage = async (labelled: string[], count: number) => {
          labels = labelled;
          batches.length = 0;
          reload();
          NexusResourceService.clearBatch();
          const page = card(false);
          for (let index = 0; index < count; index += 1) {
            await waitFor(() => expect(batches).toHaveLength(index + 1));
            await batches[index].send();
          }
          return page;
        };
        const first = await openPage([URI], 2);
        await tap();
        first.unmount();
        (await openPage([], 1)).unmount();
        await openPage([URI], 2);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
      });

      it('keeps the reveal while the label is there, also where the answer that was read may be cut', async () => {
        await visit(URI, [ALIAS], ALIAS, tap);
        for (const labels of [['nudity'], CUT]) {
          reload();
          const page = open(URI, [ALIAS]);
          await answer[ALIAS](labels);
          page.unmount();
        }
        await visit(URI, [ALIAS], ALIAS, async () => expect(onMedia).toHaveBeenCalledTimes(1));
      });

      it('shows the media once all have answered without the label, and leaves nothing stored', async () => {
        await leaveEarly(ALIAS, [ALIAS]);
        await visit(URI, [ALIAS], null, async () => expect(media()).toBeInTheDocument());
        expect(await countLabels()).toBe(0);
      });

      it('takes nothing away from a card that plays while the other link is still read', async () => {
        reload();
        open(URI, [ALIAS]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await tap();
        // Both are read again for a viewer who signs in
        expectReads();
        await act(async () => useAuthStore.setState({ currentUserPubky: MODERATOR }));
        await settle();
        await answer[ALIAS]([]);
        expect(await stored()).toMatchObject({ is_blurred: false, labelled: [ALIAS] });
        expect(media()).toBeInTheDocument();
        await answer[URI]([]);
        expect(media()).toBeInTheDocument();
        expect(await countLabels()).toBe(0);
      });

      it('ends a label shown along with it too, once the revealed one is found again', async () => {
        reload();
        const both = open(URI, [ALIAS]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await tap();
        await readBoth(['nudity'], ['nudity']);
        expect(await stored()).toMatchObject({ is_blurred: false, along: [URI] });
        both.unmount();

        reload();
        const left = open(URI, [ALIAS]);
        await answer[ALIAS]([]);
        left.unmount();
        expect(await stored()).toMatchObject({ is_blurred: false, along: [URI] });
        reload();
        const again = open(URI, [ALIAS]);
        await answer[ALIAS](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(await stored()).toMatchObject({ is_blurred: true, labelled: [URI, ALIAS], along: [] });
        expect(await reveals()).toEqual([]);
        await answer[URI](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        again.unmount();
      });

      /** Both links are read again on the open page. */
      const readBoth = async (own: string[], share: string[]) => {
        expectReads();
        for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        await answer[ALIAS](share);
        await answer[URI](own);
      };
    });

    describe('beside another tab, with answers of its own and the same records', () => {
      /** The app a second time: its modules, stores and answers are new, the database and `fetch` are shared. */
      const openTab = async () => {
        vi.resetModules();
        const config = await import('@/config/moderation');
        vi.spyOn(config, 'getModerationId').mockReturnValue(MODERATOR);
        vi.spyOn(config, 'getModeratedTags').mockReturnValue(['nudity']);
        const { useSettingsStore: settings } = await import('@/stores/settings/settings.store');
        settings.getState().setBlurCensored(true);
        const { NexusResourceService: nexus } = await import('@/services/nexus/resource/resource');
        nexus.clearBatch({ byIdsMissing: true });
        const { db: records } = await import('@/database/franky/franky');
        await records.initialize();
        const { ResourceModerationScope: Scope, ResourceMediaGate: Gate } =
          await import('@/molecules/ResourceMediaBlurred/ResourceModerationContext');
        return (uri: string, others: string[] = []) =>
          render(
            <Scope uri={uri} spellings={others} spellingsByUri own={others.length > 0 ? URI : null}>
              <Gate>
                <Media />
              </Gate>
            </Scope>,
          );
      };

      it('blurs a label found again on the card that plays, another reader having left with both labels gone', async () => {
        reload();
        const page = open(URI, [ALIAS]);
        for (const link of LINKS) await answer[link](['nudity']);
        await tap();
        const openElsewhere = await openTab();
        expectReads();
        openElsewhere(ALIAS, [URI]).unmount();
        for (const link of LINKS) await answer[link]([]);
        // Its own answers are as they were
        expect(within(page.container).getByTestId('media')).toBeInTheDocument();

        await readShare(['nudity']);
        expect(within(page.container).queryByTestId('media')).toBeNull();
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
      });

      describe('that read the label gone, while a tab left open still shows it by its older answer', () => {
        /**
         * This tab's card, blurred by an answer the other tab's newer one has made old: that tab is closed again. With
         * `isLeft` the page is left before its links answer, and opened again after that, asking for none of them.
         */
        const openStale = async (uri: string, others: string[], labelled = [uri], isLeft = false) => {
          reload();
          let page = open(uri, others);
          if (isLeft) {
            await settle();
            page.unmount();
          }
          for (const link of [uri, ...others]) await answer[link](labelled.includes(link) ? ['nudity'] : []);
          if (!isLeft) expect(overlay()).toBeInTheDocument();
          const openElsewhere = await openTab();
          expectReads();
          const elsewhere = openElsewhere(uri, others);
          for (const link of [uri, ...others]) await answer[link]([]);
          expect(within(elsewhere.container).getByTestId('media')).toBeInTheDocument();
          elsewhere.unmount();
          await settle();
          onMedia.mockClear();
          if (!isLeft) return page;
          vi.mocked(globalThis.fetch).mockClear();
          page = open(uri, others);
          await settle();
          expect(globalThis.fetch).not.toHaveBeenCalled();
          return page;
        };
        const LINKS_READ: [string, string, string[], string[]][] = [
          ['a link alone', URI, [], [URI]],
          ['the first of two links', URI, [ALIAS], [URI]],
          ['the second of two links', URI, [ALIAS], [ALIAS]],
          ['a share link and its own link', ALIAS, [URI], LINKS],
        ];
        const CARDS = LINKS_READ.flatMap(([on, ...card]) => [
          [on, ...card, false] as const,
          [`${on}, the page left before they answered`, ...card, true] as const,
        ]);

        it.each(CARDS)(
          'stores neither the label nor a tap on it: set again, it blurs (%s)',
          async (_on, uri, others, on, isLeft) => {
            const page = await openStale(uri, others, on, isLeft);
            // Its own answer still has the label, which is not stored again for the others
            expect(overlay()).toBeInTheDocument();
            expect(await countLabels()).toBe(0);

            const writes = vi.spyOn(ModerationController, 'syncResource');
            await tap();
            expect(onMedia).toHaveBeenCalledTimes(1);
            expect(await countLabels()).toBe(0);
            // Nor is that asked for
            expect(writes).not.toHaveBeenCalled();
            page.unmount();

            for (const link of LINKS) {
              await visit(link, [other(link)], on[0], async () => {
                expect(overlay()).toBeInTheDocument();
                expect(onMedia).not.toHaveBeenCalled();
              });
            }
            expect(await reveals()).toEqual([]);
          },
        );

        it.each(CARDS)(
          'blurs its own card too once it reads the label set again (%s)',
          async (_on, uri, others, on, isLeft) => {
            const page = await openStale(uri, others, on, isLeft);
            await tap();
            expectReads();
            for (const link of [uri, ...others]) {
              void NexusResourceService.fetchTagsByUri({ uri: link, viewerId: null, fresh: true }).catch(() => {});
            }
            await settle();
            for (const link of [uri, ...others]) await answer[link](on.includes(link) ? ['nudity'] : []);
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).toHaveBeenCalledTimes(1);
            expect(await stored()).toMatchObject({ is_blurred: true, along: [] });

            // This label's own tap is stored, and lasts
            await tap();
            page.unmount();
            await visit(uri, others, on[0], async () => expect(media()).toBeInTheDocument());
          },
        );

        it('blurs its own card at once where the store cannot keep the label set again', async () => {
          await openStale(URI, []);
          await tap();
          expect(media()).toBeInTheDocument();
          vi.spyOn(ModerationController, 'syncResource').mockRejectedValue(new Error('full'));
          expectReads();
          void NexusResourceService.fetchTagsByUri({ uri: URI, viewerId: null, fresh: true }).catch(() => {});
          await settle();
          await answer[URI](['nudity']);
          expect(overlay()).toBeInTheDocument();
        });

        it('keeps a tap made before the other tab read the label gone from revealing one set again', async () => {
          reload();
          const page = open(URI);
          await answer[URI](['nudity']);
          await tap();
          const openElsewhere = await openTab();
          expectReads();
          const elsewhere = openElsewhere(URI);
          await answer[URI]([]);
          elsewhere.unmount();
          // What was tapped plays on by its own unchanged answer, and is not stored again
          expect(media()).toBeInTheDocument();
          expect(await countLabels()).toBe(0);
          page.unmount();
          await visit(URI, [], URI, async () => {
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
          });
        });

        it('shows no label found on the other link by a tap on one that the other tab, still reading, read gone', async () => {
          reload();
          const page = open(URI, [ALIAS]);
          await answer[URI](['nudity']);
          const answerAlias = answer[ALIAS];
          const openElsewhere = await openTab();
          expectReads();
          const elsewhere = openElsewhere(URI, [ALIAS]);
          await answer[URI]([]);
          elsewhere.unmount();
          expect(await stored()).toMatchObject({ is_blurred: true, labelled: [URI] });

          await act(async () => within(page.container).getByRole('button', { name: 'Show moderated content' }).click());
          await settle();
          expect(await reveals()).toEqual([]);
          onMedia.mockClear();
          await answerAlias(['nudity']);
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          expect(await stored()).toMatchObject({ is_blurred: true, along: [] });
        });

        it('ends one, by its open card, that comes to the store only after its own answer without the label', async () => {
          reload();
          open(URI);
          await answer[URI]([]);
          expect(media()).toBeInTheDocument();
          const readAt = NexusResourceService.getTagsReadAt({ uri: URI, viewerId: null })!;
          // The other tab's older answer, slow to be written
          await act(() => LocalModerationService.keepLabelsFound([{ link: URI, answeredAt: readAt - 1 }]));
          await settle();
          expect(await ModerationModel.table.get(toLinkRecordId(URI))).toMatchObject({ gone_at: readAt });
          // And its card stores the label no more
          await act(() => ModerationController.syncResource([URI], [URI], [{ link: URI, foundAt: readAt - 1 }]));
          expect(await countLabels()).toBe(0);
          expect(onMedia).toHaveBeenCalledTimes(1);
        });

        it('stores the moderator’s tap on a label they have just set, that the other tab read before Nexus had it', async () => {
          useAuthStore.setState({ currentUserPubky: MODERATOR });
          reload();
          const page = open(URI);
          await answer[URI]([]);
          const tag = { uri: URI, label: 'nudity', viewerId: MODERATOR, tagUri: 'pubky://tag' };
          await act(async () => NexusResourceService.applyViewerTag(tag, true));
          await settle();
          expect(overlay()).toBeInTheDocument();
          await act(() => ModerationController.endResourceLabels([{ link: URI, answeredAt: Date.now() }]));
          await settle();
          await tap();
          onMedia.mockClear();
          expect(await storedFor(URI)).toMatchObject({ is_blurred: false });

          expectReads();
          void TagController.fetchResourceTags({ uri: URI, viewerId: MODERATOR, fresh: true });
          await settle();
          await answer[URI](['nudity']);
          expect(media()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          page.unmount();
          // The write would be put into the answers of the tests to come
          NexusResourceService.applyViewerTag(tag, false);
        });

        it('stores the moderator’s own tag at once on a link that had the label before', async () => {
          await visit(URI, [], URI);
          reload();
          useAuthStore.setState({ currentUserPubky: MODERATOR });
          open(URI);
          await answer[URI]([]);
          expect(await countLabels()).toBe(0);
          await new Promise((resolve) => setTimeout(resolve, 2));
          const tag = { uri: URI, label: 'nudity', viewerId: MODERATOR, tagUri: 'pubky://tag' };
          await act(async () => NexusResourceService.applyViewerTag(tag, true));
          await settle();
          expect(overlay()).toBeInTheDocument();
          expect(await countLabels()).toBe(1);
          NexusResourceService.applyViewerTag(tag, false);
        });

        it.each([MODERATOR, 'viewer-pubky'])(
          'stores no tap on a label gone since for another tag of theirs (%s)',
          async (viewer) => {
            useAuthStore.setState({ currentUserPubky: viewer });
            reload();
            const page = open(URI);
            await answer[URI](['nudity']);
            // The moderator's is not this one; a viewer's own of that name is not the moderator's
            const label = viewer === MODERATOR ? 'music' : 'nudity';
            const tag = { uri: URI, label, viewerId: viewer, tagUri: 'pubky://tag' };
            await act(async () => NexusResourceService.applyViewerTag(tag, true));
            await act(() => ModerationController.endResourceLabels([{ link: URI, answeredAt: Date.now() }]));
            await settle();
            await tap();
            NexusResourceService.applyViewerTag(tag, false);
            page.unmount();
            expect(await reveals()).toEqual([]);
          },
        );

        it('ends a reveal by an answer whose note waits while the label is found again', async () => {
          await visit(URI, [], URI, tap);
          reload();
          let go = () => {};
          const end = LocalModerationService.endResourceLabels.bind(LocalModerationService);
          vi.spyOn(LocalModerationService, 'endResourceLabels').mockImplementationOnce(async (answers) => {
            await new Promise<void>((resolve) => (go = resolve));
            return end(answers);
          });
          open(URI, [ALIAS]).unmount();
          await answer[ALIAS]([]);
          await answer[URI]([]);
          expectReads();
          void TagController.fetchResourceTags({ uri: URI, viewerId: null, fresh: true });
          await settle();
          await answer[URI](['nudity']);
          go();
          await settle();
          await visit(URI, [], URI, async () => {
            expect(overlay()).toBeInTheDocument();
            expect(onMedia).not.toHaveBeenCalled();
          });
        });

        it('keeps one small record of each such link, however often its label comes and goes', async () => {
          for (let round = 0; round < 3; round += 1) {
            await visit(URI, [ALIAS], ALIAS);
            await visit(URI, [ALIAS], null);
          }
          expect(await countLabels()).toBe(0);
          expect(await ModerationModel.table.count()).toBe(1);
        });
      });

      it('leaves a blur of a label found since its own answer without it, and writes come to an end', async () => {
        await visit(ALIAS, [URI], ALIAS, tap);
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        expect(media()).toBeInTheDocument();

        const openElsewhere = await openTab();
        let writes = 0;
        const count = () => void (writes += 1);
        ModerationModel.table.hook('creating', count);
        ModerationModel.table.hook('deleting', count);
        expectReads();
        const second = openElsewhere(URI);
        await answer[URI](['nudity']);
        await settle();
        const settled = writes;
        await settle();
        await settle();
        expect(writes).toBe(settled);
        ModerationModel.table.hook('creating').unsubscribe(count);
        ModerationModel.table.hook('deleting').unsubscribe(count);
        // Here too: this tab's reveal is of the share link's label
        expect(media()).toBeNull();
        expect(within(second.container).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
        expect(await ModerationModel.table.get(toResourceRecordId(URI, URI))).toMatchObject({ is_blurred: true });

        // Closed, and its read fails when it is opened again
        second.unmount();
        await settle();
        first.unmount();
        reload();
        const again = open(URI);
        await answer[URI]('fails');
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        again.unmount();
      });

      /** This tab reads the share link with `labels` and the own link without; then the other one finds a label on that. */
      const findElsewhere = async (labels: string[], then?: (tab: HTMLElement) => Promise<void>) => {
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS](labels);
        await answer[URI]([]);
        await settle();
        const openElsewhere = await openTab();
        expectReads();
        const second = openElsewhere(URI);
        await answer[URI](['nudity']);
        await settle();
        await then?.(second.container);
        second.unmount();
        return first;
      };
      const pressReveal = async (tab: HTMLElement) => {
        await act(async () => within(tab).queryByRole('button', { name: 'Show moderated content' })?.click());
        await settle();
      };

      it('keeps the own link’s label the other tab found under a blur stored before for the share link’s', async () => {
        const first = await findElsewhere(['nudity']);
        // The share link alone is read again here, without its label
        await readShare([]);
        await settle();
        first.unmount();
        reload();
        const again = open(URI);
        await answer[URI]('fails');
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        again.unmount();
      });

      it('leaves the other tab’s reveal of the own link’s label where the share link’s is tapped here', async () => {
        const first = await findElsewhere([], pressReveal);
        expect(media()).toBeInTheDocument();
        // Only now the share link gets its label
        await readShare(['nudity']);
        await settle();
        expect(within(first.container).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
        await pressReveal(first.container);
        first.unmount();
        reload();
        const again = open(URI);
        await answer[URI](['nudity']);
        expect(media()).toBeInTheDocument();
        again.unmount();
      });

      it('leaves the blur the other tab stores for the share link’s label beside a reveal of the own link’s', async () => {
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS]([]);
        await answer[URI](['nudity']);
        await settle();
        await pressReveal(first.container);
        // Only the other tab knows of that label. Replaced by this one's reveal, it would store the blur again and again
        await act(() =>
          ModerationController.syncResource([ALIAS], [ALIAS], [{ link: ALIAS, foundAt: Date.now() }]).then(() =>
            ModerationController.syncResource([ALIAS], [ALIAS], [{ link: ALIAS, foundAt: Date.now() }]),
          ),
        );
        for (let round = 0; round < 3; round += 1) {
          await settle();
          expect(await ModerationModel.table.get(toResourceRecordId(ALIAS, ALIAS))).toMatchObject({ is_blurred: true });
        }
        first.unmount();
      });

      it.each([
        ['before the other tab ends that', true, true],
        ['after it', false, true],
        ['after it, where that cannot be stored', false, false],
      ])(
        'blurs the own link’s label found beside the one tapped here %s, also when it is read again',
        async (_name, isFoundBefore, isStorable) => {
          reload();
          const first = open(ALIAS, [URI]);
          await answer[ALIAS](['nudity']);
          await answer[URI]([]);
          await pressReveal(first.container);
          const find = async () => {
            expectReads();
            void NexusResourceService.fetchTagsByUri({ uri: URI, fresh: true }).catch(() => {});
            await settle();
            await answer[URI](['nudity']);
          };
          if (isFoundBefore) {
            await find();
            // The label tapped for is where it was: what plays goes on
            expect(within(first.container).getByTestId('media')).toBeInTheDocument();
            expect(onMedia).toHaveBeenCalledTimes(1);
          }

          const openElsewhere = await openTab();
          expectReads();
          // Found here first where it is only found after that
          const second = openElsewhere(ALIAS, isFoundBefore ? [URI] : []);
          await answer[ALIAS]([]);
          if (isFoundBefore) await answer[URI](['nudity']);
          await settle();
          expect(Boolean(within(second.container).queryByTestId('media'))).toBe(!isFoundBefore);
          onMedia.mockClear();
          if (!isStorable) vi.spyOn(ModerationController, 'syncResource').mockRejectedValue(new Error('full'));
          for (let round = 0; round < 2; round += 1) {
            if (round > 0 || !isFoundBefore) await find();
            expect(within(first.container).queryByTestId('media')).toBeNull();
            expect(within(first.container).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
          }
          for (const resource of isStorable ? LINKS : []) {
            expect(await storedFor(resource)).toMatchObject({ is_blurred: true, labelled: [URI] });
          }
          expect(onMedia).not.toHaveBeenCalled();

          await pressReveal(first.container);
          expect(within(first.container).getByTestId('media')).toBeInTheDocument();
          second.unmount();
        },
      );

      /** The original with `others` as its other links, as its page shows it: the card of its own link. */
      const original = (others: string[]) => (
        <ResourceModerationScope uri={URI} spellings={others} spellingsByUri own={null}>
          <ResourceMediaGate>
            <Media />
          </ResourceMediaGate>
        </ResourceModerationScope>
      );
      /** Another reader finds the share link's label beside the original's, then the next one the original's gone. */
      const endElsewhere = async () => {
        for (const own of [['nudity'], []]) {
          const openElsewhere = await openTab();
          expectReads();
          const elsewhere = openElsewhere(ALIAS, [URI]);
          await answer[ALIAS](['nudity']);
          await answer[URI](own);
          await settle();
          elsewhere.unmount();
        }
        for (const resource of LINKS) {
          expect(await storedFor(resource)).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
        }
        // The first of them has shown it
        onMedia.mockClear();
      };
      /** The other reader, with answers of its own, reads both links again: the labels are on `labelled`. */
      const readElsewhere = async (labelled: string[]) => {
        const openElsewhere = await openTab();
        expectReads();
        const elsewhere = openElsewhere(URI, [ALIAS]);
        for (const uri of LINKS) await answer[uri](labelled.includes(uri) ? ['nudity'] : []);
        await settle();
        elsewhere.unmount();
      };
      const expectHeld = () => {
        expect(media()).toBeNull();
        expect(overlay()).toBeInTheDocument();
      };

      it('ends what the original’s tap shows for the share link’s label, on a card that never lists that link', async () => {
        reload();
        const page = render(original([]));
        await answer[URI](['nudity']);
        await tap();
        expect(media()).toBeInTheDocument();

        await endElsewhere();
        expectHeld();
        page.rerender(original([]));
        await settle();
        expectHeld();
        expect(onMedia).not.toHaveBeenCalled();

        await tap();
        expect(media()).toBeInTheDocument();
      });

      it.each([
        ['', false],
        [' and the stored records cannot be read then', true],
      ])(
        'mounts nothing again where the card lists that link no more%s, until it is gone',
        async (_name, isUnreadable) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI](['nudity']);
          await answer[ALIAS]([]);
          await tap();
          expectReads();
          void NexusResourceService.fetchTagsByUri({ uri: ALIAS, fresh: true }).catch(() => {});
          await settle();
          await answer[ALIAS](['nudity']);
          expect(media()).toBeInTheDocument();
          await endElsewhere();
          expectHeld();

          const reads = vi.spyOn(ModerationController, 'getResourceRecords');
          if (isUnreadable) reads.mockRejectedValue(new Error('closed'));
          page.rerender(original([]));
          await settle();
          expect(reads).toHaveBeenCalled();
          expectHeld();
          expect(onMedia).not.toHaveBeenCalled();
          reads.mockRestore();
          if (isUnreadable) return;

          await act(() => ModerationController.endResourceLabels([{ link: ALIAS, answeredAt: Date.now() }]));
          await settle();
          expect(media()).toBeInTheDocument();
        },
      );

      it.each([
        ['the original’s', URI, ALIAS],
        ['the share link’s', ALIAS, URI],
      ])(
        'stores %s label that comes back beside the other as shown along, not by the tap before',
        async (_name, back, stays) => {
          reload();
          const page = render(original([ALIAS]));
          for (const uri of LINKS) await answer[uri](['nudity']);
          await tap();
          for (const resource of LINKS.slice(0, 1)) {
            expect(await storedFor(resource)).toMatchObject({ is_blurred: false, along: [] });
          }
          onMedia.mockClear();

          await readElsewhere([stays]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: false, labelled: [stays], along: [] });
          await readElsewhere([ALIAS, URI]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: false, along: [back] });
          // What plays goes on with it
          expect(within(page.container).getByTestId('media')).toBeInTheDocument();
          await readElsewhere([back]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [back] });
          expect(within(page.container).queryByTestId('media')).toBeNull();
          page.unmount();

          reload();
          onMedia.mockClear();
          const again = open(back);
          await answer[back](['nudity']);
          expectHeld();
          expect(onMedia).not.toHaveBeenCalled();
          await tap();
          expect(media()).toBeInTheDocument();
          again.unmount();
        },
      );

      it.each([
        ['fails', 'fails' as const],
        ['is cut', CUT],
      ])(
        'mounts nothing by a tap that has ended while the records cannot be read and the link’s own read %s',
        async (_name, again) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI](['nudity']);
          await answer[ALIAS]([]);
          await tap();
          expectReads();
          void NexusResourceService.fetchTagsByUri({ uri: ALIAS, fresh: true }).catch(() => {});
          await settle();
          await answer[ALIAS](['nudity']);
          await endElsewhere();
          expectHeld();

          // Its answer with the label is no longer kept either
          vi.spyOn(ModerationController, 'getResourceRecords').mockRejectedValue(new Error('closed'));
          nexusQueryClient.clear();
          expectReads();
          page.rerender(original([]));
          void NexusResourceService.fetchTagsByUri({ uri: URI, fresh: true }).catch(() => {});
          await settle();
          await answer[URI](again);
          await settle();
          expectHeld();
          expect(onMedia).not.toHaveBeenCalled();
          await tap();
          expect(media()).toBeInTheDocument();
        },
      );

      it('shows a label stored as shown along by a tap on it, also while that is not stored', async () => {
        reload();
        await put(ALIAS, ALIAS, false);
        await ModerationModel.table.update(toResourceRecordId(ALIAS, ALIAS), { is_shown_along: true });
        const page = open(ALIAS);
        await answer[ALIAS](['nudity']);
        expectHeld();
        for (const write of ['revealResource', 'syncResource'] as const)
          vi.spyOn(ModerationController, write).mockRejectedValue(new Error('full'));
        await tap();
        await settle();
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        page.unmount();
      });

      it.each<['fails' | string[]]>([[[]], ['fails']])(
        'stores a label found after a tap on a card held for a failed read as shown along with the revealed one (%j)',
        async (first) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI](['nudity']);
          await answer[ALIAS]([]);
          // Read again, and failed: the label may be on either by now
          const readAgain = async (labelled: 'fails' | string[], along: 'fails' | string[]) => {
            expectReads();
            for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
            await settle();
            await answer[URI](labelled);
            await answer[ALIAS](along);
            await settle();
          };
          await readAgain('fails', first);
          expectHeld();
          await act(() => ModerationController.revealResource([URI], [{ link: URI, isStoredOnly: true }]));
          await settle();
          if (overlay()) await tap();
          expect(media()).toBeInTheDocument();

          await readAgain('fails', ['nudity']);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: false, along: [ALIAS] });
          expect(media()).toBeInTheDocument();
          page.unmount();
        },
      );

      /** More taggers than Nexus lists: the moderator among the ones listed, or not to be told. */
      const LISTED = { label: 'nudity', taggers: [MODERATOR, 'a', 'b', 'c', 'd'], taggers_count: 6 };
      const UNLISTED = { ...LISTED, taggers: ['a', 'b', 'c', 'd', 'e'] };
      const readHere = async (labels: Record<string, TLabel[] | 'fails'>) => {
        expectReads();
        for (const uri of Object.keys(labels))
          void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        for (const [uri, own] of Object.entries(labels)) await answer[uri](own);
        await settle();
      };

      it.each<[string, TLabel[], Record<string, TLabel[] | 'fails'>]>([
        ['has the label', ['nudity'], { [ALIAS]: ['nudity'] }],
        ['has it with more taggers than are listed', [LISTED], { [ALIAS]: ['nudity'] }],
        ['fails to be read again', ['nudity'], { [URI]: 'fails', [ALIAS]: ['nudity'] }],
      ])(
        'opens by one tap for the share link’s label, once the original’s reveal has ended and it %s',
        async (_name, own, again) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI](own);
          await answer[ALIAS]([]);
          await tap();
          await readElsewhere([]);
          expect(await storedFor(URI)).toBeUndefined();
          expect(within(page.container).getByTestId('media')).toBeInTheDocument();
          await readHere(again);
          expectHeld();
          await tap();
          expect(media()).toBeInTheDocument();
          page.unmount();
        },
      );

      it.each<[string, TLabel[] | 'fails', TLabel[]]>([
        ['has taggers that are not listed', [UNLISTED], [UNLISTED]],
        ['fails to be read again', 'fails', []],
      ])(
        'stores no reveal of a label set after a tap with none known, where the original %s',
        async (_name, own, first) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI](first);
          await answer[ALIAS](['nudity']);
          await readHere({ [URI]: own, [ALIAS]: [] });
          expect(await storedFor(URI)).toBeUndefined();
          expectHeld();
          await tap();
          await readHere({ [ALIAS]: ['nudity'] });
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
          page.unmount();

          reload();
          onMedia.mockClear();
          const again = open(ALIAS, [URI]);
          await answer[ALIAS](['nudity']);
          await answer[URI]([]);
          expect(onMedia).not.toHaveBeenCalled();
          again.unmount();
        },
      );

      /** Taps while the store is busy, and has another reader's word that the original's label is gone right behind the tap's write. */
      const tapEndedAtOnce = async (container: HTMLElement) => {
        let isFree = false;
        const busy = db.transaction('rw', [ModerationModel.table], async () => {
          while (!isFree) await ModerationModel.table.count();
        });
        await pressReveal(container);
        const ended = ModerationModel.table.delete(toResourceRecordId(URI, URI));
        isFree = true;
        await act(async () => {
          await busy;
          await ended;
        });
        await settle();
      };

      it.each<[string, string]>([
        ['the share link’s label is found', ALIAS],
        ['the label is read again', URI],
      ])('keeps what a tap shows while a busy store has not given its reveal back and %s', async (_name, link) => {
        reload();
        const page = render(original([ALIAS]));
        await settle();
        let isFree = false;
        const busy = db.transaction('rw', [ModerationModel.table], async () => {
          while (!isFree) await ModerationModel.table.count();
        });
        await answer[URI](['nudity']);
        if (link === URI) await answer[ALIAS]([]);
        await pressReveal(page.container);
        await settle();
        expect(within(page.container).getByTestId('media')).toBeInTheDocument();
        if (link === URI) await readHere({ [URI]: ['nudity'] });
        else await answer[ALIAS](['nudity']);
        isFree = true;
        await busy;
        await settle();
        expect(within(page.container).getByTestId('media')).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        page.unmount();
      });

      it('writes a tap’s reveal once, also where another reader ends it before it is read back', async () => {
        reload();
        const page = render(original([ALIAS]));
        for (const uri of LINKS) await answer[uri](['nudity']);
        await tapEndedAtOnce(page.container);
        expect(await storedFor(URI)).toMatchObject({ is_blurred: false, labelled: [ALIAS] });
        expect(within(page.container).getByTestId('media')).toBeInTheDocument();
        page.unmount();
      });

      it.each([
        ['the original', URI],
        ['the share link', ALIAS],
      ])('ends a tap by a blur stored later on %s, where its reveal was never read back', async (_name, link) => {
        reload();
        const page = render(original([ALIAS]));
        await answer[URI](['nudity']);
        await answer[ALIAS]([]);
        await tapEndedAtOnce(page.container);
        await readElsewhere([link]);
        expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [link] });
        expect(within(page.container).queryByTestId('media')).toBeNull();
        page.unmount();
      });

      it('stores no reveal by a tap whose write failed once the label was gone and is set again', async () => {
        reload();
        const page = render(original([ALIAS]));
        await answer[URI](['nudity']);
        await answer[ALIAS]([]);
        const writes = (['revealResource', 'syncResource'] as const).map((write) =>
          vi.spyOn(ModerationController, write).mockRejectedValue(new Error('full')),
        );
        await tap();
        for (const write of writes) write.mockRestore();
        await readElsewhere([]);
        await readElsewhere([URI]);
        expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [URI] });
        expectHeld();
        page.unmount();
      });

      it('stores no reveal of a label set after a tap with none known, on a link that has answered since', async () => {
        reload();
        const page = render(original([ALIAS]));
        await answer[URI]([UNLISTED]);
        await answer[ALIAS](['nudity']);
        await readHere({ [ALIAS]: [] });
        await readHere({ [ALIAS]: 'fails' });
        expectHeld();
        await tap();
        await readHere({ [ALIAS]: [] });
        await readHere({ [ALIAS]: ['nudity'] });
        expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
        page.unmount();
      });

      it('opens by one tap where the records can no longer be read right after another reader ended a label', async () => {
        reload();
        const page = render(original([ALIAS]));
        await answer[URI]([UNLISTED]);
        await answer[ALIAS](['nudity']);
        await tap();
        await readElsewhere([URI]);
        expectHeld();
        vi.spyOn(ModerationController, 'getResourceRecords').mockRejectedValue(new Error('closed'));
        await tap();
        expect(media()).toBeInTheDocument();
        page.unmount();
      });

      it('stores a label found beside the one tapped at once where the first write fails', async () => {
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await tap();
        const writes = vi.spyOn(ModerationController, 'syncResource').mockRejectedValueOnce(new Error('aborted'));
        expectReads();
        void NexusResourceService.fetchTagsByUri({ uri: URI, fresh: true }).catch(() => {});
        await settle();
        await answer[URI](['nudity']);
        expect(writes).toHaveBeenCalledTimes(2);
        expect(await storedFor(URI)).toMatchObject({ along: [URI] });
        onMedia.mockClear();

        const openElsewhere = await openTab();
        expectReads();
        const second = openElsewhere(ALIAS);
        await answer[ALIAS]([]);
        await settle();
        expect(onMedia).not.toHaveBeenCalled();
        first.unmount();
        second.unmount();
      });

      it('stores a label found beside the one tapped once that one ends, where it could not be stored before', async () => {
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await tap();
        const writes = vi.spyOn(ModerationController, 'syncResource').mockRejectedValue(new Error('full'));
        expectReads();
        for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        for (const uri of LINKS) await answer[uri](['nudity']);
        expect(writes).toHaveBeenCalled();
        expect(await storedFor(URI)).not.toMatchObject({ labelled: [URI] });
        writes.mockRestore();

        const openElsewhere = await openTab();
        expectReads();
        const second = openElsewhere(ALIAS);
        await answer[ALIAS]([]);
        await settle();
        expect(within(first.container).queryByTestId('media')).toBeNull();
        // The tapped one's own later finding had not been stored either: whether it is gone since is not known
        expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: expect.arrayContaining([URI]) });
        expect(within(second.container).queryByTestId('media')).toBeNull();
        second.unmount();
      });

      describe('where the other reader’s answer without the label is taken only later, once its slower link has answered', () => {
        /** The original's feed card on a Nexus without `by_ids`: it lists the share link and does not ask for it. */
        const expectFeedCardHeld = async (own: TLabel[] = []) => {
          reload();
          const feed = card(false);
          await answer[URI](own);
          expectHeld();
          expect(onMedia).not.toHaveBeenCalled();
          await tap();
          feed.unmount();
        };
        /** The other reader has the share link's answer without the label; its answer of the original is still to come. */
        const readShareElsewhere = async () => {
          const openElsewhere = await openTab();
          expectReads();
          const second = openElsewhere(URI, [ALIAS]);
          await answer[ALIAS]([]);
          return { second, answerSlow: answer[URI] };
        };

        it.each<[string, boolean, string[]]>([
          ['by the card that was tapped', true, [URI]],
          ['by a card opened since', false, [URI]],
          ['by the share link’s card', false, LINKS],
        ])('keeps the label found since %s, blurred', async (_name, isTapped, resources) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          await tap();
          if (!isTapped) page.unmount();
          const { second, answerSlow } = await readShareElsewhere();

          let finder = page;
          if (isTapped) await readHere({ [ALIAS]: ['nudity'] });
          else {
            reload();
            finder = resources.length > 1 ? open(ALIAS, [URI]) : render(original([ALIAS]));
            await answer[ALIAS](['nudity']);
            await answer[URI]([]);
          }
          // Gone by an answer in between: held at once, also while the other reader's slower link is still read
          expect(within(finder.container).queryByTestId('media')).toBeNull();
          expect(onMedia).toHaveBeenCalledTimes(isTapped ? 1 : 0);
          onMedia.mockClear();
          await answerSlow([]);

          for (const resource of resources)
            expect(await storedFor(resource)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          for (const { container } of [finder, second]) {
            expect(within(container).queryByTestId('media')).toBeNull();
            expect(within(container).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
          }
          expect(onMedia).not.toHaveBeenCalled();
          finder.unmount();
          second.unmount();
          await expectFeedCardHeld();
        });

        it('leaves nothing where that answer is the newer one', async () => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          await tap();
          await readHere({ [ALIAS]: ['nudity'] });
          const { second, answerSlow } = await readShareElsewhere();
          await answerSlow([]);
          expect(await storedFor(URI)).toBeUndefined();
          // The tapped card's own answer is as it was
          expect(within(page.container).getByTestId('media')).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(2);
          page.unmount();
          second.unmount();
        });

        it('shows the label found since along with another revealed one, until that ends', async () => {
          reload();
          const page = render(original([ALIAS]));
          for (const uri of LINKS) await answer[uri](['nudity']);
          await tap();
          const { second, answerSlow } = await readShareElsewhere();
          await readHere({ [ALIAS]: ['nudity'] });
          onMedia.mockClear();
          await answerSlow(['nudity']);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: false, along: [ALIAS] });
          // What plays goes on with it
          expect(within(page.container).getByTestId('media')).toBeInTheDocument();
          second.unmount();

          await readElsewhere([ALIAS]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS] });
          expect(within(page.container).queryByTestId('media')).toBeNull();
          page.unmount();
          onMedia.mockClear();
          await expectFeedCardHeld();
        });

        it('keeps it also where it is stored only after that answer was taken', async () => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          await tap();
          const { second, answerSlow } = await readShareElsewhere();
          onMedia.mockClear();
          const sync = ModerationController.syncResource.bind(ModerationController);
          let isTaken: () => void = () => {};
          const taken = new Promise<void>((resolve) => (isTaken = resolve));
          vi.spyOn(ModerationController, 'syncResource').mockImplementation(async (...args) => {
            await taken;
            return sync(...args);
          });
          await readHere({ [ALIAS]: ['nudity'] });
          await answerSlow([]);
          expect(await storedFor(URI)).toBeUndefined();
          expect(within(page.container).queryByTestId('media')).toBeNull();
          isTaken();
          await settle();
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          expect(within(page.container).queryByTestId('media')).toBeNull();
          page.unmount();
          second.unmount();
          await expectFeedCardHeld();
        });

        it('ends a reveal of the label from before that answer, tapped only after it was taken', async () => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          const { second, answerSlow } = await readShareElsewhere();
          await answerSlow([]);
          await pressReveal(page.container);
          expect(within(page.container).getByTestId('media')).toBeInTheDocument();
          await readHere({ [ALIAS]: ['nudity'] });
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          expect(within(page.container).queryByTestId('media')).toBeNull();
          page.unmount();
          second.unmount();
          await expectFeedCardHeld();
        });

        it('ends a reveal that could be stored only with the label found since', async () => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          const writes = (['revealResource', 'syncResource'] as const).map((write) =>
            vi.spyOn(ModerationController, write).mockRejectedValue(new Error('full')),
          );
          await tap();
          for (const write of writes) write.mockRestore();
          const { second, answerSlow } = await readShareElsewhere();
          await readHere({ [ALIAS]: ['nudity'] });
          onMedia.mockClear();
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          await answerSlow([]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          for (const { container } of [page, second]) expect(within(container).queryByTestId('media')).toBeNull();
          expect(onMedia).not.toHaveBeenCalled();
          page.unmount();
          second.unmount();
        });

        it.each([
          ['on the card that was tapped', true],
          ['on a card opened since', false],
        ])('ends the reveal too where one reader has both answers, %s', async (_name, isTapped) => {
          reload();
          const page = render(original([ALIAS]));
          await answer[URI]([]);
          await answer[ALIAS](['nudity']);
          await tap();
          if (!isTapped) {
            page.unmount();
            reload();
          } else {
            expectReads();
            for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
            await settle();
          }
          const reader = isTapped ? page : render(original([ALIAS]));
          onMedia.mockClear();
          await answer[ALIAS]([]);
          const answerSlow = answer[URI];
          await readHere({ [ALIAS]: ['nudity'] });
          await answerSlow([]);
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [ALIAS], along: [] });
          expectHeld();
          expect(onMedia).not.toHaveBeenCalled();
          reader.unmount();
          await expectFeedCardHeld();
        });
      });

      it.each([
        [ALIAS, [URI]],
        [URI, []],
      ] as [string, string[]][])(
        'keeps the moderator’s own reveal of a label they set on the open card (%s, %j)',
        async (link, others) => {
          useAuthStore.setState({ currentUserPubky: MODERATOR });
          reload();
          const page = open(link, others);
          for (const uri of [link, ...others]) await answer[uri]([]);
          expect(media()).toBeInTheDocument();
          await act(async () =>
            NexusResourceService.applyViewerTag(
              { uri: link, label: 'nudity', viewerId: MODERATOR, tagUri: 'pubky://tag' },
              true,
            ),
          );
          await settle();
          expectHeld();
          onMedia.mockClear();
          await tap();
          expect(await storedFor(link)).toMatchObject({ is_blurred: false, along: [] });

          // The footer reads it again once Nexus has the tag
          expectReads();
          void NexusResourceService.fetchTagsByUri({ uri: link, viewerId: MODERATOR, fresh: true }).catch(() => {});
          await settle();
          await answer[link](['nudity']);
          expect(await storedFor(link)).toMatchObject({ is_blurred: false, along: [] });
          expect(media()).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(1);
          page.unmount();
        },
      );

      it('comes to an end too where the other tab’s answer with the label is the older one', async () => {
        await visit(ALIAS, [URI], ALIAS, tap);
        reload();
        const openElsewhere = await openTab();
        expectReads();
        const second = openElsewhere(URI);
        await answer[URI](['nudity']);
        await settle();
        expect(await ModerationModel.table.get(toResourceRecordId(URI, URI))).toMatchObject({ is_blurred: true });

        let writes = 0;
        const count = () => void (writes += 1);
        ModerationModel.table.hook('creating', count);
        ModerationModel.table.hook('deleting', count);
        reload();
        const first = open(ALIAS, [URI]);
        await answer[ALIAS](['nudity']);
        await answer[URI]([]);
        await settle();
        await settle();
        const settled = writes;
        await settle();
        await settle();
        expect(writes).toBe(settled);
        // The other tab's label kept here too, its removal under both links, once, and that it is gone
        expect(writes).toBeLessThanOrEqual(4);
        // What that tab still has by its older answer is not stored again
        expect(await ModerationModel.table.get(toResourceRecordId(URI, URI))).toBeUndefined();
        ModerationModel.table.hook('creating').unsubscribe(count);
        ModerationModel.table.hook('deleting').unsubscribe(count);
        // This tab knows the label gone there, the other one not before it reads again
        expect(media()).toBeInTheDocument();
        expect(within(second.container).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
        second.unmount();
        first.unmount();
      });
    });

    it.each([
      ['named by the card', true],
      ['known only later', false],
    ])(
      'keeps the share link’s label beside a blur the own link has already, that link %s, until a tap or an answer without both',
      async (_name, isNamed) => {
        await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
        reload();
        const share = isNamed ? feedCard() : open(ALIAS);
        await answer[ALIAS](['nudity']);
        expect(overlay()).toBeInTheDocument();
        share.unmount();
        // The own link answers without its label, which says nothing of the share link's
        await visit(URI, [], null);

        /** The own link's page with the share link among its links, which is not asked for (no `by_ids`). */
        const openPage = async () => {
          reload();
          const page = render(
            <ResourceModerationScope uri={URI} spellings={[ALIAS]} own={URI}>
              <ResourceMediaGate>
                <Media />
              </ResourceMediaGate>
            </ResourceModerationScope>,
          );
          await settle();
          expect(onMedia).not.toHaveBeenCalled();
          await answer[URI]([]);
          return page;
        };
        for (let round = 0; round < 2; round += 1) {
          const page = await openPage();
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          if (round === 1) {
            await tap();
            expect(onMedia).toHaveBeenCalledTimes(1);
          }
          page.unmount();
        }

        await visit(ALIAS, [URI], null);
        expect(await countLabels()).toBe(0);
        (await openPage()).unmount();
        expect(onMedia).toHaveBeenCalledTimes(1);
      },
    );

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
        ['the own link', LINKS],
        ['the share link', [ALIAS, URI]],
      ])(
        'is loaded once while both are read again, %s first, the old blur of the own link’s label gone',
        async (_first, order) => {
          await visit(ALIAS, [URI], ALIAS, tap);
          await visit(URI, [], URI);
          reload();
          open(ALIAS, [URI]);
          await answer[ALIAS](['nudity']);
          expect(media()).toBeNull();
          await answer[URI]([]);
          expect(media()).toBeInTheDocument();
          expect(await stored()).toMatchObject({ is_blurred: false, labelled: [ALIAS] });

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

      /** Another tab opens the own link alone, finds its label and leaves it blurred. */
      const blurElsewhere = async () => {
        await act(() => ModerationController.syncResource([URI], [URI], [{ link: URI, foundAt: Date.now() }]));
        await settle();
      };

      it.each(['before', 'after'])(
        'blurs where the own link, not asked for here, is stored blurred %s the label it was tapped for is gone',
        async (order) => {
          reload();
          const card = feedCard();
          await answer[ALIAS](['nudity']);
          await tap();
          if (order === 'before') {
            await blurElsewhere();
            // Its own label is still there, and revealed: what plays goes on
            expect(media()).toBeInTheDocument();
          }
          await readShare([]);
          if (order === 'after') {
            expect(media()).toBeInTheDocument();
            await blurElsewhere();
          }
          expect(media()).toBeNull();
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).toHaveBeenCalledTimes(1);

          // Opened again on the same answer it says the same, and a tap is of that label
          card.unmount();
          onMedia.mockClear();
          feedCard();
          await settle();
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          await tap();
          expect((await reveals()).map(({ link }) => link)).toContain(URI);
        },
      );

      it('blurs a label it showed beside the tapped one once that is gone, for a card opened later too', async () => {
        await tapOn({ [URI]: [], [ALIAS]: ['nudity'] });
        await readAgain({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        expect(await stored()).toMatchObject({ is_blurred: false });

        await readAgain({ [URI]: ['nudity'], [ALIAS]: [] });
        expect(media()).toBeNull();
        expect(overlay()).toBeInTheDocument();
        expect(await stored()).toMatchObject({ is_blurred: true, labelled: [URI] });
        expect(await reveals()).toEqual([]);
      });

      it.each([
        ['the own link', LINKS],
        ['the share link', [ALIAS, URI]],
      ])(
        'mounts nothing for a label shown beside a tapped one that is gone by now, %s first',
        async (_first, order) => {
          await visit(ALIAS, [URI], ALIAS, tap);
          reload();
          const both = open(ALIAS, [URI]);
          for (const link of LINKS) await answer[link](['nudity']);
          await settle();
          expect(media()).toBeInTheDocument();
          both.unmount();

          reload();
          open(URI, [ALIAS]);
          await settle();
          for (const link of order) await answer[link](link === URI ? ['nudity'] : []);
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
        },
      );

      it.each([
        ['with the revealed label still there', ['nudity']],
        ['with it gone', []],
      ])('blurs a label shown beside a revealed one on a card that does not read that one, %s', async (_name, own) => {
        await visit(URI, [], URI, tap);
        reload();
        const both = open(ALIAS, [URI]);
        for (const link of LINKS) await answer[link](['nudity']);
        await settle();
        expect(media()).toBeInTheDocument();
        both.unmount();

        // The share link alone, then its feed card, which names the own link and does not ask for it
        await visit(ALIAS, [], ALIAS, async () => {
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
        });
        reload();
        const feed = feedCard();
        await answer[ALIAS](['nudity']);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
        feed.unmount();

        // The card of both follows the own link's answer, and a tap on the share link alone is of its label
        reload();
        const again = open(ALIAS, [URI]);
        await answer[ALIAS](['nudity']);
        await answer[URI](own);
        expect(Boolean(media())).toBe(own.length > 0);
        again.unmount();
        await visit(ALIAS, [], ALIAS, tap);
        await visit(ALIAS, [], ALIAS, async () => expect(media()).toBeInTheDocument());
      });

      const CUT = Array.from({ length: 20 }, (_, index) => `label-${index}`);
      /** As many labels as Nexus lists, the moderator's among them: found, though the answer may be cut. */
      const FULL = ['nudity', ...CUT.slice(1)];

      /** The share link's label is tapped in a feed, and the own link's found before the first of them is known to last. */
      const FOUND_ALONG: [string, () => Promise<void>][] = [
        [
          'its page, the share link’s list full',
          async () => {
            await tapFeed();
            const page = open(URI, [ALIAS]);
            await answer[URI](['nudity']);
            await answer[ALIAS](FULL);
            page.unmount();
          },
        ],
        [
          'its page, left while the share link is still read',
          async () => {
            await tapFeed();
            const page = open(URI, [ALIAS]);
            await answer[URI](['nudity']);
            page.unmount();
          },
        ],
        ...(['fails', CUT] as const).map((again): [string, () => Promise<void>] => [
          `the tapped card, the share link’s next read ${again === 'fails' ? 'failed' : 'cut'}`,
          async () => {
            const both = open(ALIAS, [URI]);
            await answer[ALIAS](['nudity']);
            await answer[URI]([]);
            await tap();
            expectReads();
            for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
            await settle();
            await answer[ALIAS](again === 'fails' ? again : [...again]);
            await answer[URI](['nudity']);
            expect(media()).toBeInTheDocument();
            expect(onMedia).toHaveBeenCalledTimes(1);
            both.unmount();
          },
        ]),
      ];
      const tapFeed = async () => {
        const feed = feedCard();
        await answer[ALIAS](['nudity']);
        await tap();
        feed.unmount();
        reload();
      };

      describe.each(FOUND_ALONG)('with the own link’s label found on %s', (_name, find) => {
        it.each([
          ['a feed card that does not ask for the own link', () => feedCard(), false],
          ['a card whose read of the own link fails', () => open(ALIAS, [URI]), true],
        ])('mounts nothing once the tapped one is gone, on %s, until a tap', async (_card, show, asks) => {
          reload();
          await find();
          reload();
          const again = show();
          await answer[ALIAS]([]);
          if (asks) await answer[URI]('fails');
          await settle();
          expect(overlay()).toBeInTheDocument();
          expect(onMedia).not.toHaveBeenCalled();
          expect(await storedFor(URI)).toMatchObject({ is_blurred: true, labelled: [URI] });

          await tap();
          again.unmount();
          reload();
          feedCard();
          await answer[ALIAS]([]);
          expect(media()).toBeInTheDocument();
        });

        it('mounts it once the own link has answered without the label too', async () => {
          reload();
          await find();
          await visit(URI, [], null);
          reload();
          feedCard();
          await answer[ALIAS]([]);
          expect(media()).toBeInTheDocument();
          expect(await countLabels()).toBe(0);
        });
      });

      /** The own link's label is revealed on its page, the share link's is shown along on a card of both. */
      const showAlong = async () => {
        await visit(URI, [], URI, tap);
        reload();
        const both = open(ALIAS, [URI]);
        for (const link of LINKS) await answer[link](['nudity']);
        await settle();
        expect(media()).toBeInTheDocument();
        return both;
      };

      it.each([
        ['both reads fail for another viewer', 'viewer', 'fails', 'fails'],
        ['the revealed label’s read fails for another viewer', 'viewer', 'fails', ['nudity']],
        ['the revealed label’s read is cut for another viewer', 'viewer', CUT, ['nudity']],
        ['the revealed label’s read is cut', 'again', CUT, ['nudity']],
        ['both reads are cut', 'again', CUT, CUT],
      ] as const)('keeps what plays with a label shown along while %s', async (_name, how, own, share) => {
        await showAlong();
        expectReads();
        if (how === 'viewer') await act(async () => useAuthStore.setState({ currentUserPubky: MODERATOR as never }));
        else for (const uri of LINKS) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        await answer[URI](own === 'fails' ? own : [...own]);
        await answer[ALIAS](share === 'fails' ? share : [...share]);
        await settle();
        expect(media()).toBeInTheDocument();
        expect(overlay()).toBeNull();
        expect(onMedia).toHaveBeenCalledTimes(1);
      });

      it('keeps what plays with a label shown along when the card names the revealed one’s link no more', async () => {
        const both = await showAlong();
        const alone = (
          <ResourceModerationScope uri={ALIAS} spellings={[]} spellingsByUri own={null}>
            <ResourceMediaGate>
              <Media />
            </ResourceMediaGate>
          </ResourceModerationScope>
        );
        both.rerender(alone);
        await settle();
        expectReads();
        await act(async () => useAuthStore.setState({ currentUserPubky: MODERATOR as never }));
        await settle();
        await answer[ALIAS](['nudity']);
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
      });

      it('keeps what plays with a label found beside one whose reveal cannot be stored', async () => {
        vi.spyOn(ModerationController, 'revealResource').mockRejectedValue(new Error('full'));
        vi.spyOn(ModerationController, 'syncResource').mockRejectedValue(new Error('full'));
        await tapOn({ [URI]: [], [ALIAS]: ['nudity'] });
        await readAgain({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
        expect(media()).toBeInTheDocument();
        await readAgain({ [URI]: ['nudity'], [ALIAS]: [] });
        expect(media()).toBeNull();
        expect(onMedia).toHaveBeenCalledTimes(1);
      });

      it('keeps what plays with a label shown along while the stored records cannot be read any more', async () => {
        await tapOn({ [URI]: [], [ALIAS]: ['nudity'] });
        await settle();
        const reads = vi.spyOn(ModerationController, 'getResourceRecords').mockRejectedValue(new Error('closed'));
        await readAgain({ [URI]: ['nudity'], [ALIAS]: ['nudity'] });
        await settle();
        expect(reads).toHaveBeenCalled();
        expect(media()).toBeInTheDocument();
        expect(overlay()).toBeNull();
        expect(onMedia).toHaveBeenCalledTimes(1);

        await readAgain({ [URI]: ['nudity'], [ALIAS]: [] });
        expect(media()).toBeNull();
      });

      it('blurs a label shown along once the revealed one is gone, also where that cannot be stored', async () => {
        await showAlong();
        vi.spyOn(ModerationController, 'endResourceLabels').mockRejectedValue(new Error('full'));
        await readAgain({ [URI]: [], [ALIAS]: ['nudity'] });
        expect(media()).toBeNull();
        expect(overlay()).toBeInTheDocument();
      });

      it('mounts nothing on the own link alone while a label shown along waits for its answer, which is without it', async () => {
        (await showAlong()).unmount();
        reload();
        open(URI);
        await settle();
        expect(onMedia).not.toHaveBeenCalled();
        await answer[URI]([]);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
      });

      it('keeps what plays while one of two labels tapped is left beside one shown along', async () => {
        const third = 'https://third.example/1';
        await put(URI, URI, false);
        await put(URI, third, false);
        await ModerationModel.table.put({
          id: toResourceRecordId(URI, ALIAS),
          type: ModerationType.RESOURCE,
          link: ALIAS,
          is_blurred: false,
          is_shown_along: true,
          created_at: 1,
        });
        reload();
        const all = [...LINKS, third];
        expectReads(all);
        open(URI, [ALIAS, third]);
        for (const link of all) await answer[link](['nudity']);
        await settle();
        expect(media()).toBeInTheDocument();

        expectReads(all);
        for (const uri of all) void NexusResourceService.fetchTagsByUri({ uri, fresh: true }).catch(() => {});
        await settle();
        for (const link of all) await answer[link](link === third ? [] : ['nudity']);
        await settle();
        expect(media()).toBeInTheDocument();
        expect(onMedia).toHaveBeenCalledTimes(1);
        expect(await stored()).toMatchObject({ is_blurred: false });
      });

      it('mounts nothing on the own link alone, its revealed label gone, while a blur of the share link’s is stored', async () => {
        await visit(URI, [], URI, tap);
        reload();
        const feed = feedCard();
        await answer[ALIAS](['nudity']);
        expect(overlay()).toBeInTheDocument();
        feed.unmount();

        reload();
        open(URI);
        await settle();
        expect(onMedia).not.toHaveBeenCalled();
        await answer[URI]([]);
        expect(overlay()).toBeInTheDocument();
        expect(onMedia).not.toHaveBeenCalled();
      });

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

    it('leaves no reveal of a label this read has found gone, tapped while the blur of a third link’s is left', async () => {
      const third = 'https://third.example/1';
      await put(URI, URI);
      await put(URI, third);
      await visit(ALIAS, [URI], null, async () => {
        expect(overlay()).toBeInTheDocument();
        await tap();
      });
      expect(new Set((await reveals()).map(({ link }) => link))).toEqual(new Set([third]));
      await visit(URI, [], URI, async () => expect(overlay()).toBeInTheDocument());
    });

    it('shows the own link’s page, without a label itself, once it is read', async () => {
      await visit(ALIAS, [URI], ALIAS, tap);
      await visit(URI, [], null, async () => expect(media()).toBeInTheDocument());
      // The label is still on the share link: its reveal stands
      await visit(ALIAS, [URI], ALIAS, async () => expect(media()).toBeInTheDocument());
    });
  });

  it.each([
    ['fails', 'fails'],
    ['is cut', Array.from({ length: 20 }, (_, index) => `label-${index}`)],
  ] as [string, string[] | 'fails'][])(
    'waits for a tap where the records cannot be read and the read of a link %s',
    async (_name, labels) => {
      await store();
      vi.spyOn(ModerationModel, 'findOfResource').mockRejectedValue(new Error('unreadable'));
      card(true, ALIAS);
      await answer[URI]([]);
      await answer[ALIAS](labels);

      expect(overlay()).toBeInTheDocument();
      expect(onMedia).not.toHaveBeenCalled();
      await act(async () => overlay()!.click());
      expect(media()).toBeInTheDocument();
    },
  );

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
    expect(await countLabels()).toBe(0);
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
    expect(await storedFor(share.uri)).toMatchObject({ is_blurred: false });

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
    await store();
    card(false);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    await answer[URI]([]);

    expect(media()).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(await stored()).toMatchObject({ is_blurred: true });
  });
});
