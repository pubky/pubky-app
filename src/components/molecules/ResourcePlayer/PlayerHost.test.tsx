import { type ReactNode, StrictMode, useInsertionEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { useResourceModeration } from '@/hooks/useResourceModeration/useResourceModeration';
import type { TResourceModerationStatus } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { ModerationModel } from '@/models/moderation/moderation';
import { toResourceRecordId } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { PostPreviewNavigableProvider } from '@/molecules/PostPreviewCard/PostPreviewNestingContext';
import { getPlayableEpisodes } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceEpisodes } from '@/molecules/ResourceCard/ResourceEpisodes';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import musicFixture from '@/services/pinakes/fixtures/by-uri.music-recording.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { defaultMediaPreferences, type MediaPreferences } from '@/stores/settings/settings.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { PlayerFrom, PlayerHost } from './PlayerHost';
import { ResourceAudioPlayer } from './ResourceAudioPlayer';
import { useCardPlayer } from './useCardPlayer';
import { getPagePlayer } from './useResourcePlayer';

beforeEach(() => {
  useSettingsStore.setState({ media: defaultMediaPreferences });
  episodeOwn.status = 'clear';
});

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
// An episode row's own moderation, whose read has its tests (`ResourceEpisodes`): clear unless a test says
// otherwise, so a row is held by its show's (the provider around it).
const episodeOwn = vi.hoisted(() => ({ status: 'clear' }));
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: episodeOwn.status, reveal: () => {} }),
}));

const SONG: TPinakesResourceDetail = { ...musicFixture, also_on: [] };
const OTHER_SONG: TPinakesResourceDetail = {
  ...SONG,
  id: 'another-song',
  name: 'Instant Crush',
  uri: 'https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq',
};

function Song({
  card = SONG,
  href = card.uri,
  testId,
  preview,
}: {
  card?: TPinakesResourceDetail;
  href?: string;
  testId: string;
  preview?: boolean;
}) {
  const { embed } = useCardPlayer(card, href, undefined, { preview });
  return <section data-testid={testId}>{embed}</section>;
}

/** A card under its resource's moderation, as every card surface draws it (`held` and the provider). */
function Moderated({ status, testId = 'feed' }: { status: TResourceModerationStatus; testId?: string }) {
  const { embed } = useCardPlayer(SONG, SONG.uri, undefined, { held: status !== 'clear' });
  return (
    <ResourceModerationProvider value={{ status, reveal: () => {} }}>
      <section data-testid={testId}>{embed}</section>
    </ResourceModerationProvider>
  );
}

/**
 * A page: cards inside `[data-hidden]` are laid out nowhere (a feed behind an open post), cards
 * inside `[data-offscreen]` far below the viewport; any other at the top of the screen.
 */
function layOut() {
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return asOpaque<DOMRectList>(this.closest('[data-hidden]') ? [] : [{}]);
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = this.matches('[data-testid="player-host"]') ? 0 : this.closest('[data-offscreen]') ? 5000 : 100;
    const height = this.matches('[data-testid="player-host"]') ? 0 : 80;
    return { top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top } as DOMRect;
  });
}

const frames = () => screen.queryAllByTestId('resource-player-frame');
/**
 * The viewer's press on the player the app draws in the card `testId` (else the page's first): that
 * service's player loads in its place, started, as the page's player. The frames on the page after it.
 */
const load = (testId?: string) => {
  const scope = testId ? within(screen.getByTestId(testId)) : screen;
  fireEvent.click(scope.getAllByTestId('player-facade')[0]);
  return frames();
};
const slotOf = (testId: string) => within(screen.getByTestId(testId)).getByTestId('player-dock-slot');
const dock = () => screen.queryByRole('complementary', { name: `Player dock: ${SONG.name}` });

/** A press inside a player's frame: the pointer is over it, then the frame takes the focus. */
const press = (frame: HTMLElement) =>
  act(() => {
    fireEvent.mouseOver(frame);
    frame.focus();
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(1);
  });

/** Spotify's own word from inside its frame (`playback_update`): it plays or was paused. */
const tell = (frame: HTMLElement, payload: { isPaused: boolean }) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://open.spotify.com',
        source: (frame as HTMLIFrameElement).contentWindow,
        data: { type: 'playback_update', payload },
      }),
    );
  });

/** A scroll: the host places its frames again at the next frame. */
const scroll = () =>
  act(() => {
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(20);
  });

