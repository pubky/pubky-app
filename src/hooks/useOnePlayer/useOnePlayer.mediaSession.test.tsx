import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession, setMediaSessionInfo } from '@/libs/utils/mediaSession';
import { reportMediaStart, useOnePlayer } from './useOnePlayer';

function Page() {
  useOnePlayer();
  return (
    <>
      <audio data-testid="ours" src="https://cdn.example/a.mp3" />
      <iframe data-testid="service" title="service" src="https://www.youtube-nocookie.com/embed/abc" />
    </>
  );
}

describe('useOnePlayer: the media session follows what plays', () => {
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

  it('the app’s own media takes the session when it plays; a service’s player starting clears ours', () => {
    render(<Page />);
    const ours = screen.getByTestId('ours') as HTMLAudioElement;
    setMediaSessionInfo(ours, { title: 'Ours' });
    fireEvent.play(ours);
    expect(getMediaSessionOwner()).toBe(ours);
    expect(session.metadata).toMatchObject({ title: 'Ours' });

    reportMediaStart(screen.getByTestId('service'));
    expect(getMediaSessionOwner()).toBeNull();
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
  });
});
