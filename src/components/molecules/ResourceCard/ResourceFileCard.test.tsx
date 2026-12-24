import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import { toResourceRecordId } from '@/models/moderation/moderation.helpers';
import type { NexusFileDetails, NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { ResourceFileCard } from './ResourceFileCard';

const mocks = vi.hoisted(() => ({ tags: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: () => ({ userDetails: { name: 'Severin', image: null }, isLoading: false }),
}));
vi.mock('@/hooks/useAvatarUrl/useAvatarUrl', () => ({ useAvatarUrl: () => undefined }));
// The file's tags, as the footer reads them: the input of `useResourceModeration`.
vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.tags }));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getFileUrl: ({ fileId, variant }: { fileId: string; variant: string }) => `https://cdn.test/${fileId}/${variant}`,
  },
}));

const MODERATOR = 'moderator-pubky';
const KEY = 'ihgjy51pp3dxpq9xi4wxtw46ap4gufznjszdh94pbtnnpbskxh5cwy';
const URI = `pubky://${KEY}/pub/social/v1/files/BQWJP6M08N9E6C3R44AQCPE9A0.png`;
const NAME = 'BQWJP6M08N9E6C3R44AQCPE9A0.png';
const FILE: NexusFileDetails = {
  id: 'BQWJP6M08N9E6C3R44AQCPE9A0.png',
  uri: URI,
  owner_id: KEY,
  name: NAME,
  content_type: 'image/png',
  size: 0,
  src: URI,
  created_at: 1,
  indexed_at: 1,
  metadata: {},
  urls: { main: '', feed: '', small: '' } as NexusFileDetails['urls'],
};
const NUDITY: NexusTag = { label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false };
const read = (tags: NexusTag[]) => ({ tags, isLoading: false, isError: false, isAtReadLimit: false });
const LOADING = { tags: [], isLoading: true, isError: false, isAtReadLimit: false };
const SIZED: NexusFileDetails = { ...FILE, metadata: { width: '1200', height: '800' } };
const VIDEO: NexusFileDetails = { ...FILE, id: 'CLIP.mp4', name: 'CLIP.mp4', content_type: 'video/mp4' };
const AUDIO: NexusFileDetails = { ...FILE, id: 'SONG.mp3', name: 'SONG.mp3', content_type: 'audio/mpeg' };

describe('ResourceFileCard, moderation', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    mocks.tags.mockReset();
    await db.initialize();
    await ModerationModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsStore.getState().setBlurCensored(true);
  });

  it('draws a moderated image blurred, asks for no image until a tap, then shows it', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} />);

    // Nothing while the record is read, nor once it is blurred.
    expect(document.querySelector('img')).toBeNull();
    const blurred = await screen.findByTestId('resource-media-blurred');
    expect(blurred).toHaveTextContent('Content moderated.');
    expect(blurred).toHaveAttribute('data-resource-controls');
    expect(document.querySelector('img')).toBeNull();
    // The title and type stay, as on a moderated post's card.
    expect(screen.getByTestId('resource-file-card-title')).toHaveTextContent(NAME);
    await waitFor(async () => expect(await ModerationModel.table.get(toResourceRecordId(URI, URI))).toBeTruthy());

    blurred.focus();
    fireEvent.click(blurred);

    // A reveal never opens the file's page; the focus moves to the media in its place.
    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.getByAltText(NAME)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByAltText(NAME).closest('[tabindex="-1"]')).toHaveFocus());
    await waitFor(async () =>
      expect((await ModerationModel.table.get(toResourceRecordId(URI, URI)))!.is_blurred).toBe(false),
    );
  });

  it('holds no place while the tags are read when the file does not tell its size, reading them only once on screen', () => {
    mocks.tags.mockReturnValue(LOADING);
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} isOnScreen={false} />);

    // No box that would jump to the image's own shape.
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
    expect(screen.queryByTestId('resource-media-blurred')).not.toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    expect(mocks.tags).toHaveBeenCalledWith(URI, expect.objectContaining({ enabled: false }));
  });

  it('holds the image shape while the tags are read when the file tells its size', () => {
    mocks.tags.mockReturnValue(LOADING);
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={SIZED} />);

    const pending = screen.getByTestId('resource-media-pending');
    expect(pending).toHaveStyle({ aspectRatio: '1.5' });
    expect(pending).toHaveClass('w-full', 'max-h-96');
    expect(document.querySelector('img')).toBeNull();
  });

  it('holds a moderated audio in a fixed place, no player before the tap', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={AUDIO} />);

    expect(document.querySelector('audio')).toBeNull();
    expect(await screen.findByTestId('resource-media-blurred')).toHaveClass('h-14');
    expect(document.querySelector('audio')).toBeNull();
    await act(async () => {});
  });

  it('shows a moderated image at once when the viewer switched blur off', async () => {
    useSettingsStore.getState().setBlurCensored(false);
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} />);

    expect(screen.getByAltText(NAME)).toBeInTheDocument();
    await act(async () => {});
  });

  it('never waits for the tags with no moderation id configured', () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(undefined);
    mocks.tags.mockReturnValue(LOADING);
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} />);

    expect(screen.getByAltText(NAME)).toBeInTheDocument();
    expect(screen.queryByTestId('resource-media-pending')).not.toBeInTheDocument();
  });

  it('shows an image that fails to load as the file tile, never a broken image', async () => {
    mocks.tags.mockReturnValue(read([]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} />);

    fireEvent.error(await screen.findByAltText(NAME));

    expect(screen.queryByAltText(NAME)).not.toBeInTheDocument();
    expect(screen.getByText(NAME, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview file' })).toBeInTheDocument();
    await act(async () => {});
  });

  it('shows a video that fails to load as the file tile, never a dead player', async () => {
    mocks.tags.mockReturnValue(read([]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={VIDEO} />);
    const video = await screen.findByTestId('video');
    // A final error (not one the player retries): its data is not there.
    Object.defineProperty(video, 'error', { configurable: true, value: { code: 3 } });

    fireEvent.error(video);

    expect(screen.queryByTestId('video')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview file' })).toBeInTheDocument();
    await act(async () => {});
  });

  it('shows an audio that fails to load as the file tile', async () => {
    mocks.tags.mockReturnValue(read([]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={AUDIO} />);

    fireEvent.error(await screen.findByTestId('audio'));

    expect(screen.queryByTestId('audio')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview file' })).toBeInTheDocument();
    await act(async () => {});
  });

  it('blurs a moderated image that fails to load first, then shows the tile after the reveal', async () => {
    mocks.tags.mockReturnValue(read([NUDITY]));
    render(<ResourceFileCard uri={URI} ownerId={KEY} file={FILE} />);
    expect(document.querySelector('img')).toBeNull();

    fireEvent.click(await screen.findByTestId('resource-media-blurred'));
    fireEvent.error(await screen.findByAltText(NAME));

    expect(screen.queryByAltText(NAME)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview file' })).toBeInTheDocument();
    await act(async () => {});
  });
});
