import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEmbedTarget, getPlayerTarget } from './resourcePlayer.utils';
import { ResourcePlayerFrame } from './ResourcePlayerFrame';
import { useResourcePlayer } from './useResourcePlayer';

const SPOTIFY = getPlayerTarget('https://open.spotify.com/track/1YQWosTIljIvxAgHWTp7KP')!;
const YOUTUBE = getPlayerTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ')!;
const TIDAL = getPlayerTarget('https://tidal.com/browse/track/77646168')!;
const MIXCLOUD = getPlayerTarget('https://www.mixcloud.com/spartacus/party-time/')!;
const DEEZER = getPlayerTarget('https://www.deezer.com/track/3135556')!;

/** The frame's window, with its `postMessage` watched. */
function watchFrame() {
  const frame = screen.getByTestId('resource-player-frame') as HTMLIFrameElement;
  const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
  return { frame, post };
}

function postFromFrame(frame: HTMLIFrameElement, data: unknown, origin = 'https://open.spotify.com') {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin, source: frame.contentWindow }));
  });
}

function Player({ target }: { target: typeof SPOTIFY }) {
  const player = useResourcePlayer('frame-test', [target]);
  if (!player.current) {
    return (
      <button type="button" onClick={() => player.play(target)}>
        play
      </button>
    );
  }
  return (
    <ResourcePlayerFrame target={player.current} title="Get Lucky" load={player.load} onLoaded={player.onLoaded} />
  );
}