describe('PlayerHost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    layOut();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    push.mockReset();
    window.history.replaceState(null, '', '/');
  });

  it('lays each card’s player over the card, in the host, not in the card', () => {
    render(
      <PlayerHost>
        <Song testId="feed" />
      </PlayerHost>,
    );

    const [frame] = load();
    expect(screen.getByTestId('feed')).not.toContainElement(frame);
    expect(screen.getByTestId('player-host')).toContainElement(frame);
    const box = frame.closest<HTMLElement>('[data-testid="hosted-player"]')!;
    expect(box).toHaveStyle({ top: '100px', left: '0px', width: '400px' });
    // Assistive technology reads it in the card.
    expect(slotOf('feed')).toHaveAttribute('aria-owns', box.id);
  });

  it('takes the keyboard from the card into its player laid over it, which sits at the end of the page', () => {
    render(
      <PlayerHost>
        <Song testId="feed" />
      </PlayerHost>,
    );

    const [frame] = load();
    const into = within(slotOf('feed')).getByRole('button', { name: /^Go to the player: / });
    // Reached by Tab or Shift+Tab, it keeps the focus: nothing moves on focus alone.
    act(() => into.focus());
    expect(document.activeElement).toBe(into);

    // Pressed (Enter or Space press it as a click): into the player.
    fireEvent.click(into);
    expect(document.activeElement).toBe(frame);
  });

  it('keeps the same playing frame across pages: the dock with no card, then the next card of the same link', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    press(frame);
    expect(frame.closest('[data-keep-playing]')).not.toBeNull();
    expect(dock()).toBeNull();

    // Another page: the card is gone, its frame plays on in the dock.
    rerender(
      <PlayerHost>
        <p key="profile">Profile</p>
      </PlayerHost>,
    );
    expect(dock()).toContainElement(frame);
    expect(frames()).toEqual([frame]);

    // The feed again: its new card of the same link takes the playing frame instead of loading its own.
    rerender(
      <PlayerHost>
        <Song key="feed-again" testId="feed-again" />
      </PlayerHost>,
    );
    expect(dock()).toBeNull();
    expect(frames()).toEqual([frame]);
    expect(frame.closest('[data-keep-playing]')).not.toBeNull();
    expect(slotOf('feed-again')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);
  });

  it('shows a player that docked before its frame had loaded once that frame loads, its card gone', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    const region = frame.closest('[data-player-region]')!;
    expect(region).toHaveAttribute('data-load', 'loading');

    // Another page before the service has answered: the frame loads on in the dock, its card gone.
    rerender(
      <PlayerHost>
        <p key="hot">Hot</p>
      </PlayerHost>,
    );
    expect(dock()).toContainElement(frame);
    expect(region).toHaveAttribute('data-load', 'loading');
    expect(within(dock()!).getByTestId('resource-player-placeholder')).toBeInTheDocument();

    // The frame's own load shows it: no card is left to hear it.
    act(() => frame.dispatchEvent(new Event('load')));
    expect(frames()).toEqual([frame]);
    expect(region).toHaveAttribute('data-load', 'ready');
    expect(region).toHaveAttribute('aria-busy', 'false');
    expect(frame).toHaveClass('opacity-100');
    expect(screen.queryByTestId('resource-player-placeholder')).toBeNull();
  });

  it('offers the service’s page in the dock once a player that docked before its frame had loaded has not answered', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    const region = frame.closest('[data-player-region]')!;
    act(() => vi.advanceTimersByTime(6000));

    // Another page before the service has answered: no card is left, the deadline goes on with the frame.
    rerender(
      <PlayerHost>
        <p key="hot">Hot</p>
      </PlayerHost>,
    );
    expect(dock()).toContainElement(frame);
    act(() => vi.advanceTimersByTime(5999));
    expect(region).toHaveAttribute('data-load', 'loading');

    act(() => vi.advanceTimersByTime(1));
    expect(frames()).toEqual([frame]);
    expect(region).toHaveAttribute('data-load', 'slow');
    expect(region).toHaveAttribute('aria-busy', 'false');
    const status = within(dock()!).getByTestId('resource-player-status');
    expect(status).toHaveTextContent('Spotify has not answered.');
    expect(status).not.toHaveClass('sr-only');
    expect(within(dock()!).getByRole('link', { name: 'Open in Spotify' })).toBeInTheDocument();
  });

  it('lays the playing frame over the next card of the same link, never a second one', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    // Drawn by the app until a press: nothing loaded.
    expect(frames()).toEqual([]);
    fireEvent.click(within(screen.getByTestId('feed')).getByTestId('player-facade'));
    const [frame] = frames();
    expect(frame.getAttribute('src')).toContain('open.spotify.com/embed/');

    // Its post opened: the new card of the same link shows the playing frame, not its drawing nor a frame of its own.
    rerender(
      <PlayerHost>
        <Song key="post" testId="post" />
      </PlayerHost>,
    );
    expect(within(screen.getByTestId('post')).queryByTestId('player-facade')).not.toBeInTheDocument();
    expect(frames()).toEqual([frame]);
    expect(slotOf('post')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);

    // Another page, the frame in the dock, closed there: a card of the link shows its drawing again, nothing loaded.
    rerender(
      <PlayerHost>
        <p key="profile">Profile</p>
      </PlayerHost>,
    );
    expect(dock()).toContainElement(frame);
    fireEvent.click(screen.getByTestId('player-dock-close'));
    rerender(
      <PlayerHost>
        <Song key="feed-again" testId="feed-again" />
      </PlayerHost>,
    );
    expect(frames()).toEqual([]);
    expect(within(screen.getByTestId('feed-again')).getByTestId('player-facade')).toBeInTheDocument();
  });

  it('lays the playing frame over the open post’s card of the same link while the feed is hidden, and back', () => {
    const page = (postOpen: boolean) => (
      <PlayerHost>
        <div data-testid="feed" data-hidden={postOpen || undefined}>
          <Song testId="feed-card" />
        </div>
        {postOpen && <Song testId="post-card" />}
      </PlayerHost>
    );
    const { rerender } = render(page(false));
    const [frame] = load();
    press(frame);

    rerender(page(true));
    expect(frames()).toEqual([frame]);
    expect(dock()).toBeNull();
    const box = frame.closest('[data-testid="hosted-player"]')!;
    expect(slotOf('post-card')).toHaveAttribute('aria-owns', box.id);

    rerender(page(false));
    expect(frames()).toEqual([frame]);
    expect(slotOf('feed-card')).toHaveAttribute('aria-owns', box.id);
    expect(frame.closest('[data-keep-playing]')).not.toBeNull();
  });

  it('gives the playing frame to a card of the same link written in another spelling', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    press(frame);

    // Another post's link to the same song, spelled as shared: the card's own link is the player's.
    rerender(
      <PlayerHost>
        <Song key="post" href={`${SONG.uri}?si=0123456789abcdef`} testId="post" />
      </PlayerHost>,
    );
    expect(frames()).toEqual([frame]);
    expect(slotOf('post')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);
  });

  it('never gives the playing frame to a card of another link, which loads its own', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    press(frame);

    rerender(
      <PlayerHost>
        <Song key="other" card={OTHER_SONG} testId="other" />
      </PlayerHost>,
    );
    expect(dock()).toContainElement(frame);
    // The other link's card draws its own player: nothing of it loaded, the playing frame stays in the dock.
    expect(frames()).toEqual([frame]);
    const other = load('other').find((element) => element !== frame)!;
    expect(other).toHaveAttribute(
      'src',
      expect.stringContaining('https://open.spotify.com/embed/track/69kOkLUCkxIZYexIgSG8rq'),
    );
  });

  it('closes from the dock: the frame of a card that is gone is unloaded', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    press(load()[0]);
    rerender(<PlayerHost>{null}</PlayerHost>);

    fireEvent.click(within(dock()!).getByRole('button', { name: 'Close the Spotify player' }));
    expect(frames()).toEqual([]);
    expect(dock()).toBeNull();
    expect(document.querySelector('[data-keep-playing]')).toBeNull();
  });

  describe('when the session’s account changes', () => {
    afterEach(() => useAuthStore.setState({ currentUserPubky: null }));

    it.each([
      ['signs out', null],
      ['gives way to another account', 'another-viewer'],
    ])('closes the docked player once the account %s: the dock is gone, its frame unloaded', (_, next) => {
      useAuthStore.setState({ currentUserPubky: 'viewer' });
      const { rerender } = render(
        <PlayerHost>
          <Song key="feed" testId="feed" />
        </PlayerHost>,
      );
      press(load()[0]);
      // The sign-out page: no card of it, the player in the dock.
      rerender(
        <PlayerHost>
          <p key="logout">Signed out</p>
        </PlayerHost>,
      );
      expect(dock()).not.toBeNull();

      act(() => useAuthStore.setState({ currentUserPubky: next }));
      expect(dock()).toBeNull();
      expect(frames()).toEqual([]);
      expect(document.querySelector('[data-keep-playing]')).toBeNull();
    });

    it('gives a card still on the page its drawing back, its frame unloaded', () => {
      useAuthStore.setState({ currentUserPubky: 'viewer' });
      render(
        <PlayerHost>
          <Song testId="feed" />
        </PlayerHost>,
      );
      press(load()[0]);

      act(() => useAuthStore.setState({ currentUserPubky: null }));
      expect(frames()).toEqual([]);
      expect(within(screen.getByTestId('feed')).getByTestId('player-facade')).toBeInTheDocument();
    });

    it('keeps what a signed-out viewer plays when they sign in', () => {
      const { rerender } = render(
        <PlayerHost>
          <Song key="feed" testId="feed" />
        </PlayerHost>,
      );
      const [frame] = load();
      press(frame);
      rerender(
        <PlayerHost>
          <p key="sign-in">Sign in</p>
        </PlayerHost>,
      );

      act(() => useAuthStore.setState({ currentUserPubky: 'viewer' }));
      expect(dock()).toContainElement(frame);
    });
  });

  it('still plays one media at a time: another player starting stops and unloads the docked one', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [first] = load();
    press(first);
    rerender(
      <PlayerHost>
        <Song key="other" card={OTHER_SONG} testId="other" />
      </PlayerHost>,
    );
    const second = load('other').find((element) => element !== first)!;

    press(second);
    expect(first).not.toBeInTheDocument();
    expect(dock()).toBeNull();
    expect(Array.from(document.querySelectorAll('[data-keep-playing]'))).toEqual([
      second.closest('[data-keep-playing]'),
    ]);
  });

  it('docks the playing frame when its card scrolls away, with Back scrolling to the card', () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    const page = (away: boolean) => (
      <PlayerHost>
        <div data-offscreen={away || undefined}>
          <Song testId="feed" />
        </div>
      </PlayerHost>
    );
    const { rerender } = render(page(false));
    const [frame] = load();
    press(frame);

    rerender(page(true));
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(20);
    });
    expect(dock()).toContainElement(frame);
    expect(slotOf('feed')).toHaveAttribute('data-docked', 'true');
    fireEvent.click(within(dock()!).getByRole('button', { name: `Back to ${SONG.name}` }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('leads Back to the page the card was first shown on once no card of it is on the page', () => {
    // The router sets the new address in an insertion effect, after the new page has rendered.
    function Navigated({ to }: { to: string }) {
      useInsertionEffect(() => window.history.replaceState(null, '', to), [to]);
      return null;
    }
    window.history.replaceState(null, '', '/home');
    const { rerender } = render(
      <PlayerHost>
        <Navigated to="/resource?uri=x" />
        <Song key="resource" testId="resource" />
      </PlayerHost>,
    );
    press(load()[0]);
    window.history.replaceState(null, '', '/settings');
    rerender(<PlayerHost>{null}</PlayerHost>);

    fireEvent.click(within(dock()!).getByRole('button', { name: `Back to ${SONG.name}` }));
    expect(push).toHaveBeenCalledWith('/resource?uri=x');
  });

  it('leads Back to the card’s post when it is in one, and to the top when that post is the page', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/home');
    const { rerender } = render(
      <PlayerHost>
        <PlayerFrom key="post" postId="pk:1">
          <Song testId="feed" />
        </PlayerFrom>
      </PlayerHost>,
    );
    press(load()[0]);
    rerender(<PlayerHost>{null}</PlayerHost>);

    fireEvent.click(within(dock()!).getByRole('button', { name: `Back to ${SONG.name}` }));
    expect(push).toHaveBeenCalledWith('/post/pk/1');

    window.history.replaceState(null, '', '/post/pk/1');
    fireEvent.click(within(dock()!).getByRole('button', { name: `Back to ${SONG.name}` }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('unloads the page’s player when its card shows another resource in place', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [first] = load();
    press(first);

    rerender(
      <PlayerHost>
        <Song key="feed" card={OTHER_SONG} testId="feed" />
      </PlayerHost>,
    );
    expect(first).not.toBeInTheDocument();
    expect(dock()).toBeNull();
    // The other resource's player is drawn again, nothing loaded until a press.
    expect(frames()).toEqual([]);
    expect(within(screen.getByTestId('feed')).getByTestId('player-facade')).toBeInTheDocument();
  });

  it('unloads the playing frame, over its card or in the dock, once the card’s resource is blurred', () => {
    const page = (status: TResourceModerationStatus, away = false) => (
      <PlayerHost>
        <div data-offscreen={away || undefined}>
          <Moderated status={status} />
        </div>
      </PlayerHost>
    );
    const { rerender } = render(page('clear'));
    press(load()[0]);

    // The moderator's tag reaches the card (another card's read found it) while its player plays.
    rerender(page('blurred'));
    expect(frames()).toEqual([]);
    expect(dock()).toBeNull();
    expect(document.querySelector('[data-keep-playing]')).toBeNull();
    expect(within(screen.getByTestId('feed')).getByRole('button', { name: 'Show moderated content' })).toBeVisible();

    // Revealed and played again, then scrolled away: the docked frame goes the same way.
    rerender(page('clear'));
    const [frame] = load();
    press(frame);
    rerender(page('clear', true));
    scroll();
    expect(dock()).toContainElement(frame);

    rerender(page('blurred', true));
    expect(frames()).toEqual([]);
    expect(dock()).toBeNull();
  });

  describe('a card that would take another card’s playing frame of its resource', () => {
    const page = (card: ReactNode) => <PlayerHost>{card}</PlayerHost>;
    /** The song plays from a card that reads no moderator's tag (a link in a post's text, read alone). */
    const play = () => {
      const view = render(page(<Song key="link" testId="link" />));
      const [frame] = load();
      press(frame);
      return { ...view, frame };
    };

    it('unloads it once the card is blurred and not revealed: nothing plays in its slot nor in the dock', () => {
      const { rerender, frame } = play();

      // The resource's page: the card that played is gone, the page's wider read not answered yet.
      rerender(page(<Moderated key="page" testId="page" status="pending" />));
      expect(frames()).toEqual([frame]);
      expect(slotOf('page')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);

      // It finds the moderator's tag, never revealed here.
      rerender(page(<Moderated key="page" testId="page" status="blurred" />));
      expect(frames()).toEqual([]);
      expect(dock()).toBeNull();
      expect(getPagePlayer()).toBeNull();
      expect(document.querySelector('[data-keep-playing]')).toBeNull();
      expect(within(screen.getByTestId('page')).queryByTestId('player-dock-slot')).not.toBeInTheDocument();
      expect(within(screen.getByTestId('page')).getByRole('button', { name: 'Show moderated content' })).toBeVisible();
    });

    it('unloads it from the dock when a blurred card of the resource comes to the page, also scrolled away', () => {
      const { rerender, frame } = play();
      rerender(page(<p key="profile">Profile</p>));
      expect(dock()).toContainElement(frame);

      rerender(
        page(
          <div key="page" data-offscreen>
            <Moderated testId="page" status="blurred" />
          </div>,
        ),
      );
      expect(frames()).toEqual([]);
      expect(dock()).toBeNull();
      expect(getPagePlayer()).toBeNull();
    });

    it('keeps it, laid over the card, while the card’s tags and record are read and once they are clear', () => {
      const { rerender, frame } = play();

      rerender(page(<Moderated key="post" testId="post" status="pending" />));
      rerender(page(<Moderated key="post" testId="post" status="clear" />));

      expect(frames()).toEqual([frame]);
      expect(dock()).toBeNull();
      expect(frame.closest('[data-keep-playing]')).not.toBeNull();
      expect(slotOf('post')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);
    });
  });

  it('keeps the frame, once, in StrictMode’s double effects', () => {
    const { rerender } = render(
      <StrictMode>
        <PlayerHost>
          <Song key="feed" testId="feed" />
        </PlayerHost>
      </StrictMode>,
    );
    const [frame] = load();
    expect(frames()).toHaveLength(1);
    press(frame);

    rerender(
      <StrictMode>
        <PlayerHost>{null}</PlayerHost>
      </StrictMode>,
    );
    expect(dock()).toContainElement(frame);
  });

  it('keeps a preview’s player (the composer) in place', () => {
    render(
      <PlayerHost>
        <Song testId="composer" preview />
      </PlayerHost>,
    );

    expect(screen.getByTestId('composer')).toContainElement(load()[0]);
  });

  it('never docks a player paused in its card: it stays over its card off screen, and docks once played on', () => {
    const page = (away: boolean) => (
      <PlayerHost>
        <div data-offscreen={away || undefined}>
          <Song key="feed" testId="feed" />
        </div>
      </PlayerHost>
    );
    const { rerender } = render(page(false));
    const [frame] = load();
    const box = frame.closest('[data-testid="hosted-player"]')!;
    press(frame);
    tell(frame, { isPaused: true });

    rerender(page(true));
    scroll();
    expect(dock()).toBeNull();
    expect(slotOf('feed')).not.toHaveAttribute('data-docked');
    expect(slotOf('feed')).toHaveAttribute('aria-owns', box.id);
    expect(frames()).toEqual([frame]);

    tell(frame, { isPaused: false });
    scroll();
    expect(dock()).toContainElement(frame);
  });

  it('keeps a player paused in its card hidden with it behind an open post, and closes it once its card is gone', () => {
    const page = (postOpen: boolean, shown = true) => (
      <PlayerHost>
        <div data-hidden={postOpen || undefined}>{shown && <Song key="feed" testId="feed" />}</div>
      </PlayerHost>
    );
    const { rerender } = render(page(false));
    const [frame] = load();
    const box = frame.closest('[data-testid="hosted-player"]')!;
    press(frame);
    tell(frame, { isPaused: true });

    rerender(page(true));
    scroll();
    expect(dock()).toBeNull();
    expect(frames()).toEqual([frame]);
    expect(box).toHaveClass('hidden');

    rerender(page(false));
    scroll();
    expect(box).not.toHaveClass('hidden');

    // Another page: nothing would show it, so it is closed and unloaded.
    rerender(page(false, false));
    expect(dock()).toBeNull();
    expect(frames()).toEqual([]);
    expect(document.querySelector('[data-keep-playing]')).toBeNull();
  });

  it('keeps a player paused in the dock in the dock, where Close still unloads it', () => {
    const { rerender } = render(
      <PlayerHost>
        <Song key="feed" testId="feed" />
      </PlayerHost>,
    );
    const [frame] = load();
    press(frame);
    rerender(<PlayerHost>{null}</PlayerHost>);
    expect(dock()).toContainElement(frame);

    tell(frame, { isPaused: true });
    scroll();
    expect(dock()).toContainElement(frame);
    fireEvent.click(within(dock()!).getByRole('button', { name: 'Close the Spotify player' }));
    expect(frames()).toEqual([]);
    expect(dock()).toBeNull();
  });

  describe('a show’s episode', () => {
    const EPISODE = {
      uri: 'https://darknetdiaries.com/episode/181/',
      name: '181: Ricky',
      guid: 'guid-181',
      published: '2026-10-20',
      stream: { url: 'https://cdn.example.com/ep181.mp3', type: 'audio/mpeg', duration_s: 4815, preview: false },
    };
    const Episodes = ({ testId }: { testId: string }) => (
      <section data-testid={testId}>
        <ResourceEpisodes
          episodes={getPlayableEpisodes({ episodes: [EPISODE] })}
          show={{ uri: 'https://darknetdiaries.com/', name: 'Darknet Diaries' }}
        />
      </section>
    );
    const audios = () => Array.from(document.querySelectorAll('audio'));
    const episodeDock = () => screen.queryByRole('complementary', { name: `Player dock: ${EPISODE.name}` });

    it('loads nothing before Play, then plays in the host and on across pages in the same element, Close unloading it', () => {
      const { rerender } = render(
        <PlayerHost>
          <Episodes key="show" testId="show" />
        </PlayerHost>,
      );
      expect(audios()).toEqual([]);
      expect(screen.getByText('Oct 20, 2026 · 1:20:15')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      expect(audio).toHaveAttribute('src', EPISODE.stream.url);
      expect(screen.getByTestId('player-host')).toContainElement(audio);
      expect(audio.closest('[data-keep-playing]')).not.toBeNull();

      // Another page: it plays on in the dock, the same element.
      rerender(<PlayerHost>{null}</PlayerHost>);
      expect(episodeDock()).toContainElement(audio);

      // A card of the same show again: its row shows the playing one, loads no second.
      rerender(
        <PlayerHost>
          <Episodes key="show-again" testId="show-again" />
        </PlayerHost>,
      );
      expect(episodeDock()).toBeNull();
      expect(audios()).toEqual([audio]);
      expect(within(screen.getByTestId('show-again')).queryByRole('button', { name: /^Play / })).toBeNull();

      rerender(<PlayerHost>{null}</PlayerHost>);
      fireEvent.click(within(episodeDock()!).getByRole('button', { name: /^Close the / }));
      expect(audios()).toEqual([]);
      expect(episodeDock()).toBeNull();
    });

    it('says an episode that docked before its file had answered is loaded once its metadata arrives', () => {
      const { rerender } = render(
        <PlayerHost>
          <Episodes key="show" testId="show" />
        </PlayerHost>,
      );
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      const region = audio.closest('[data-player-region]')!;

      rerender(<PlayerHost>{null}</PlayerHost>);
      expect(episodeDock()).toContainElement(audio);
      expect(region).toHaveAttribute('data-load', 'loading');

      act(() => audio.dispatchEvent(new Event('loadedmetadata')));
      expect(region).toHaveAttribute('data-load', 'ready');
      expect(region).toHaveAttribute('aria-busy', 'false');
    });

    it.each([
      ['in its card', false],
      ['docked before its file had answered, its card gone', true],
    ])('offers the page of an episode whose file fails, %s: its loading ends', (_case, docks) => {
      const { rerender } = render(
        <PlayerHost>
          <Episodes key="show" testId="show" />
        </PlayerHost>,
      );
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      const region = audio.closest('[data-player-region]')!;
      if (docks) {
        rerender(<PlayerHost>{null}</PlayerHost>);
        expect(episodeDock()).toContainElement(audio);
      }
      expect(region).toHaveAttribute('data-load', 'loading');

      // No card is left to tell the docked one that its file has not answered: the file's own error does.
      act(() => audio.dispatchEvent(new Event('error')));
      expect(audios()).toEqual([audio]);
      expect(region).toHaveAttribute('data-load', 'slow');
      expect(region).toHaveAttribute('aria-busy', 'false');
      const player = within(region.closest<HTMLElement>('[data-testid="resource-player"]')!);
      expect(player.getByTestId('resource-player-status')).toHaveTextContent('has not answered');
      expect(player.getByTestId('resource-player-status')).not.toHaveTextContent('Loading');
      expect(player.getByTestId('resource-audio-controls')).toBeInTheDocument();
    });

    it('shows the playing one in one card of the same show on the next page; the other keeps its Play', () => {
      const { rerender } = render(
        <PlayerHost>
          <Episodes key="show" testId="show" />
        </PlayerHost>,
      );
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();

      rerender(
        <PlayerHost>
          <Episodes key="first" testId="first" />
          <Episodes key="second" testId="second" />
        </PlayerHost>,
      );
      expect(audios()).toEqual([audio]);
      expect(episodeDock()).toBeNull();
      const playing = ['first', 'second'].filter(
        (id) => within(screen.getByTestId(id)).queryByRole('button', { name: `Play ${EPISODE.name}` }) === null,
      );
      expect(playing).toHaveLength(1);
      // The host lays the playing one over that row.
      expect(slotOf(playing[0])).toHaveAttribute('aria-owns', audio.closest('[data-testid="hosted-player"]')!.id);
    });

    it('keeps one played in a post being written in its row: never the host’s, gone with its dialog', () => {
      const { rerender } = render(
        <PlayerHost>
          <PostPreviewNavigableProvider navigable={false}>
            <Episodes key="draft" testId="draft" />
          </PostPreviewNavigableProvider>
        </PlayerHost>,
      );

      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      expect(screen.getByTestId('draft')).toContainElement(audio);
      expect(audio.closest('[data-keep-playing]')).toBeNull();
      fireEvent.play(audio);

      // The dialog closes: nothing plays on, nothing docks.
      rerender(<PlayerHost>{null}</PlayerHost>);
      expect(audios()).toEqual([]);
      expect(episodeDock()).toBeNull();
    });

    it('shows a draft’s row as its own while the same episode plays from the page behind it', () => {
      render(
        <PlayerHost>
          <div data-hidden>
            <Episodes key="feed" testId="feed" />
          </div>
          <PostPreviewNavigableProvider navigable={false}>
            <Episodes key="draft" testId="draft" />
          </PostPreviewNavigableProvider>
        </PlayerHost>,
      );
      fireEvent.click(within(screen.getByTestId('feed')).getByRole('button', { name: `Play ${EPISODE.name}` }));
      scroll();

      // The page's player is in the dock; the draft keeps its Play and no slot of the host's.
      expect(episodeDock()).not.toBeNull();
      expect(within(screen.getByTestId('draft')).getByRole('button', { name: `Play ${EPISODE.name}` })).toBeVisible();
      expect(within(screen.getByTestId('draft')).queryByTestId('player-dock-slot')).toBeNull();
    });

    it('unloads the playing one once a blurred card of the show would take it, back to the row that reveals', () => {
      const { rerender } = render(
        <PlayerHost>
          <Episodes key="show" testId="show" />
        </PlayerHost>,
      );
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      expect(audios()).toHaveLength(1);
      const moderated = (status: TResourceModerationStatus) => (
        <PlayerHost>
          <ResourceModerationProvider key="show-again" value={{ status, reveal: () => {} }}>
            <Episodes testId="show-again" />
          </ResourceModerationProvider>
        </PlayerHost>
      );

      // Another card of the show: its tags not read yet, the playing one shows in its row.
      rerender(moderated('pending'));
      expect(audios()).toHaveLength(1);
      expect(episodeDock()).toBeNull();

      rerender(moderated('blurred'));
      expect(audios()).toEqual([]);
      expect(episodeDock()).toBeNull();
      expect(getPagePlayer()).toBeNull();
      expect(
        within(screen.getByTestId('show-again')).getByRole('button', { name: 'Show moderated content' }),
      ).toBeInTheDocument();
    });

    /** The episode's own card: its audio row is the episode's, under the episode's moderation. */
    const EpisodeCard = ({ status = 'clear' }: { status?: TResourceModerationStatus }) => (
      <ResourceModerationProvider value={{ status, reveal: () => {} }}>
        <section data-testid="episode-card">
          <ResourceAudioPlayer src={EPISODE.stream.url} resource={EPISODE.uri} title={EPISODE.name} />
        </section>
      </ResourceModerationProvider>
    );

    describe('played from the episode’s own card, which its own moderation holds', () => {
      const show = (status: TResourceModerationStatus) => (
        <ResourceModerationProvider key="show" value={{ status, reveal: () => {} }}>
          <Episodes testId="show" />
        </ResourceModerationProvider>
      );

      it('plays on when a blurred show’s card listing it mounts: that row only reveals, and takes no frame', () => {
        const { rerender } = render(
          <PlayerHost>
            <EpisodeCard key="episode" />
          </PlayerHost>,
        );
        fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
        const [audio] = audios();
        fireEvent.play(audio);

        // The post with the episode's card is left for the show's page, whose tags carry the moderator's label.
        rerender(<PlayerHost>{show('blurred')}</PlayerHost>);

        // The unmoderated episode is not the show's to close: it plays on, in the dock, the same element.
        expect(audios()).toEqual([audio]);
        expect(getPagePlayer()).not.toBeNull();
        expect(episodeDock()).toContainElement(audio);
        // The show's row shows nothing of it before a reveal.
        const row = within(screen.getByTestId('show'));
        expect(row.getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
        expect(row.queryByTestId('player-dock-slot')).toBeNull();
        expect(screen.getByTestId('show').querySelector('audio')).toBeNull();
      });

      it.each(['clear', 'pending', 'blurred'] as const)(
        'is unloaded once a %s show’s row, its own card gone, finds the episode’s own label',
        (showStatus) => {
          const { rerender } = render(
            <PlayerHost>
              <EpisodeCard key="episode" />
            </PlayerHost>,
          );
          fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
          const [audio] = audios();
          fireEvent.play(audio);

          // The episode's card is left for the show's page: it plays on while the episode's tags are read.
          episodeOwn.status = 'pending';
          rerender(<PlayerHost>{show(showStatus)}</PlayerHost>);
          expect(audios()).toEqual([audio]);

          // The moderator's label is the episode's own: the row closes it, as the episode's own card would.
          episodeOwn.status = 'blurred';
          rerender(<PlayerHost>{show(showStatus)}</PlayerHost>);
          expect(audios()).toEqual([]);
          expect(episodeDock()).toBeNull();
          expect(getPagePlayer()).toBeNull();
          expect(
            within(screen.getByTestId('show')).getByRole('button', { name: 'Show moderated content' }),
          ).toBeInTheDocument();
        },
      );

      it('takes the playing frame in the row of an unmoderated show’s card', () => {
        const { rerender } = render(
          <PlayerHost>
            <EpisodeCard key="episode" />
          </PlayerHost>,
        );
        fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
        const [audio] = audios();
        fireEvent.play(audio);

        rerender(<PlayerHost>{show('clear')}</PlayerHost>);

        expect(audios()).toEqual([audio]);
        expect(episodeDock()).toBeNull();
        expect(within(screen.getByTestId('show')).getByTestId('player-dock-slot')).toHaveAttribute(
          'aria-owns',
          audio.closest('[data-testid="hosted-player"]')!.id,
        );
      });

      it('is unloaded once its own card is blurred, as any card’s player', () => {
        const { rerender } = render(
          <PlayerHost>
            <EpisodeCard key="episode" />
          </PlayerHost>,
        );
        fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
        expect(audios()).toHaveLength(1);

        rerender(
          <PlayerHost>
            <EpisodeCard key="episode" status="blurred" />
          </PlayerHost>,
        );

        expect(audios()).toEqual([]);
        expect(getPagePlayer()).toBeNull();
      });
    });

    it('unloads a blurred show’s own playing episode, started from that card before the label was known', () => {
      const card = (status: TResourceModerationStatus) => (
        <PlayerHost>
          <ResourceModerationProvider key="show" value={{ status, reveal: () => {} }}>
            <Episodes testId="show" />
          </ResourceModerationProvider>
        </PlayerHost>
      );
      const { rerender } = render(card('clear'));
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      fireEvent.play(audio);

      rerender(card('blurred'));

      expect(audios()).toEqual([]);
      expect(episodeDock()).toBeNull();
      expect(getPagePlayer()).toBeNull();
      expect(
        within(screen.getByTestId('show')).getByRole('button', { name: 'Show moderated content' }),
      ).toBeInTheDocument();
    });

    it('unloads an episode an unmoderated show’s row started once the episode’s own blurred card mounts', () => {
      const { rerender } = render(
        <PlayerHost>
          <ResourceModerationProvider key="show" value={{ status: 'clear', reveal: () => {} }}>
            <Episodes testId="show" />
          </ResourceModerationProvider>
        </PlayerHost>,
      );
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      fireEvent.play(audio);

      // The show's page is left for the episode's own, whose tags carry the moderator's label: the show's
      // moderation let it play, but the blurred card's is the playing episode's own.
      rerender(
        <PlayerHost>
          <EpisodeCard key="episode" status="blurred" />
        </PlayerHost>,
      );

      expect(audios()).toEqual([]);
      expect(episodeDock()).toBeNull();
      expect(getPagePlayer()).toBeNull();
      expect(
        within(screen.getByTestId('episode-card')).getByRole('button', { name: 'Show moderated content' }),
      ).toBeInTheDocument();
    });

    it('leaves that episode playing beside its own blurred card while the row that started it is still on the page', () => {
      const page = (withEpisodeCard: boolean) => (
        <PlayerHost>
          <ResourceModerationProvider key="show" value={{ status: 'clear', reveal: () => {} }}>
            <Episodes testId="show" />
          </ResourceModerationProvider>
          {withEpisodeCard ? <EpisodeCard key="episode" status="blurred" /> : null}
        </PlayerHost>
      );
      const { rerender } = render(page(false));
      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      fireEvent.play(audio);

      // The episode's own card, blurred, comes to the same page (another post in the feed).
      rerender(page(true));

      // The frame is still its row's: the blurred card is given none, so it holds and closes nothing.
      expect(audios()).toEqual([audio]);
      expect(getPagePlayer()).not.toBeNull();
      const episodeCard = screen.getByTestId('episode-card');
      expect(within(episodeCard).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();
      expect(within(episodeCard).queryByTestId('player-dock-slot')).toBeNull();

      // That row gone (the page left), the blurred card would be given the frame: it closes it.
      rerender(
        <PlayerHost>
          <EpisodeCard key="episode" status="blurred" />
        </PlayerHost>,
      );
      expect(audios()).toEqual([]);
      expect(getPagePlayer()).toBeNull();
    });

    it('stays in its card once paused there, and stops a service’s player when it starts', () => {
      const page = (away: boolean) => (
        <PlayerHost>
          <Song key="song" testId="song" />
          <div data-offscreen={away || undefined}>
            <Episodes key="show" testId="show" />
          </div>
        </PlayerHost>
      );
      const { rerender } = render(page(false));
      const [song] = load('song');
      press(song);

      fireEvent.click(screen.getByRole('button', { name: `Play ${EPISODE.name}` }));
      const [audio] = audios();
      fireEvent.play(audio);
      expect(song.closest('[data-keep-playing]')).toBeNull();

      fireEvent.pause(audio);
      rerender(page(true));
      scroll();
      expect(episodeDock()).toBeNull();
      expect(audios()).toEqual([audio]);
    });
  });

  describe('when the viewer changes Players while a player plays', () => {
    const setMedia = (media: Partial<MediaPreferences>) =>
      act(() => useSettingsStore.setState({ media: { ...defaultMediaPreferences, ...media } }));
    /** The song plays, then another page (Settings): no card of it, the player in the dock. */
    const dockSong = () => {
      const { rerender } = render(
        <PlayerHost>
          <Song key="feed" testId="feed" />
        </PlayerHost>,
      );
      const [frame] = load();
      press(frame);
      rerender(
        <PlayerHost>
          <p key="settings">Links and Media</p>
        </PlayerHost>,
      );
      expect(dock()).toContainElement(frame);
      return frame;
    };

    it.each<[string, Partial<MediaPreferences>]>([
      ['its kind’s own Players', { players: { music: { order: [], hidden: ['spotify'] } } }],
      ['the Players every kind falls back to', { hiddenPlayers: ['spotify'] }],
    ])(
      'closes the docked player once its service is removed from %s: the dock is gone, its frame unloaded',
      (_, media) => {
        dockSong();

        setMedia(media);
        expect(dock()).toBeNull();
        expect(frames()).toEqual([]);
        expect(document.querySelector('[data-keep-playing]')).toBeNull();
      },
    );

    it.each<[string, Partial<MediaPreferences>]>([
      ['its service is removed from another kind', { players: { video: { order: [], hidden: ['spotify'] } } }],
      [
        'its service is removed from the fallback list its kind no longer uses',
        { hiddenPlayers: ['spotify'], players: { music: { order: [], hidden: [] } } },
      ],
      ['another service is removed from its kind', { players: { music: { order: [], hidden: ['deezer'] } } }],
      [
        'its kind’s services are ranked anew',
        { players: { music: { order: ['card', 'tidal', 'spotify'], hidden: [] } } },
      ],
    ])('keeps the docked player playing when %s', (_, media) => {
      const frame = dockSong();

      setMedia(media);
      expect(dock()).toContainElement(frame);
      expect(frames()).toEqual([frame]);
    });

    it('unloads it in its card too: the card’s next service is drawn in its place, nothing loaded before a press', () => {
      // A song on Spotify (its own link) and on TIDAL, which the viewer ranks first.
      const card = { ...SONG, also_on: [{ id: 't', uri: 'https://tidal.com/track/490851477', site: 'TIDAL' }] };
      setMedia({ playerOrder: ['tidal', 'spotify'] });
      render(
        <PlayerHost>
          <Song card={card} testId="feed" />
        </PlayerHost>,
      );
      const facade = () => within(screen.getByTestId('feed')).getByTestId('player-facade');
      const [frame] = load();
      expect(frame).toHaveAttribute('src', expect.stringContaining('embed.tidal.com'));
      press(frame);

      setMedia({ playerOrder: ['tidal', 'spotify'], hiddenPlayers: ['tidal'] });
      expect(document.querySelector('iframe')).toBeNull();
      expect(dock()).toBeNull();
      expect(facade()).toHaveAttribute('data-provider', 'spotify');

      // Put back, it does not load again by itself.
      setMedia({ playerOrder: ['tidal', 'spotify'] });
      expect(document.querySelector('iframe')).toBeNull();
      expect(facade()).toHaveAttribute('data-provider', 'tidal');
    });

    it('keeps it playing over its card when its kind’s services are ranked anew: no other service loads by itself', () => {
      // A song on Spotify (its own link) and on TIDAL.
      const card = { ...SONG, also_on: [{ id: 't', uri: 'https://tidal.com/track/490851477', site: 'TIDAL' }] };
      render(
        <PlayerHost>
          <Song card={card} testId="feed" />
          <Song card={OTHER_SONG} testId="other" />
        </PlayerHost>,
      );
      const [frame] = load('feed');
      expect(frame).toHaveAttribute('src', expect.stringContaining('open.spotify.com'));
      press(frame);
      const box = frame.closest<HTMLElement>('[data-testid="hosted-player"]')!;

      // TIDAL first, then Card (no player) first: what plays stays over its card, the one frame on the page.
      for (const playerOrder of [
        ['tidal', 'spotify'],
        ['card', 'tidal', 'spotify'],
        ['tidal', 'spotify'],
      ]) {
        setMedia({ playerOrder });
        expect(frames()).toEqual([frame]);
        expect(dock()).toBeNull();
        expect(slotOf('feed')).toHaveAttribute('aria-owns', box.id);
        expect(box).toHaveAttribute('data-keep-playing');
      }

      // Another song's player is pressed: this one is let go, and the service now first is drawn, not loaded.
      const other = load('other').find((element) => element !== frame)!;
      press(other);
      expect(frames()).toEqual([other]);
      expect(within(screen.getByTestId('feed')).getByTestId('player-facade')).toHaveAttribute('data-provider', 'tidal');
    });

    it('shows the card of a link whose own service is removed while it plays, its frame unloaded', () => {
      const card = { ...SONG, also_on: [{ id: 't', uri: 'https://tidal.com/track/490851477', site: 'TIDAL' }] };
      render(
        <PlayerHost>
          <Song card={card} testId="feed" />
        </PlayerHost>,
      );
      press(load()[0]);

      setMedia({ players: { music: { order: [], hidden: ['spotify'] } } });
      expect(document.querySelector('iframe')).toBeNull();
      expect(dock()).toBeNull();
      // Its card shows (a link on no service kept counts as generic), TIDAL in its switch: no player drawn.
      expect(screen.getByTestId('feed')).toBeEmptyDOMElement();
    });

    it('leaves a card with no other service without a player', () => {
      render(
        <PlayerHost>
          <Song testId="feed" />
        </PlayerHost>,
      );
      press(load()[0]);

      setMedia({ hiddenPlayers: ['spotify'] });
      expect(frames()).toEqual([]);
      expect(dock()).toBeNull();
      expect(screen.getByTestId('feed')).toBeEmptyDOMElement();
    });
  });
});

describe('PlayerHost, a card whose moderation is read from its tags and its record', () => {
  const MODERATOR = 'moderator-pubky';
  /** The tags as the shared read already has them when the card mounts: the moderator's label on the song. */
  const TAGS = {
    tags: [{ label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false }],
    isLoading: false,
    isError: false,
    isAtReadLimit: false,
  };

  /** A card as a surface draws it: its player held by, and its media under, the resource's moderation. */
  function Read({ testId }: { testId: string }) {
    const moderation = useResourceModeration(SONG.uri, TAGS);
    const { embed } = useCardPlayer(SONG, SONG.uri, undefined, { held: moderation.status !== 'clear' });
    return (
      <ResourceModerationProvider value={moderation}>
        <section data-testid={testId}>{embed}</section>
      </ResourceModerationProvider>
    );
  }
  const record = (isBlurred: boolean) =>
    ModerationModel.upsert({
      id: toResourceRecordId(SONG.uri, SONG.uri),
      type: ModerationType.RESOURCE,
      link: SONG.uri,
      is_blurred: isBlurred,
      created_at: 1,
    });
  /** Lets the record's read, and what follows it, settle. */
  const settle = async () => {
    for (let round = 0; round < 10; round += 1) await act(async () => {});
  };

  beforeEach(async () => {
    layOut();
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    await db.initialize();
    await ModerationModel.table.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps a revealed resource’s playing frame over the next card of it, mounted before its record is read', async () => {
    await record(false);
    const { rerender } = render(
      <PlayerHost>
        <Read key="feed" testId="feed" />
      </PlayerHost>,
    );
    fireEvent.click(await screen.findByTestId('player-facade'));
    const [frame] = frames();

    // Its post opened: the new card's tags are known at once, its record a moment later.
    rerender(
      <PlayerHost>
        <Read key="post" testId="post" />
      </PlayerHost>,
    );
    await settle();

    expect(frames()).toEqual([frame]);
    expect(getPagePlayer()).not.toBeNull();
    expect(slotOf('post')).toHaveAttribute('aria-owns', frame.closest('[data-testid="hosted-player"]')!.id);
  });

  it('unloads the playing frame once the next card of the resource reads a record that says blurred', async () => {
    await record(true);
    const { rerender } = render(
      <PlayerHost>
        <Song key="link" testId="link" />
      </PlayerHost>,
    );
    fireEvent.click(screen.getByTestId('player-facade'));
    expect(frames()).toHaveLength(1);

    rerender(
      <PlayerHost>
        <Read key="page" testId="page" />
      </PlayerHost>,
    );

    await waitFor(() => expect(frames()).toEqual([]));
    expect(getPagePlayer()).toBeNull();
    expect(
      await within(screen.getByTestId('page')).findByRole('button', { name: 'Show moderated content' }),
    ).toBeVisible();
  });
});
