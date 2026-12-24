import { act, fireEvent, render, screen } from '@testing-library/react';
import { buildFile } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMediaSessionOwner, releaseMediaSession } from '@/libs/utils/mediaSession';
import { FileNormalizer } from '@/pipes/file/file.normalizer';
import type { NexusFileDetails } from '@/services/nexus/nexus.types';
import { ResourceFileCard } from './ResourceFileCard';

/**
 * A pubky.app file card plays its file through a post's attachment parts (real ones here), so the browser's
 * media session and the picture-in-picture control are a post attachment's.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: () => ({ userDetails: { name: 'Alice Example', image: null }, isLoading: false }),
}));
vi.mock('@/hooks/useAvatarUrl/useAvatarUrl', () => ({ useAvatarUrl: () => undefined }));
// No moderator tag on the file: its media shows at once.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({
  useResourceTags: () => ({ tags: [], isLoading: false, isError: false, isAtReadLimit: false }),
}));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getFileUrl: ({ fileId, variant }: { fileId: string; variant: string }) => `https://cdn.test/${fileId}/${variant}`,
  },
}));

const OWNER = fakeOwner(1);
const LEGACY_URI = `pubky://${OWNER}/pub/pubky.app/files/0034A0X7NJ52C`;
/** A 0.x file: Nexus keeps the name it was uploaded under. */
const legacy = (name: string, content_type: string): NexusFileDetails => ({
  id: `${OWNER}:0034A0X7NJ52C`,
  uri: LEGACY_URI,
  src: LEGACY_URI,
  owner_id: OWNER,
  name,
  content_type,
  size: 10,
  created_at: 1,
  indexed_at: 1,
  metadata: {},
  urls: { main: '', feed: '', small: '' },
});

/** The card's player once its tags are read (the media waits for them), its effects run. */
async function findPlayer(testId: 'audio' | 'video') {
  const player = await screen.findByTestId(testId);
  await act(async () => {});
  return player;
}

describe('ResourceFileCard - the media session and picture-in-picture', () => {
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
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });

  it.each([
    ['audio', 'audio/mpeg', 'interview.mp3'],
    ['video', 'video/mp4', 'talk.mp4'],
  ] as const)('names its playing %s by the file’s name alone', async (testId, type, name) => {
    render(<ResourceFileCard uri={LEGACY_URI} ownerId={OWNER} file={legacy(name, type)} />);

    const player = await findPlayer(testId);
    fireEvent.play(player);

    expect(getMediaSessionOwner()).toBe(player);
    // No owner for an artist, no cover
    expect(session.metadata).toEqual({ title: name, artist: '', album: '', artwork: [] });
  });

  it('gives a v1 file named by its address alone the session’s actions and no title', async () => {
    const clip = buildFile(OWNER, { bytes: new Uint8Array([1]), type: 'video/mp4' });
    // What the card is given for v1 media: Nexus keeps no metadata for it
    const file = FileNormalizer.toV1FileDetails(clip.url);
    render(<ResourceFileCard uri={clip.url} ownerId={OWNER} file={file} />);

    // The card still shows the name it has
    expect(screen.getByTestId('resource-file-card-title')).toHaveTextContent(`${clip.id}.mp4`);
    const player = await findPlayer('video');
    fireEvent.play(player);

    expect(getMediaSessionOwner()).toBe(player);
    expect(session.playbackState).not.toBe('none');
    expect(session.metadata).toBeNull();
  });

  it('offers the picture-in-picture control on its video once it has played', async () => {
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, writable: true, value: null });
    Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
      configurable: true,
      value: vi.fn(() => Promise.resolve({})),
    });

    try {
      render(<ResourceFileCard uri={LEGACY_URI} ownerId={OWNER} file={legacy('talk.mp4', 'video/mp4')} />);

      const player = await findPlayer('video');
      expect(screen.queryByTestId('picture-in-picture')).not.toBeInTheDocument();
      fireEvent.play(player);

      expect(screen.getByTestId('picture-in-picture')).toHaveAccessibleName('Picture in picture');
    } finally {
      delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
      delete (document as { pictureInPictureEnabled?: unknown }).pictureInPictureEnabled;
      delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    }
  });
});
