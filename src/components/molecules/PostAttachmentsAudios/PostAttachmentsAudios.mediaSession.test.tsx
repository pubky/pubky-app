import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import type { AttachmentConstructed } from '@/organisms/PostAttachments/PostAttachments.types';
import { PostAttachmentsAudios } from './PostAttachmentsAudios';

/** What the browser's media session shows of a post's audio attachments, with the real Audio. */

const audio = (name: string): AttachmentConstructed => ({
  type: 'audio/mpeg',
  name,
  urls: { main: `https://example.com/${name}` },
});

describe('PostAttachmentsAudios - the media session', () => {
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

  it('names the playing audio by its file: its name alone, no author, no cover', () => {
    render(<PostAttachmentsAudios audios={[audio('interview.mp3'), audio('jingle.mp3')]} />);

    const [first, second] = screen.getAllByTestId('audio') as HTMLAudioElement[];
    fireEvent.play(second);
    expect(getMediaSessionOwner()).toBe(second);
    expect(session.metadata).toEqual({ title: 'jingle.mp3', artist: '', album: '', artwork: [] });

    fireEvent.play(first);
    expect(getMediaSessionOwner()).toBe(first);
    expect(session.metadata).toMatchObject({ title: 'interview.mp3' });
  });

  it.each(['attachment-0', ''])(
    'gives an unlocked or nameless audio (%j) the session’s actions and no title',
    (name) => {
      render(<PostAttachmentsAudios audios={[audio(name)]} />);

      const player = screen.getByTestId('audio') as HTMLAudioElement;
      fireEvent.play(player);

      expect(getMediaSessionOwner()).toBe(player);
      expect(session.playbackState).not.toBe('none');
      expect(session.metadata).toBeNull();
    },
  );
});
