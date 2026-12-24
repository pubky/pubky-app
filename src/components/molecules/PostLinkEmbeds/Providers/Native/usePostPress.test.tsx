import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { getCardPreviewImageUrl, getResourceImageUrl, isResourceImageUrl } from '@/libs/image/resourceImage';
import type { MediaSessionInfo } from '@/libs/utils/mediaSession';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import type { EmbedResourceKind } from '../Provider.types';
import { usePostPress } from './usePostPress';

const xPost = vi.hoisted(() => ({ prefetched: [] as string[] }));
vi.mock('@/hooks/useXPost/useXPost', () => ({
  prefetchXPost: (link: string) => xPost.prefetched.push(link),
  useXPost: () => ({ post: null, pending: false }),
}));
// The real player, with the media session it is given kept for the assertions below.
const player = vi.hoisted(() => ({ session: null as MediaSessionInfo | null | undefined }));
vi.mock(import('@/molecules/ResourceCard/XPostVideo'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    XPostPlayer: (props) => {
      player.session = props.mediaSession;
      return <actual.XPostPlayer {...props} />;
    },
  };
});

const X_LINK = 'https://x.com/user/status/1234567890';
const X_POST: TPinakesResourceDetail = {
  ...videoFixture,
  uri: X_LINK,
  name: 'A post on X',
  description: null,
  site: 'x.com',
  type: 'SocialMediaPosting',
  type_path: ['Thing', 'CreativeWork', 'SocialMediaPosting'],
  image: null,
  also_on: [],
};
/** A card of the link's shape alone: no post text to tell. */
const UNTOLD: TPinakesResourceDetail = { ...X_POST, name: 'Post on x.com', facts: {} };
const VIDEO_POST: TPinakesResourceDetail = {
  ...X_POST,
  type: 'VideoObject',
  type_path: ['Thing', 'CreativeWork', 'MediaObject', 'VideoObject'],
};

interface HarnessProps {
  card: TPinakesResourceDetail | null;
  link?: string;
  kind?: EmbedResourceKind;
  inCard?: boolean;
  blocked?: boolean;
  failed?: boolean;
  canOpen?: boolean;
  pending?: boolean;
  /** The post's link preview image, which `usePostPreviewImage` reads only for a card with no image. */
  previewImage?: string | null;
  onFailed?: () => void;
  moderation?: UseResourceModerationResult;
}

function Harness({
  card,
  link = X_LINK,
  kind = 'post',
  inCard = true,
  blocked,
  failed = false,
  canOpen,
  pending = false,
  previewImage = null,
  onFailed = () => {},
  moderation,
}: HarnessProps) {
  const press = usePostPress(card, link, {
    kind,
    postPreview: { image: previewImage, pending },
    inCard,
    blocked,
    failed,
    onFailed,
    canOpen,
    moderation,
    renderEmbed: ({ onError }) => (
      <button type="button" data-testid="platform-embed" onClick={onError}>
        The platform’s embed
      </button>
    ),
  });
  return (
    <div
      data-testid="harness"
      data-from-card={press.isPostFromCard}
      data-press-in-card={press.pressInCard}
      data-open={press.isOpen}
    >
      <div data-testid="pill">{press.pill}</div>
      <div data-testid="player">{press.player}</div>
    </div>
  );
}

const state = () => screen.getByTestId('harness').dataset;

