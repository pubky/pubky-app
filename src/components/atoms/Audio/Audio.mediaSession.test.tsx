import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { Audio } from './Audio';

describe('Audio: the media session', () => {
  let session: { metadata: unknown; playbackState: string; setActionHandler: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    session = { metadata: null, playbackState: 'none', setActionHandler: vi.fn() };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
    vi.stubGlobal(
      'MediaMetadata',
      class {
        constructor(init: object) {
          Object.assign(this, init);
        }
      },
    );
  });

  afterEach(() => {
    releaseMediaSession();
    vi.unstubAllGlobals();
  });

  it('takes the session when it plays, shows its info, and still hands its element to a ref', () => {
    const ref = createRef<HTMLAudioElement>();
    const { rerender, unmount } = render(
      <Audio ref={ref} src="/a.mp3" mediaSession={{ title: 'song.mp3', artist: 'files.example' }} />,
    );
    const audio = screen.getByTestId('audio') as HTMLAudioElement;
    expect(ref.current).toBe(audio);
    fireEvent.play(audio);
    expect(getMediaSessionOwner()).toBe(audio);
    expect(session.metadata).toMatchObject({ title: 'song.mp3', artist: 'files.example' });

    rerender(<Audio ref={ref} src="/a.mp3" mediaSession={{ title: 'renamed.mp3', artist: 'files.example' }} />);
    expect(session.metadata).toMatchObject({ title: 'renamed.mp3' });

    unmount();
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
  });

  it('writes the metadata again only when it changes, not on every render', () => {
    const { rerender } = render(<Audio src="/a.mp3" mediaSession={{ title: 'same' }} />);
    fireEvent.play(screen.getByTestId('audio'));
    const written = session.metadata;
    rerender(<Audio src="/a.mp3" mediaSession={{ title: 'same' }} />);
    expect(session.metadata).toBe(written);
  });
});
