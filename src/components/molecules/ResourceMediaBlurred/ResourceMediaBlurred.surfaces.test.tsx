import { type ReactNode, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { TResourceModerationStatus } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { GenericPreview } from '@/molecules/PostLinkEmbeds/Providers/Generic/GenericPreview';
import { ResourceCard } from '@/molecules/ResourceCard/ResourceCard';
import { ResourceLinkCard } from '@/molecules/ResourceCard/ResourceLinkCard';
import { ResourcePost, type TResourcePost } from '@/molecules/ResourceCard/ResourcePost';
import { ResourceAudioArt } from '@/molecules/ResourcePlayer/ResourceAudioArt';
import { getPlayerTarget } from '@/molecules/ResourcePlayer/resourcePlayer.utils';
import { FACADE_ROW_CLASS, ResourcePlayerFacade } from '@/molecules/ResourcePlayer/ResourcePlayerFacade';
import { ResourcePostPress } from '@/molecules/ResourcePlayer/ResourcePostPress';
import { ResourceEpisodesSection } from '@/organisms/ResourceDetails/ResourceEpisodesSection';
import articleFixture from '@/services/pinakes/fixtures/by-uri.article.json';
import musicFixture from '@/services/pinakes/fixtures/by-uri.music-recording.json';
import placeFixture from '@/services/pinakes/fixtures/by-uri.place.json';
import podcastFixture from '@/services/pinakes/fixtures/by-uri.podcast.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesEpisode, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { ResourceModerationProvider } from './ResourceModerationContext';

const mocks = vi.hoisted(() => ({ og: vi.fn(), episodes: [] as unknown[] }));

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({ useOgMetadata: mocks.og }));
// A show page's Episodes section: its list, its rows' tags and its scroll have their own tests.
vi.mock('@/hooks/useShowEpisodes/useShowEpisodes', () => ({
  useShowEpisodes: () => ({
    episodes: mocks.episodes,
    isLoading: false,
    isError: false,
    hasMore: false,
    isTruncated: false,
    isLoadingMore: false,
    isMoreError: false,
    loadMore: async () => {},
    retry: () => {},
  }),
}));
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({
    tags: [],
    isLoading: false,
    isAtReadLimit: false,
    isError: false,
    addTag: vi.fn(),
    toggleTag: vi.fn(),
  }),
}));
vi.mock('@/hooks/useInfiniteScroll/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ sentinelRef: () => undefined, isStalled: false, resumeAutoLoad: () => {} }),
}));
// The map itself has its own tests: here only whether it is drawn.
vi.mock('@/molecules/ResourceMap/ResourceMap', () => ({
  ResourceMap: () => <div data-testid="resource-map" />,
}));
vi.mock('embla-carousel-react', () => {
  const api = {
    scrollPrev: () => {},
    scrollNext: () => {},
    canScrollPrev: () => false,
    canScrollNext: () => false,
    selectedScrollSnap: () => 0,
    on: () => {},
    off: () => {},
    scrollTo: () => {},
  };
  return { default: () => [() => {}, api] };
});

const ARTICLE: TPinakesResourceDetail = articleFixture;
const VIDEO_PAGE: TPinakesResourceDetail = {
  ...ARTICLE,
  type: 'VideoObject',
  type_path: ['Thing', 'CreativeWork', 'MediaObject', 'VideoObject'],
  embed: {
    provider: 'youtube',
    kind: 'video',
    src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0',
    height: null,
    aspect: 1.7778,
    allow: ['autoplay'],
    autoplay_param: 'autoplay=1',
  },
};
const PLACE = asOpaque<TPinakesResourceDetail>(placeFixture);
const SONG = asOpaque<TPinakesResourceDetail>(musicFixture);
const VIDEO = asOpaque<TPinakesResourceDetail>(videoFixture);
const EPISODE: TPinakesResourceDetail = {
  ...podcastFixture,
  type: 'PodcastEpisode',
  type_path: ['Thing', 'CreativeWork', 'Episode', 'PodcastEpisode'],
  stream: { url: 'https://example.org/episode.mp3', type: 'audio/mpeg', preview: false, duration_s: 2728 },
};