describe('usePostPress', () => {
  beforeEach(() => {
    xPost.prefetched = [];
    player.session = undefined;
  });

  it('shows a post the card tells with nothing to press, holding the pill’s place while its preview is read', () => {
    const { rerender } = render(<Harness card={X_POST} pending />);

    expect(state()).toMatchObject({ fromCard: 'true', pressInCard: 'false', open: 'false' });
    expect(screen.getByTestId('show-embed-placeholder')).toBeInTheDocument();
    expect(screen.getByTestId('player')).toBeEmptyDOMElement();

    rerender(<Harness card={X_POST} />);
    expect(screen.getByTestId('pill')).toBeEmptyDOMElement();
  });

  it('puts the press of a post the card cannot tell inside the card, with no pill', () => {
    render(<Harness card={UNTOLD} />);

    expect(state()).toMatchObject({ fromCard: 'false', pressInCard: 'true', open: 'false' });
    expect(screen.getByTestId('pill')).toBeEmptyDOMElement();
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show post from x.com' }));
    expect(state().open).toBe('true');
    expect(screen.getByTestId('platform-embed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close the x.com post' }));
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
  });

  it('names the site as Pinakes sends it, else by the link’s host, else the link as written: never a name of the app’s', () => {
    const { rerender } = render(<Harness card={{ ...UNTOLD, site: 'X' }} />);
    expect(screen.getByRole('button', { name: 'Show post from X' })).toBeInTheDocument();

    rerender(<Harness card={{ ...UNTOLD, site: ' ' }} />);
    expect(screen.getByRole('button', { name: 'Show post from x.com' })).toBeInTheDocument();

    // A link that is no web link, on a card with no site and no web link: nothing to name it by but the link.
    const id = 'at://did:plc:ab/app.bsky.feed.post/1';
    const bare = { ...UNTOLD, uri: id, site: null, refs: [], open_in: [] };
    rerender(<Harness card={bare} link={id} inCard={false} />);
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName(`Show on ${id}`);
  });

  it('names a card whose only link carries a username and password by its host, never by the link', () => {
    const link = 'https://alice:secret@x.com/user/status/1234567890';
    // A post Pinakes could not read keeps its press in the card.
    const bare = { ...UNTOLD, uri: link, site: null, refs: [], open_in: [], status: 'unreachable' };
    const { rerender } = render(<Harness card={bare} link={link} />);
    expect(screen.getByRole('button', { name: 'Show post from x.com' })).toBeInTheDocument();

    rerender(<Harness card={bare} link={link} inCard={false} />);
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName('Show on x.com');
  });

  it('gives a post with a video the pill, which opens the platform’s embed and closes it again', () => {
    render(<Harness card={VIDEO_POST} />);

    expect(state()).toMatchObject({ fromCard: 'false', pressInCard: 'false' });
    const pill = screen.getByRole('button', { name: 'Play on x.com' });
    // Reaching for it starts reading the post.
    fireEvent.pointerDown(pill);
    expect(xPost.prefetched).toEqual([X_LINK]);

    fireEvent.click(pill);
    expect(screen.getByTestId('native-embed-body')).toContainElement(screen.getByTestId('platform-embed'));
    fireEvent.click(screen.getByRole('button', { name: 'Close the x.com video' }));
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
  });

  it('gives a video the pill too, never the press inside the card', () => {
    render(<Harness card={{ ...videoFixture, also_on: [] }} kind="video" />);

    expect(state()).toMatchObject({ fromCard: 'false', pressInCard: 'false' });
    expect(screen.getByTestId('show-embed')).toHaveAccessibleName(/^Play on /);
  });

  it('closes an embed the platform cannot show, telling the caller', () => {
    const onFailed = vi.fn();
    const { rerender } = render(<Harness card={VIDEO_POST} onFailed={onFailed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));

    fireEvent.click(screen.getByTestId('platform-embed'));

    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(state().open).toBe('false');
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();

    // Once failed there is nothing to press any more: no pill, no press, no held place.
    rerender(<Harness card={VIDEO_POST} failed onFailed={onFailed} />);
    expect(screen.getByTestId('pill')).toBeEmptyDOMElement();
    rerender(<Harness card={UNTOLD} failed onFailed={onFailed} />);
    expect(state().pressInCard).toBe('false');
    expect(screen.getByTestId('player')).toBeEmptyDOMElement();
  });

  it.each([
    ['beside a card player’s own controls', { blocked: true }],
    ['without a card', { card: null }],
  ])('offers nothing to press %s', (_case, props) => {
    render(<Harness card={UNTOLD} {...props} />);

    expect(state()).toMatchObject({ fromCard: 'false', pressInCard: 'false', open: 'false' });
    expect(screen.getByTestId('pill')).toBeEmptyDOMElement();
    expect(screen.getByTestId('player')).toBeEmptyDOMElement();
  });

  it.each([
    ['from the pill', VIDEO_POST, 'Play on x.com'],
    ['inside the card', UNTOLD, 'Show post from x.com'],
  ])('forgets a press %s once there is nothing to press: back, it opens nothing by itself', (_case, card, name) => {
    const { rerender } = render(<Harness card={card} />);
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByTestId('platform-embed')).toBeInTheDocument();

    rerender(<Harness card={card} blocked />);
    expect(state().open).toBe('false');
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();

    rerender(<Harness card={card} />);
    expect(state().open).toBe('false');
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
    // The same press is offered again, closed.
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('keeps the pill without our card (the link’s own body takes the embed) and no press in the card', () => {
    render(<Harness card={UNTOLD} inCard={false} />);

    expect(state()).toMatchObject({ fromCard: 'false', pressInCard: 'false' });
    fireEvent.click(screen.getByRole('button', { name: 'Show on x.com' }));
    expect(state().open).toBe('true');
  });

  it.each([
    ['from the pill', VIDEO_POST, 'Play on x.com'],
    ['inside the card', UNTOLD, 'Show post from x.com'],
  ])('forgets a press %s once the resource is blurred: revealed, it waits for a new one', (_case, card, name) => {
    const at = (status: UseResourceModerationResult['status']) => (
      <Harness card={card} moderation={{ status, reveal: vi.fn() }} />
    );
    const { rerender } = render(at('clear'));
    fireEvent.click(screen.getByRole('button', { name }));
    const embed = screen.getByTestId('platform-embed');

    // Tags that are only read again unload nothing
    rerender(at('pending'));
    expect(screen.getByTestId('platform-embed')).toBe(embed);

    rerender(at('blurred'));
    expect(state().open).toBe('false');
    rerender(at('clear'));
    expect(state().open).toBe('false');
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name }));
    expect(state().open).toBe('true');
  });

  it('holds the pill by the resource’s moderation: its place while the tags are read, a reveal while moderated', () => {
    const reveal = vi.fn();
    const { rerender } = render(<Harness card={VIDEO_POST} moderation={{ status: 'pending', reveal }} />);
    expect(screen.getByTestId('show-embed-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('show-embed')).not.toBeInTheDocument();

    rerender(<Harness card={VIDEO_POST} moderation={{ status: 'blurred', reveal }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show moderated content' }));
    expect(reveal).toHaveBeenCalledOnce();
    // The reveal opens nothing and reads nothing from the platform.
    expect(state().open).toBe('false');
    expect(xPost.prefetched).toEqual([]);

    rerender(<Harness card={VIDEO_POST} moderation={{ status: 'clear', reveal }} />);
    expect(screen.getByRole('button', { name: 'Play on x.com' })).toBeInTheDocument();
  });

  it('gives the media session the video’s still on the app’s image route: the link preview’s, else the card’s own', () => {
    const still = () => [player.session?.artwork].flat()[0];
    const image = 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/still.jpg';

    // A card with no image of its own: its link's preview image.
    const { unmount } = render(<Harness card={VIDEO_POST} previewImage={image} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));
    expect(still()).toBe(getCardPreviewImageUrl(X_LINK, image));
    unmount();

    // A card with its own image has no preview read (`usePostPreviewImage`): its own image, never none.
    render(<Harness card={{ ...VIDEO_POST, image }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));
    expect(still()).toBe(getResourceImageUrl(X_LINK, image));
    // The session keeps only an address of the image route (`getArtwork`).
    expect(isResourceImageUrl(still())).toBe(true);
    expect(player.session).toMatchObject({ title: 'Video', album: 'x.com' });
  });

  it('gives the media session no still for a card with no image at all, nor one that is not a web address', () => {
    const { unmount } = render(<Harness card={VIDEO_POST} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));
    expect(player.session?.artwork).toEqual([null, undefined]);
    unmount();

    render(<Harness card={{ ...VIDEO_POST, image: 'javascript:alert(1)' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));
    expect(player.session?.artwork).toEqual([null, undefined]);
  });

  it('opens nothing while the card shows something else in the embed’s place', () => {
    render(<Harness card={VIDEO_POST} canOpen={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Play on x.com' }));

    expect(state().open).toBe('false');
    expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
  });
});
