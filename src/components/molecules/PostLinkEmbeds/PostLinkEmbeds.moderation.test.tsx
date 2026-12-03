import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import type { NexusTag } from '@/services/nexus/nexus.types';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences } from '@/stores/settings/settings.types';
import { PostLinkEmbeds } from './PostLinkEmbeds';

const mocks = vi.hoisted(() => ({ card: vi.fn(), tags: vi.fn() }));
// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => true,
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({ usePinakesCard: mocks.card }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));
// The link's tags as a footer reads them: what `useResourceLinkModeration` (the real one here) decides on.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.tags }));
// The composer's preview is on screen.
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: () => ({ ref: () => {}, isVisible: true }),
}));
vi.mock('@/hooks/useXPost/useXPost', () => ({
  prefetchXPost: () => {},
  useXPost: () => ({ post: null, pending: false }),
}));
vi.mock('react-tweet', () => ({
  useTweet: (id: string) => ({ data: { id_str: id }, error: null, isLoading: false }),
  EmbeddedTweet: () => <div data-testid="twitter-tweet" />,
  TweetSkeleton: () => null,
  TweetNotFound: () => null,
}));

const MODERATOR = 'moderator-pubky';
const NUDITY: NexusTag = { label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false };
const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const X_POST = 'https://x.com/user/status/1234567890';
const VIDEO: TPinakesResourceDetail = { ...videoFixture, also_on: [] };

/** The Nexus answer for the link's tags: `null` while it is read. */
const nexus: { tags: NexusTag[] | null } = { tags: [] };

describe('PostLinkEmbeds, a platform link written into the composer’s text (`EmbedOnPress`)', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.setState({ media: defaultMediaPreferences });
    useSettingsStore.getState().setBlurCensored(true);
    nexus.tags = [];
    mocks.card.mockReset();
    mocks.card.mockReturnValue({ data: null, isLoading: false, isError: false });
    // As `useResourceTags` answers: a read that was not started (`enabled: false`) is still loading.
    mocks.tags.mockReset();
    mocks.tags.mockImplementation((uri: string | null, options?: { enabled?: boolean }) => {
      const tags = uri && options?.enabled !== false ? nexus.tags : null;
      return { tags: tags ?? [], isLoading: Boolean(uri) && !tags, isError: false, isAtReadLimit: false };
    });
    await db.initialize();
    await ModerationModel.table.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['YouTube video', YOUTUBE, 'Play on YouTube', 'iframe'],
    ['X post', X_POST, 'Show on x.com', '[data-testid="twitter-tweet"]'],
  ])(
    'holds a %s’s press while its tags are read, then shows it: the embed only on that press',
    async (_, link, name, embed) => {
      nexus.tags = null;
      const { rerender } = render(<PostLinkEmbeds content={`Watch ${link}`} isComposing />);
      await act(async () => {});

      // Read at once and once: the composer's own resolve, never a re-read.
      expect(mocks.card).toHaveBeenCalledWith(link, { resolve: true });
      // The tags are read in the composer too: the press does not wait for a read that never starts.
      expect(mocks.tags.mock.calls.at(-1)?.[1]).toMatchObject({ enabled: true });
      expect(screen.getByTestId('show-embed-placeholder')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();

      nexus.tags = [];
      rerender(<PostLinkEmbeds content={`Watch ${link}`} isComposing />);

      const press = await screen.findByRole('button', { name });
      expect(screen.queryByTestId('show-embed-placeholder')).not.toBeInTheDocument();
      expect(document.querySelector(embed)).toBeNull();
      fireEvent.click(press);
      expect(document.querySelector(embed)).not.toBeNull();
    },
  );

  it('makes a moderated link’s pill a reveal alone; revealed, it is the Play', async () => {
    nexus.tags = [NUDITY];
    render(<PostLinkEmbeds content={`Watch ${YOUTUBE}`} isComposing />);

    // The pill is the reveal (the thumbnail's blurred place is one too).
    const pill = await screen.findByTestId('reveal-embed');
    expect(pill).toHaveAccessibleName('Show moderated content');
    expect(screen.queryByRole('button', { name: 'Play on YouTube' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(pill);
    });

    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play on YouTube' })).toBeInTheDocument();
  });

  describe('with a Pinakes card (`EmbedOnPressCard`)', () => {
    beforeEach(() => mocks.card.mockReturnValue({ data: VIDEO, isLoading: false, isError: false }));

    it('previews the video’s drawn player once its tags are read, its place held until then', async () => {
      nexus.tags = null;
      const { rerender } = render(<PostLinkEmbeds content={`Watch ${VIDEO.uri}`} isComposing />);
      await act(async () => {});

      expect(mocks.tags.mock.calls.at(-1)?.[1]).toMatchObject({ enabled: true });
      expect(screen.getByTestId('resource-media-pending')).toBeInTheDocument();
      expect(screen.queryByTestId('player-facade')).not.toBeInTheDocument();

      nexus.tags = [];
      rerender(<PostLinkEmbeds content={`Watch ${VIDEO.uri}`} isComposing />);

      expect(await screen.findByTestId('player-facade')).toBeInTheDocument();
      expect(document.querySelector('iframe')).toBeNull();
    });

    it('draws a moderated video’s player blurred, the player only after the tap', async () => {
      nexus.tags = [NUDITY];
      render(<PostLinkEmbeds content={`Watch ${VIDEO.uri}`} isComposing />);

      const blurred = await screen.findByTestId('resource-media-blurred');
      expect(screen.queryByTestId('player-facade')).not.toBeInTheDocument();

      await act(async () => {
        fireEvent.click(blurred);
      });

      expect(screen.getByTestId('player-facade')).toBeInTheDocument();
      expect(document.querySelector('iframe')).toBeNull();
    });
  });
});