const SHOW: TPinakesResourceDetail = podcastFixture;
/** The episodes its page lists (`ResourceEpisodesSection`), the second with art of its own. */
const SHOW_EPISODES: TPinakesEpisode[] = [1, 2].map((n) => ({
  uri: `https://example.org/show/episode-${n}`,
  name: `Episode ${n}`,
  guid: `guid-${n}`,
  image: n === 2 ? 'https://example.org/show/episode-2.jpg' : null,
  published: '2026-11-10T23:52:44Z',
  stream: { url: `https://example.org/show/${n}.mp3`, type: 'audio/mpeg', duration_s: 1800, preview: false },
}));

/** A music recording with a public preview: the browser's own audio player under its cover. */
const PREVIEW: TPinakesResourceDetail = {
  ...SONG,
  stream: { url: 'https://example.org/preview.mp3', type: 'audio/mpeg', preview: true, duration_s: 30 },
};

const POST: TResourcePost = {
  network: 'x',
  text: 'a photo',
  entities: [],
  authorName: 'Some One',
  handle: 'someone',
  avatar: '/api/image?uri=a&src=avatar',
  verified: false,
  verifiedType: null,
  avatarSquare: false,
  authorUrl: 'https://x.com/someone',
  url: 'https://x.com/someone/status/1',
  published: '2026-11-20T16:33:00.000Z',
  media: [
    { kind: 'photo', src: '/api/image?uri=a&src=photo', width: 800, height: 600, alt: 'A photo', videoUrl: null },
  ],
  quoted: null,
  counts: null,
  language: null,
  contentWarning: null,
  sensitive: false,
  fromPost: true,
};

/** A resource whose moderation starts at `status`; a tap on its blurred media reveals it. */
function Moderated({ status = 'blurred', children }: { status?: TResourceModerationStatus; children: ReactNode }) {
  const [shown, setShown] = useState(status);
  return (
    <ResourceModerationProvider value={{ status: shown, reveal: () => setShown('clear') }}>
      {children}
    </ResourceModerationProvider>
  );
}

/**
 * Nothing of the resource's media is in the page: no image, frame, video or audio, no image route address.
 * The site's icon (`/api/favicon`, the source line's mark) is no media of the resource and stays.
 */
function expectNoMedia() {
  expect(
    document.querySelectorAll('img:not([data-testid="resource-source-favicon"]), iframe, video, audio'),
  ).toHaveLength(0);
  expect(document.body.innerHTML).not.toContain('/api/image');
}

const reveal = () => fireEvent.click(screen.getByTestId('resource-media-blurred'));