describe('ResourcePlayerFrame', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays a plain audio file in the app’s own audio player, with no browser controls', () => {
    const file = getPlayerTarget('https://example.com/episode.mp3')!;
    render(<ResourcePlayerFrame target={file} title="Episode 1" load="loading" onLoaded={() => {}} />);

    const audio = screen.getByTestId('resource-player-audio') as HTMLAudioElement;
    expect(audio.tagName).toBe('AUDIO');
    expect(audio).toHaveAttribute('src', 'https://example.com/episode.mp3');
    expect(audio).toHaveAttribute('aria-label', 'example.com player: Episode 1');
    expect(audio).toHaveAttribute('preload', 'metadata');
    expect(audio.controls).toBe(false);
    expect(audio.autoplay).toBe(true);
    expect(audio).toHaveClass('hidden');
    const region = screen.getByRole('region', { name: 'example.com player: Episode 1' });
    expect(region).not.toHaveClass('bg-card');
    // As tall as its controls: no service height
    expect(region).not.toHaveClass('h-(--player-h)');
    // Its controls show at once, no placeholder over them; the status line says it is loading.
    expect(screen.queryByTestId('resource-player-placeholder')).toBeNull();
    expect(screen.getByTestId('resource-audio-controls')).toHaveTextContent('Episode 1');
    expect(screen.getByTestId('resource-audio-from')).toHaveTextContent('example.com');
    expect(screen.getByTestId('resource-player-status')).toHaveTextContent('Loading the example.com player');
  });

  it('shows no loading text, and tells only screen readers it is loading', () => {
    render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="loading" onLoaded={() => {}} />);

    expect(screen.getByTestId('resource-player-placeholder').textContent).toBe('');
    const status = screen.getByTestId('resource-player-status');
    expect(status).toHaveTextContent('Loading the Spotify player');
    expect(status).toHaveClass('sr-only');
  });

  it('loads the service’s own player, sandboxed, with what its embed code allows', () => {
    render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="loading" onLoaded={() => {}} />);

    const frame = screen.getByTestId('resource-player-frame');
    expect(frame).toHaveAttribute('src', SPOTIFY.src);
    expect(frame).toHaveAttribute('aria-label', 'Spotify player: Get Lucky');
    // No hover tooltip over the dock's buttons.
    expect(frame).toHaveAttribute('title', '');
    expect(frame).toHaveAttribute('allow', SPOTIFY.allow);
    expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    const sandbox = frame.getAttribute('sandbox')!.split(' ');
    expect(sandbox).toEqual(expect.arrayContaining(['allow-scripts', 'allow-same-origin', 'allow-popups']));
    expect(sandbox).not.toContain('allow-top-navigation');
    expect(sandbox).not.toContain('allow-forms');
    expect(screen.getByRole('region', { name: 'Spotify player: Get Lucky' })).toHaveAttribute('aria-busy', 'true');
  });

  it('shows its placeholder again when mounted anew over a player its card has loaded, until this frame has loaded', () => {
    // The player host unloads a frame hidden with its card and mounts it again when the card shows:
    // the card still says loaded, but the new frame has to load anew.
    render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} quiet />);
    const frame = screen.getByTestId('resource-player-frame');
    const region = screen.getByRole('region', { name: 'Spotify player: Get Lucky' });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveClass('bg-card');
    expect(frame).toHaveClass('opacity-0');
    expect(screen.getByTestId('resource-player-placeholder')).toHaveAttribute('aria-hidden', 'true');

    act(() => frame.dispatchEvent(new Event('load')));
    expect(region).toHaveAttribute('aria-busy', 'false');
    expect(region).not.toHaveClass('bg-card');
    expect(frame).toHaveClass('opacity-100');
    expect(screen.queryByTestId('resource-player-placeholder')).toBeNull();
  });

  it.each([false, true])(
    'is loaded once its own frame has loaded, also while its card still says loading (a card gone before the load), past its deadline: %s',
    (late) => {
      vi.useFakeTimers();
      // The app's player host keeps the last frame its card rendered: a card gone before the frame's load
      // never says loaded.
      render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="loading" onLoaded={() => {}} />);
      const frame = screen.getByTestId('resource-player-frame');
      const region = screen.getByRole('region', { name: 'Spotify player: Get Lucky' });
      if (late) act(() => vi.advanceTimersByTime(12_000));
      expect(region).toHaveAttribute('data-load', late ? 'slow' : 'loading');

      act(() => frame.dispatchEvent(new Event('load')));
      expect(region).toHaveAttribute('data-load', 'ready');
      expect(frame).toHaveClass('opacity-100');
      expect(screen.queryByTestId('resource-player-placeholder')).toBeNull();
      expect(screen.getByTestId('resource-player-status')).not.toHaveTextContent('has not answered');
    },
  );

  it('is loading again when its address changes in place, until the new address has loaded', () => {
    vi.useFakeTimers();
    const other = { ...SPOTIFY, src: `${SPOTIFY.src}&t=30` };
    const view = (target: typeof SPOTIFY) => (
      <ResourcePlayerFrame target={target} title="Get Lucky" load="loading" onLoaded={() => {}} />
    );
    const { rerender } = render(view(SPOTIFY));
    const frame = screen.getByTestId('resource-player-frame');
    const region = screen.getByRole('region', { name: 'Spotify player: Get Lucky' });
    act(() => frame.dispatchEvent(new Event('load')));
    expect(region).toHaveAttribute('data-load', 'ready');

    // The same frame, sent to another address (a card read again): its deadline starts over.
    act(() => vi.advanceTimersByTime(6000));
    rerender(view(other));
    expect(screen.getByTestId('resource-player-frame')).toBe(frame);
    expect(frame).toHaveAttribute('src', other.src);
    expect(region).toHaveAttribute('data-load', 'loading');
    expect(screen.getByTestId('resource-player-placeholder')).toBeInTheDocument();

    // The new address has not answered: the service's page is offered, as for the first one.
    act(() => vi.advanceTimersByTime(11_999));
    expect(region).toHaveAttribute('data-load', 'loading');
    act(() => vi.advanceTimersByTime(1));
    expect(region).toHaveAttribute('data-load', 'slow');
    expect(screen.getByTestId('resource-player-status')).toHaveTextContent('has not answered');

    act(() => frame.dispatchEvent(new Event('load')));
    expect(region).toHaveAttribute('data-load', 'ready');
    expect(screen.queryByTestId('resource-player-placeholder')).toBeNull();
  });

  it('says a plain audio file mounted anew is loading until its metadata has loaded', () => {
    const file = getPlayerTarget('https://example.com/episode.mp3')!;
    const onLoaded = vi.fn();
    render(<ResourcePlayerFrame target={file} title="Episode 1" load="ready" onLoaded={onLoaded} />);
    const region = screen.getByRole('region', { name: 'example.com player: Episode 1' });
    expect(region).toHaveAttribute('aria-busy', 'true');

    act(() => screen.getByTestId('resource-player-audio').dispatchEvent(new Event('loadedmetadata')));
    expect(region).toHaveAttribute('aria-busy', 'false');
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it('keeps the controls of a plain audio file mounted anew whose file fails to load', () => {
    const file = getPlayerTarget('https://example.com/episode.mp3')!;
    const onLoaded = vi.fn();
    render(<ResourcePlayerFrame target={file} title="Episode 1" load="ready" onLoaded={onLoaded} />);

    act(() => screen.getByTestId('resource-player-audio').dispatchEvent(new Event('error')));
    expect(screen.getByRole('region', { name: 'example.com player: Episode 1' })).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByTestId('resource-audio-controls')).toBeInTheDocument();
    expect(onLoaded).not.toHaveBeenCalled();
  });

  it('offers the page of a plain audio file that fails at once, whatever its card says, until the file loads', () => {
    const file = getPlayerTarget('https://example.com/episode.mp3')!;
    // Its card's state stays as it was: a card gone before the file answered tells nothing more.
    render(<ResourcePlayerFrame target={file} title="Episode 1" load="loading" onLoaded={() => {}} />);
    const region = screen.getByRole('region', { name: 'example.com player: Episode 1' });
    const audio = screen.getByTestId('resource-player-audio');
    expect(region).toHaveAttribute('data-load', 'loading');

    act(() => audio.dispatchEvent(new Event('error')));
    expect(region).toHaveAttribute('data-load', 'slow');
    expect(region).toHaveAttribute('aria-busy', 'false');
    const status = screen.getByTestId('resource-player-status');
    expect(status).toHaveTextContent('example.com has not answered.');
    expect(status).not.toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Open in example.com' })).toHaveAttribute('href', file.link);

    // The file answers after all (played again): loaded, the notice gone.
    act(() => audio.dispatchEvent(new Event('loadedmetadata')));
    expect(region).toHaveAttribute('data-load', 'ready');
    expect(status).not.toHaveTextContent('has not answered');
  });

  it.each(['loading', 'ready'] as const)(
    'offers the page of a plain audio file that fails after its metadata has loaded (its card says %s), until it loads again',
    (given) => {
      const file = getPlayerTarget('https://example.com/episode.mp3')!;
      render(<ResourcePlayerFrame target={file} title="Episode 1" load={given} onLoaded={() => {}} />);
      const region = screen.getByRole('region', { name: 'example.com player: Episode 1' });
      const audio = screen.getByTestId('resource-player-audio');
      const status = screen.getByTestId('resource-player-status');
      act(() => audio.dispatchEvent(new Event('loadedmetadata')));
      expect(region).toHaveAttribute('data-load', 'ready');

      // It fails while downloading or playing: the latest word is the failure.
      act(() => audio.dispatchEvent(new Event('error')));
      expect(region).toHaveAttribute('data-load', 'slow');
      expect(status).toHaveTextContent('example.com has not answered.');
      expect(status).not.toHaveClass('sr-only');
      expect(screen.getByRole('link', { name: 'Open in example.com' })).toHaveAttribute('href', file.link);
      expect(screen.getByTestId('resource-audio-controls')).toBeInTheDocument();

      // Played again, it loads: loaded, the notice gone.
      act(() => audio.dispatchEvent(new Event('loadedmetadata')));
      expect(region).toHaveAttribute('data-load', 'ready');
      expect(status).not.toHaveTextContent('has not answered');
    },
  );

  it('rounds its corners as the services do, and shows its own background only until the player has loaded', () => {
    const { rerender } = render(
      <ResourcePlayerFrame target={TIDAL} title="Kind of Blue" load="loading" onLoaded={() => {}} />,
    );
    const region = screen.getByRole('region', { name: 'TIDAL player: Kind of Blue' });
    expect(region).toHaveClass('rounded-lg', 'bg-card');

    rerender(<ResourcePlayerFrame target={TIDAL} title="Kind of Blue" load="ready" onLoaded={() => {}} />);
    expect(region).toHaveClass('rounded-lg');
    expect(region).not.toHaveClass('bg-card');
  });

  it.each([
    ['Mixcloud', MIXCLOUD],
    ['Deezer', DEEZER],
  ])('tells only screen readers that a press inside the %s player is needed', (name, target) => {
    render(<ResourcePlayerFrame target={target} title="Party Time" load="ready" onLoaded={() => {}} />);
    act(() => screen.getByTestId('resource-player-frame').dispatchEvent(new Event('load')));

    const status = screen.getByTestId('resource-player-status');
    expect(status).toHaveTextContent(`Press play in the ${name} player to start.`);
    expect(status).toHaveClass('sr-only');
  });

  it('tells Spotify to play once its embed is ready, only from Spotify’s own frame, and says nothing more', () => {
    render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} />);
    const { frame, post } = watchFrame();

    postFromFrame(frame, { type: 'ready' }, 'https://evil.example');
    postFromFrame(frame, { type: 'playback_update' });
    expect(post).not.toHaveBeenCalled();

    postFromFrame(frame, { type: 'ready' });
    postFromFrame(frame, { type: 'ready' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith({ command: 'play' }, 'https://open.spotify.com');
    act(() => frame.dispatchEvent(new Event('load')));
    expect(screen.getByTestId('resource-player-status')).toBeEmptyDOMElement();
  });

  it('ignores a ready message from another window', () => {
    render(<ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} />);
    const { post } = watchFrame();

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data: { type: 'ready' }, origin: 'https://open.spotify.com', source: window }),
      );
    });

    expect(post).not.toHaveBeenCalled();
  });

  it('tells TIDAL to play once its frame has loaded, once', () => {
    const onLoaded = vi.fn();
    render(<ResourcePlayerFrame target={TIDAL} title="Internal Calm" load="loading" onLoaded={onLoaded} />);
    const { frame, post } = watchFrame();

    expect(frame).toHaveAttribute('allow', expect.stringContaining('autoplay'));
    act(() => frame.dispatchEvent(new Event('load')));
    act(() => frame.dispatchEvent(new Event('load')));

    expect(onLoaded).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('{"commandName":"play"}', 'https://embed.tidal.com');
  });

  it('tells a player to play once per frame, also across a re-render with an equal target', () => {
    const { rerender } = render(
      <ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} />,
    );
    const { frame, post } = watchFrame();

    postFromFrame(frame, { type: 'ready' });
    rerender(
      <ResourcePlayerFrame
        target={{ ...SPOTIFY, start: { ...SPOTIFY.start! } }}
        title="Get Lucky"
        load="ready"
        onLoaded={() => {}}
      />,
    );
    postFromFrame(frame, { type: 'ready' });

    expect(post).toHaveBeenCalledTimes(1);
  });

  it('tells a frame that loads another player address to play again, once', () => {
    const { rerender } = render(
      <ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} />,
    );
    const { frame, post } = watchFrame();

    postFromFrame(frame, { type: 'ready' });
    rerender(
      <ResourcePlayerFrame
        target={{ ...SPOTIFY, src: `${SPOTIFY.src}?x` }}
        title="Get Lucky"
        load="ready"
        onLoaded={() => {}}
      />,
    );
    // The new address is a new document: the frame may have a new window (jsdom gives it one).
    const next = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
    postFromFrame(frame, { type: 'ready' });
    postFromFrame(frame, { type: 'ready' });

    expect(post.mock.calls.length + (next === post ? 0 : next.mock.calls.length)).toBe(2);
  });

  it('tells TIDAL to play once, also when an equal target re-renders and the frame loads again', () => {
    const { rerender } = render(
      <ResourcePlayerFrame target={TIDAL} title="Internal Calm" load="loading" onLoaded={() => {}} />,
    );
    const { frame, post } = watchFrame();

    act(() => frame.dispatchEvent(new Event('load')));
    rerender(
      <ResourcePlayerFrame
        target={{ ...TIDAL, start: { ...TIDAL.start! } }}
        title="Internal Calm"
        load="ready"
        onLoaded={() => {}}
      />,
    );
    act(() => frame.dispatchEvent(new Event('load')));

    expect(post).toHaveBeenCalledTimes(1);
  });

  it('sends no start message to a player that starts by its own address, only asks it to say when it plays', () => {
    render(<ResourcePlayerFrame target={YOUTUBE} title="Video" load="loading" onLoaded={() => {}} />);
    const { frame, post } = watchFrame();

    act(() => frame.dispatchEvent(new Event('load')));
    postFromFrame(frame, { type: 'ready' }, 'https://www.youtube-nocookie.com');

    expect(post.mock.calls).toEqual([
      [JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube-nocookie.com'],
    ]);
  });

  it('says nothing more once a player that starts on load has loaded', () => {
    render(<ResourcePlayerFrame target={YOUTUBE} title="Video" load="ready" onLoaded={() => {}} />);
    act(() => screen.getByTestId('resource-player-frame').dispatchEvent(new Event('load')));

    expect(screen.getByTestId('resource-player-status')).toBeEmptyDOMElement();
  });

  it('sizes a video to its own ratio at the card’s width, with no floor that letterboxes it on a phone', () => {
    const { container } = render(
      <ResourcePlayerFrame target={YOUTUBE} title="Video" load="ready" onLoaded={() => {}} />,
    );

    const region = container.querySelector('[data-player-region]');
    expect(region).toHaveClass('aspect-video');
    expect(region?.className).not.toMatch(/(^|\s)min-h-/);
  });

  it('offers the service’s page when the frame has not loaded after a while', () => {
    vi.useFakeTimers();
    render(<Player target={SPOTIFY} />);

    act(() => screen.getByRole('button', { name: 'play' }).click());
    act(() => vi.advanceTimersByTime(12_000));

    expect(screen.getByTestId('resource-player-status')).toHaveTextContent('Spotify has not answered.');
    expect(screen.getByTestId('resource-player-status')).not.toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Open in Spotify' })).toHaveAttribute('href', SPOTIFY.link);
  });

  it('keeps a frame that loaded before its deadline loaded, and gives a quiet frame no deadline', () => {
    vi.useFakeTimers();
    render(
      <>
        <ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="loading" onLoaded={() => {}} />
        <ResourcePlayerFrame target={DEEZER} title="One More Time" load="loading" onLoaded={() => {}} quiet />
      </>,
    );
    const played = screen.getByRole('region', { name: 'Spotify player: Get Lucky' });
    const quiet = screen.getByRole('region', { name: 'Deezer player: One More Time' });
    act(() => vi.advanceTimersByTime(6000));
    act(() => played.querySelector('iframe')!.dispatchEvent(new Event('load')));

    act(() => vi.advanceTimersByTime(12_000));
    expect(played).toHaveAttribute('data-load', 'ready');
    expect(quiet).toHaveAttribute('data-load', 'loading');
    expect(screen.queryByRole('link', { name: /^Open in / })).toBeNull();
  });

  it('stops a quiet embed once pressed, when other media starts: loaded anew, paused', () => {
    vi.useFakeTimers();
    const ALBUM = getPlayerTarget('https://www.deezer.com/album/302127')!;
    render(
      <>
        <ResourcePlayerFrame target={ALBUM} title="Discovery" load="ready" onLoaded={() => {}} quiet />
        <Player target={SPOTIFY} />
      </>,
    );
    const album = screen.getByLabelText('Deezer player: Discovery', { selector: 'iframe' });
    // Loaded: the placeholder below comes from the reload, not from the first load.
    act(() => album.dispatchEvent(new Event('load')));
    expect(screen.getByRole('region', { name: 'Deezer player: Discovery' })).toHaveAttribute('aria-busy', 'false');
    const press = () =>
      act(() => {
        fireEvent.mouseOver(album);
        album.focus();
        window.dispatchEvent(new Event('blur'));
        vi.advanceTimersByTime(1);
      });

    // Not pressed, so not playing: opening another player leaves it as it is.
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(screen.getByLabelText('Deezer player: Discovery', { selector: 'iframe' })).toBe(album);

    // Pressed: it plays, and the page's player stops.
    press();
    expect(screen.getByRole('button', { name: 'play' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    const reloaded = screen.getByLabelText('Deezer player: Discovery', { selector: 'iframe' });
    expect(reloaded).not.toBe(album);
    expect(reloaded).toHaveAttribute('src', ALBUM.src);
    // Its placeholder holds the place until the new frame has loaded.
    const region = screen.getByRole('region', { name: 'Deezer player: Discovery' });
    expect(region).toHaveAttribute('aria-busy', 'true');
    act(() => reloaded.dispatchEvent(new Event('load')));
    expect(region).toHaveAttribute('aria-busy', 'false');
  });

  it.each([
    ['post', true, true],
    ['post', false, false],
    ['map', true, false],
  ] as const)('a press inside a %s frame (holding a video: %s) counts as a start: %s', (frame, holdsVideo, starts) => {
    vi.useFakeTimers();
    const FRAME = {
      ...DEEZER,
      provider: 'mastodon',
      name: 'mastodon.social',
      src: 'https://mastodon.social/@someone/1/embed',
      frame,
    };
    render(
      <>
        <ResourcePlayerFrame
          target={FRAME}
          title="A post"
          load="ready"
          onLoaded={() => {}}
          quiet
          holdsVideo={holdsVideo}
        />
        <Player target={SPOTIFY} />
      </>,
    );
    const shown = screen.getByLabelText('mastodon.social embed: A post', { selector: 'iframe' });
    act(() => shown.dispatchEvent(new Event('load')));
    act(() => {
      fireEvent.mouseOver(shown);
      shown.focus();
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(1);
    });

    // Other media starts: a post's video stops (loaded anew); a map stays as it is.
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    const after = screen.getByLabelText('mastodon.social embed: A post', { selector: 'iframe' });
    expect(after === shown).toBe(!starts);
  });

  it('loads anew a quiet embed that said it plays, when other media starts', () => {
    render(
      <>
        <ResourcePlayerFrame target={SPOTIFY} title="Get Lucky" load="ready" onLoaded={() => {}} quiet />
        <Player target={TIDAL} />
      </>,
    );
    const song = screen.getByLabelText('Spotify player: Get Lucky', { selector: 'iframe' }) as HTMLIFrameElement;
    postFromFrame(song, { type: 'playback_update', payload: { isPaused: false } });

    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(screen.getByLabelText('Spotify player: Get Lucky', { selector: 'iframe' })).not.toBe(song);
  });

  it('shows no status line and loads lazily when quiet (a frame loaded but not started)', () => {
    render(<ResourcePlayerFrame target={MIXCLOUD} title="Party time" load="ready" onLoaded={() => {}} quiet />);

    expect(screen.getByTestId('resource-player-status')).toHaveClass('hidden');
    expect(screen.getByTestId('resource-player-frame')).toHaveAttribute('loading', 'lazy');
  });

  it('takes the height an Instagram post frame asks for, from that frame only, so the post shows whole', () => {
    const target = getEmbedTarget(
      {
        provider: 'instagram',
        kind: 'post',
        src: 'https://www.instagram.com/p/EXAMPLE0000/embed/captioned/',
        height: null,
        aspect: null,
        allow: [],
        autoplay_param: null,
      },
      'https://www.instagram.com/p/EXAMPLE0000/',
      'instagram.com',
    )!;
    render(<ResourcePlayerFrame target={target} title="Post on instagram.com" load="ready" onLoaded={() => {}} />);
    const region = screen.getByRole('region', { name: 'instagram.com embed: Post on instagram.com' });
    const frame = screen.getByTestId('resource-player-frame') as HTMLIFrameElement;
    // Before it says, Instagram's resting height, never wider than its own embed.
    expect(region.style.getPropertyValue('--player-h')).toBe('760px');
    expect(region.style.maxWidth).toBe('658px');

    const measure = JSON.stringify({ type: 'MEASURE', details: { height: 731 } });
    // Another window, or another origin, changes nothing.
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: measure, origin: 'https://www.instagram.com' }));
    });
    postFromFrame(frame, measure, 'https://evil.example');
    // Its own other messages neither.
    postFromFrame(frame, JSON.stringify({ type: 'MOUNTED', details: { height: 900 } }), 'https://www.instagram.com');
    expect(region.style.getPropertyValue('--player-h')).toBe('760px');

    postFromFrame(frame, measure, 'https://www.instagram.com');
    expect(region.style.getPropertyValue('--player-h')).toBe('731px');
  });

  it('gives two Instagram post frames on one page each only its own height', () => {
    const post = (code: string) =>
      getEmbedTarget(
        {
          provider: 'instagram',
          kind: 'post',
          src: `https://www.instagram.com/p/${code}/embed/captioned/`,
          height: null,
          aspect: null,
          allow: [],
          autoplay_param: null,
        },
        `https://www.instagram.com/p/${code}/`,
        'instagram.com',
      )!;
    render(
      <>
        <ResourcePlayerFrame target={post('AAA')} title="First" load="ready" onLoaded={() => {}} />
        <ResourcePlayerFrame target={post('BBB')} title="Second" load="ready" onLoaded={() => {}} />
      </>,
    );
    const [first, second] = screen.getAllByTestId('resource-player-frame') as HTMLIFrameElement[];
    const region = (name: string) => screen.getByRole('region', { name: `instagram.com embed: ${name}` });
    const measure = (height: number) => JSON.stringify({ type: 'MEASURE', details: { height } });

    postFromFrame(first, measure(600), 'https://www.instagram.com');
    expect(region('First').style.getPropertyValue('--player-h')).toBe('600px');
    expect(region('Second').style.getPropertyValue('--player-h')).toBe('760px');
    postFromFrame(second, measure(900), 'https://www.instagram.com');
    expect(region('First').style.getPropertyValue('--player-h')).toBe('600px');
    expect(region('Second').style.getPropertyValue('--player-h')).toBe('900px');
  });
});
