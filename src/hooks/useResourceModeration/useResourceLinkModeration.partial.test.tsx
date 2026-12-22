import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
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

const body = (uri: string, labels: string[]) => ({
  resource: { id: uri, uri, scheme: 'https', indexed_at: 1 },
  tags: labels.map((label) => ({ label, taggers: [MODERATOR], taggers_count: 1, tag_uri: null })),
  taggers_count: labels.length,
  replies_count: 0,
  embeds_count: 0,
  collections_count: 0,
});

describe('useResourceLinkModeration, a resource whose links do not all answer', () => {
  /** Settles a link's `by-uri` read: the labels on it, or a failure. */
  let answer: Record<string, (labels: string[] | 'fails') => Promise<void>>;

  const card = (spellingsByUri = true) =>
    render(
      <ResourceModerationScope uri={URI} spellings={[ALIAS]} spellingsByUri={spellingsByUri}>
        <ResourceMediaGate>
          <span data-testid="media" />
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
    nexusQueryClient.clear();
    NexusResourceService.clearBatch({ byIdsMissing: true });
    answer = {};
    const answers = new Map<string, Promise<Response>>();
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
    // Any other request (`by_ids`) fails.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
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