describe('a moderated resource’s media', () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(() => {
    mocks.og.mockReturnValue({ metadata: null, isLoading: false, error: null });
    mocks.episodes = [];
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    // No image route was ever fetched for it.
    expect(fetchSpy.mock.calls.some(([input]) => String(input).includes('/api/image'))).toBe(false);
    vi.restoreAllMocks();
  });

  it('blurs a card’s thumbnail (icon only), title and description staying, and shows it on a tap', () => {
    render(
      <Moderated>
        <ResourceCard card={ARTICLE} href={ARTICLE.uri} />
      </Moderated>,
    );

    expectNoMedia();
    const blurred = screen.getByRole('button', { name: 'Show moderated content' });
    expect(blurred).toHaveAttribute('data-resource-controls');
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent(ARTICLE.name!);
    expect(screen.getByTestId('resource-card-type')).toBeInTheDocument();

    reveal();

    expect(screen.getByTestId('resource-card-image').querySelector('img')).not.toBeNull();
  });

  it('blurs an image that stands in for an embed, at the 16:9 place under the text', () => {
    render(
      <Moderated>
        <ResourceCard card={VIDEO_PAGE} href={VIDEO_PAGE.uri} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.getByTestId('resource-media-blurred')).toHaveClass('aspect-video');
    expect(screen.getByTestId('resource-media-blurred')).toHaveTextContent('Content moderated.');

    reveal();

    expect(screen.getByTestId('resource-card-image').querySelector('img')).not.toBeNull();
  });

  it('holds a card’s media with a quiet placeholder while its tags are read', () => {
    render(
      <Moderated status="pending">
        <ResourceCard card={ARTICLE} href={ARTICLE.uri} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.getByTestId('resource-media-pending')).toBeInTheDocument();
    expect(screen.queryByText('Content moderated.')).not.toBeInTheDocument();
  });

  it('draws a place’s map only once revealed', () => {
    render(
      <Moderated>
        <ResourceCard card={PLACE} href={PLACE.uri} />
      </Moderated>,
    );

    expect(screen.queryByTestId('resource-map')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-media-blurred')).toHaveClass('h-36');

    reveal();

    expect(screen.getByTestId('resource-map')).toBeInTheDocument();
  });

  it('blurs a post look’s media and shows the author’s initial, not their picture', () => {
    render(
      <Moderated>
        <ResourcePost post={POST} href="/resource?uri=x" />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.queryByTestId('resource-card-post-avatar')).not.toBeInTheDocument();
    expect(screen.getByTestId('resource-card-title')).toHaveTextContent('a photo');

    reveal();

    expect(screen.getByTestId('resource-card-post-media').querySelector('img')).toHaveAttribute(
      'src',
      '/api/image?uri=a&src=photo',
    );
    expect(screen.getByTestId('resource-card-post-avatar')).toBeInTheDocument();
  });

  it('keeps a post’s video still while a link that came later is read, its Play loading nothing until then', () => {
    const video = { ...POST.media[0], kind: 'video' as const, videoUrl: 'https://video.example/a.mp4' };
    const show = (status: TResourceModerationStatus) => (
      <ResourceModerationProvider value={{ status, keepsLoaded: status === 'pending', reveal: vi.fn() }}>
        <ResourcePost post={{ ...POST, media: [video] }} href="/resource?uri=x" />
      </ResourceModerationProvider>
    );
    const { rerender } = render(show('clear'));
    const play = screen.getByTestId('resource-card-post-play');
    const avatar = screen.getByTestId('resource-card-post-avatar');

    rerender(show('pending'));
    expect(screen.getByTestId('resource-card-post-play')).toBe(play);
    expect(screen.getByTestId('resource-card-post-avatar')).toBe(avatar);
    fireEvent.click(play);
    expect(screen.queryByTestId('resource-card-post-video')).not.toBeInTheDocument();

    rerender(show('clear'));
    fireEvent.click(play);
    expect(screen.getByTestId('resource-card-post-video')).toBeInTheDocument();
  });

  describe('playing by a press when the moderator’s label is found', () => {
    /** Every card below is of the one resource, whose status `to` sets from outside, or a tap on a blurred place. */
    function Late({ children }: { children: ReactNode }) {
      const [status, setStatus] = useState<TResourceModerationStatus>('clear');
      return (
        <ResourceModerationProvider
          value={{ status, keepsLoaded: status === 'pending', reveal: () => setStatus('clear') }}
        >
          {(['clear', 'pending', 'blurred'] as const).map((next) => (
            <button key={next} type="button" data-testid={`to-${next}`} onClick={() => setStatus(next)} />
          ))}
          {children}
        </ResourceModerationProvider>
      );
    }
    const to = (status: TResourceModerationStatus) => fireEvent.click(screen.getByTestId(`to-${status}`));

    it('forgets the press on a post’s video: the reveal shows its still again', () => {
      const video = { ...POST.media[0], kind: 'video' as const, videoUrl: 'https://video.example/a.mp4' };
      render(
        <Late>
          <ResourcePost post={{ ...POST, media: [video] }} href="/resource?uri=x" />
        </Late>,
      );
      fireEvent.click(screen.getByTestId('resource-card-post-play'));
      expect(screen.getByTestId('resource-card-post-video')).toBeInTheDocument();

      to('blurred');
      expectNoMedia();
      reveal();
      expect(screen.queryByTestId('resource-card-post-video')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-card-post-play')).toBeInTheDocument();
    });

    it.each([
      ['audio', 'https://example.com/a.mp3', 'audio'],
      ['video', 'https://example.com/a.mp4', 'video'],
      ['image', 'https://example.com/a.jpg', '[data-testid="image-file-pressed"]'],
    ])('plays only the %s file tapped, of two cards of it that both played', (type, url, player) => {
      mocks.og.mockReturnValue({ metadata: { url, title: null, image: null, type }, isLoading: false, error: null });
      render(
        <Late>
          <div data-testid="first">
            <GenericPreview url={url} />
          </div>
          <div data-testid="second">
            <GenericPreview url={url} />
          </div>
        </Late>,
      );
      const press = type === 'image' ? 'show-image' : 'show-embed';
      for (const button of screen.getAllByTestId(press)) fireEvent.click(button);
      const players = [...document.querySelectorAll(player)];
      expect(players).toHaveLength(2);

      // While a link that came later is read, each plays on
      to('pending');
      expect([...document.querySelectorAll(player)]).toEqual(players);
      to('blurred');
      expectNoMedia();
      const second = within(screen.getByTestId('second'));
      fireEvent.click(second.getByTestId('resource-media-blurred'));

      expect(document.querySelectorAll(player)).toHaveLength(1);
      expect(screen.getByTestId('second').querySelector(player)).not.toBeNull();
      expect(within(screen.getByTestId('first')).getByTestId(press)).toHaveAttribute('aria-expanded', 'false');

      // Blurred once more and revealed elsewhere: that tap is over too
      to('blurred');
      to('clear');
      expect(document.querySelectorAll(player)).toHaveLength(0);
    });
  });

  it.each([
    ['an audio player', SONG],
    ['a video player', VIDEO],
  ])('draws %s blurred, with no Play until revealed, then the press loads it as before', (_, card) => {
    const onPlay = vi.fn();
    render(
      <Moderated>
        <ResourcePlayerFacade card={card} target={getPlayerTarget(card.uri)!} title={card.name!} onPlay={onPlay} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.queryByTestId('player-facade')).not.toBeInTheDocument();

    reveal();
    expect(onPlay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('player-facade'));

    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('blurs a link card’s preview image and its player', () => {
    mocks.og.mockReturnValue({
      metadata: { title: 'A page', image: 'https://example.com/og.jpg', type: 'website', url: 'https://example.com' },
      isLoading: false,
      error: null,
    });
    render(
      <Moderated>
        <ResourceLinkCard url="https://example.com/page" player={<iframe title="player" />} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.getByTestId('resource-link-card-title')).toHaveTextContent('A page');
    expect(screen.getAllByRole('button', { name: 'Show moderated content' })).toHaveLength(2);

    fireEvent.click(screen.getAllByRole('button', { name: 'Show moderated content' })[0]);

    expect(screen.getByTestId('resource-link-card-image')).toBeInTheDocument();
    expect(screen.getByTitle('player')).toBeInTheDocument();
  });

  it('blurs an audio’s cover', () => {
    render(
      <Moderated>
        <ResourceAudioArt image="/api/image?uri=a&src=cover" />
      </Moderated>,
    );

    expectNoMedia();
    reveal();
    expect(screen.getByTestId('resource-audio-art')).toBeInTheDocument();
  });

  it('holds no place for an embed’s image while the tags are read: its own shape is not known yet', () => {
    render(
      <Moderated status="pending">
        <ResourceCard card={VIDEO_PAGE} href={VIDEO_PAGE.uri} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
    expect(screen.queryByTestId('resource-media-blurred')).not.toBeInTheDocument();
  });

  it('holds a post look’s media in its own shape while the tags are read, none where it is unknown', () => {
    const { unmount } = render(
      <Moderated status="pending">
        <ResourcePost post={POST} href="/resource?uri=x" />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.getByTestId('resource-media-pending')).toHaveStyle({ aspectRatio: String(800 / 600) });
    unmount();

    render(
      <Moderated status="pending">
        <ResourcePost post={{ ...POST, media: [{ ...POST.media[0], width: null, height: null }] }} href="/r" />
      </Moderated>,
    );
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
  });

  it('moves the focus to the drawn player revealed from its blurred place', () => {
    render(
      <Moderated>
        <ResourcePlayerFacade card={VIDEO} target={getPlayerTarget(VIDEO.uri)!} title={VIDEO.name!} onPlay={vi.fn()} />
      </Moderated>,
    );

    reveal();

    expect(screen.getByTestId('player-facade')).toHaveFocus();
  });

  it('holds the post press at the press row’s own height, then its press takes the focus', () => {
    render(
      <Moderated>
        <ResourcePostPress link="https://x.com/a/status/1" siteName="x.com" isOpen={false} onOpenChange={vi.fn()}>
          {null}
        </ResourcePostPress>
      </Moderated>,
    );

    expect(screen.queryByTestId('post-press')).not.toBeInTheDocument();
    const blurred = screen.getByTestId('resource-media-blurred');
    expect(blurred).toHaveClass('absolute', 'inset-0');
    // The row's padding around its Play glyph gives the place its height.
    const row = blurred.parentElement!.querySelector('[aria-hidden="true"].invisible')!;
    expect(row).toHaveClass(...FACADE_ROW_CLASS.split(' '));

    reveal();

    expect(screen.getByTestId('post-press')).toHaveFocus();
  });

  it('streams nothing from a moderated episode’s Play: it reveals it, and plays once shown', () => {
    render(
      <Moderated>
        <ResourceCard card={EPISODE} href={EPISODE.uri} />
      </Moderated>,
    );
    const audio = screen.getByTestId('resource-card-audio');
    // The reveal shows the moderation's eye, not Play.
    const revealButton = within(audio).getByRole('button', { name: 'Show moderated content' });
    expect(revealButton.querySelector('.lucide-eye-off')).not.toBeNull();
    expect(revealButton.querySelector('.lucide-play')).toBeNull();

    fireEvent.click(revealButton);

    // Revealed (its cover too), nothing streamed yet: the next Play plays it.
    expect(document.querySelector('audio')).toBeNull();
    const play = within(audio).getByRole('button', { name: `Play ${EPISODE.name}` });
    expect(play.querySelector('.lucide-play')).not.toBeNull();
    fireEvent.click(play);
    expect(screen.getByTestId('resource-player-audio')).toHaveAttribute('src', 'https://example.org/episode.mp3');
  });

  it('does nothing on an episode’s Play while its tags are read', () => {
    render(
      <Moderated status="pending">
        <ResourceCard card={EPISODE} href={EPISODE.uri} />
      </Moderated>,
    );

    const play = within(screen.getByTestId('resource-card-audio')).getByRole('button', { name: /Play/ });
    // Says it does nothing yet, still in the tab order.
    expect(play).toHaveAttribute('aria-disabled', 'true');
    expect(play).not.toBeDisabled();
    fireEvent.click(play);

    expectNoMedia();
  });

  it('holds every row of a show page’s Episodes section: a row only reveals, then its Play streams', async () => {
    mocks.episodes = SHOW_EPISODES;
    render(
      <Moderated>
        <ResourceEpisodesSection card={SHOW} />
      </Moderated>,
    );
    const rows = screen.getAllByTestId('resource-episode');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(within(row).queryByRole('button', { name: /^Play / })).not.toBeInTheDocument();
      expect(within(row).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
    }
    expectNoMedia();

    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Show moderated content' }));

    // Revealed, every row: nothing streamed, no cover asked for, until a Play (once the episode's own
    // moderation, its own untagged tags, is read too).
    expectNoMedia();
    const play = within(rows[1]).getByRole('button', { name: 'Play Episode 2' });
    await waitFor(() => expect(play).not.toHaveAttribute('aria-disabled'));
    expectNoMedia();
    fireEvent.click(play);
    expect(screen.getByTestId('resource-player-audio')).toHaveAttribute('src', 'https://example.org/show/2.mp3');
  });

  it('does nothing on a Play of a show page’s Episodes section while the show’s tags are read', () => {
    mocks.episodes = SHOW_EPISODES;
    render(
      <Moderated status="pending">
        <ResourceEpisodesSection card={SHOW} />
      </Moderated>,
    );

    for (const play of screen.getAllByRole('button', { name: /^Play Episode/ })) {
      expect(play).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(play);
    }

    expectNoMedia();
  });

  it('keeps an episode’s Play enabled once its media may play', () => {
    render(
      <Moderated status="clear">
        <ResourceCard card={EPISODE} href={EPISODE.uri} />
      </Moderated>,
    );

    expect(
      within(screen.getByTestId('resource-card-audio')).getByRole('button', { name: `Play ${EPISODE.name}` }),
    ).not.toHaveAttribute('aria-disabled');
  });

  it('holds a recording’s preview audio at its bar’s place: no audio before the reveal', () => {
    render(
      <Moderated>
        <ResourceCard card={PREVIEW} href={PREVIEW.uri} />
      </Moderated>,
    );

    expectNoMedia();
    const bar = screen.getByTestId('resource-card-preview-blurred');
    expect(bar).toHaveClass('h-14', 'w-full');
    expect(bar).toHaveAccessibleName('Show moderated content');
    expect(screen.getByText('Preview')).toBeInTheDocument();

    fireEvent.click(bar);

    const audio = screen.getByTestId('resource-card-audio');
    expect(audio).toHaveAttribute('src', 'https://example.org/preview.mp3');
    // Nothing is fetched before its own Play.
    expect(audio).toHaveAttribute('preload', 'none');
  });

  it('holds a recording’s preview audio while its tags are read', () => {
    render(
      <Moderated status="pending">
        <ResourceCard card={PREVIEW} href={PREVIEW.uri} />
      </Moderated>,
    );

    expectNoMedia();
    expect(screen.queryByTestId('resource-card-audio')).not.toBeInTheDocument();
  });

  it.each([
    ['audio', 'h-14'],
    ['video', 'aspect-video'],
  ] as const)(
    'has no Play on a moderated %s file link: its player’s place is blurred, a tap there plays it in place',
    (type, place) => {
      mocks.og.mockReturnValue({
        metadata: { url: `https://example.com/a.${type}`, title: null, image: null, type },
        isLoading: false,
        error: null,
      });
      render(
        <Moderated>
          <GenericPreview url={`https://example.com/a.${type}`} />
        </Moderated>,
      );

      expect(screen.queryByTestId('show-embed')).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-media-blurred')).toHaveClass(place);
      expectNoMedia();

      const placeBox = screen.getByTestId('resource-link-card-player');
      reveal();

      // The reveal is the press: the player loads in the same place, which keeps the focus; the pill closes it.
      expect(screen.queryByTestId('resource-media-blurred')).not.toBeInTheDocument();
      const media = document.querySelector(type);
      expect(media).not.toBeNull();
      expect(placeBox).toContainElement(media as HTMLElement);
      expect(document.activeElement).toContainElement(media as HTMLElement);
      expect(screen.getByTestId('show-embed')).toHaveAttribute('aria-expanded', 'true');
    },
  );

  it('opens no player on a reveal from another place of the file link (its preview image)', () => {
    mocks.og.mockReturnValue({
      metadata: { url: 'https://example.com/a.mp3', title: null, image: 'https://example.com/og.jpg', type: 'audio' },
      isLoading: false,
      error: null,
    });
    render(
      <Moderated>
        <GenericPreview url="https://example.com/a.mp3" />
      </Moderated>,
    );
    // The preview image's place first, then the player's.
    const places = screen.getAllByRole('button', { name: 'Show moderated content' });
    expect(places).toHaveLength(2);

    fireEvent.click(places[0]);

    expect(document.querySelector('audio')).toBeNull();
    expect(screen.getByTestId('show-embed')).toHaveAttribute('aria-expanded', 'false');
  });

  it('has no Play but holds its place for a file link while its tags are read', () => {
    mocks.og.mockReturnValue({
      metadata: { url: 'https://example.com/a.mp3', title: null, image: null, type: 'audio' },
      isLoading: false,
      error: null,
    });
    render(
      <Moderated status="pending">
        <GenericPreview url="https://example.com/a.mp3" />
      </Moderated>,
    );

    expect(screen.queryByTestId('show-embed')).not.toBeInTheDocument();
    // The header does not move once the tags settle.
    expect(screen.getByTestId('show-embed-placeholder')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
  });

  it('shows the media at once outside any moderated resource', () => {
    render(<ResourceCard card={ARTICLE} href={ARTICLE.uri} />);

    expect(screen.getByTestId('resource-card-image').querySelector('img')).not.toBeNull();
    expect(screen.queryByTestId('resource-media-blurred')).not.toBeInTheDocument();
  });
});
