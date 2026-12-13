import { buildFile } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileController } from '@/controllers/file/file';
import { FileNormalizer } from '@/pipes/file/file.normalizer';
import { FileVariant } from '@/services/nexus/file/file.types';
import { categorizeAttachments, splitAttachmentsByMediaType } from './PostAttachments.helpers';
import type { AttachmentConstructed } from './PostAttachments.types';

vi.mock('@/controllers/file/file', () => ({
  FileController: { getFileUrl: vi.fn() },
}));

const mockGetFileUrl = vi.mocked(FileController.getFileUrl);

const meta = (id: string, content_type: string) =>
  ({ id, name: `${id}.bin`, content_type }) as Parameters<typeof splitAttachmentsByMediaType>[0][number];

describe('categorizeAttachments', () => {
  it('buckets attachments by media type', () => {
    const attachments: AttachmentConstructed[] = [
      { type: 'image/png', name: 'a', urls: { main: 'm' } },
      { type: 'video/mp4', name: 'b', urls: { main: 'm' } },
      { type: 'audio/mpeg', name: 'c', urls: { main: 'm' } },
      { type: 'application/pdf', name: 'd', urls: { main: 'm' } },
    ];

    const result = categorizeAttachments(attachments);

    expect(result.imagesAndVideos.map((a) => a.name)).toEqual(['a', 'b']);
    expect(result.audios.map((a) => a.name)).toEqual(['c']);
    expect(result.genericFiles.map((a) => a.name)).toEqual(['d']);
  });
});

describe('splitAttachmentsByMediaType', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetFileUrl.mockImplementation(({ fileId, variant }) => `${fileId}/${variant}`);
  });

  it("hands the URL builder each file's URI, which a v1 route takes the filename from", () => {
    const uri = 'pubky://owner/pub/social/v1/files/HASH.png';

    splitAttachmentsByMediaType([{ ...meta('owner:HASH', 'image/png'), uri }]);

    expect(mockGetFileUrl).toHaveBeenCalledWith({ fileId: 'owner:HASH', uri, variant: FileVariant.MAIN });
    expect(mockGetFileUrl).toHaveBeenCalledWith({ fileId: 'owner:HASH', uri, variant: FileVariant.FEED });
  });

  it('sets a feed url only for images, not videos', () => {
    const { imagesAndVideos } = splitAttachmentsByMediaType([meta('img', 'image/png'), meta('vid', 'video/mp4')]);

    const image = imagesAndVideos.find((a) => a.type === 'image/png');
    const video = imagesAndVideos.find((a) => a.type === 'video/mp4');

    expect(image?.urls.feed).toBe(`img/${FileVariant.FEED}`);
    expect(video?.urls.feed).toBeUndefined();
    expect(video?.urls.main).toBe(`vid/${FileVariant.MAIN}`);
  });
});

describe('a name that is only the file’s address', () => {
  const OWNER = fakeOwner(1);
  const clip = buildFile(OWNER, { bytes: new Uint8Array([1]), type: 'video/mp4' });
  // What the URI alone says of v1 media Nexus keeps no metadata for
  const fromUri = FileNormalizer.toV1FileDetails(clip.url);
  const rows = fromUri ? [fromUri] : [];

  it('marks the name of a v1 file read off its URI as generated: it is `{hash}.{ext}`, no name of its own', () => {
    const { imagesAndVideos } = splitAttachmentsByMediaType(rows);

    expect(imagesAndVideos).toHaveLength(1);
    expect(imagesAndVideos[0]).toMatchObject({ name: `${clip.id}.mp4`, isNameGenerated: true });
  });

  it('leaves the name a v1 file was uploaded under, and a 0.x file’s name, unmarked', () => {
    const legacyUri = `pubky://${OWNER}/pub/pubky.app/files/0034A0X7NJ52C`;
    const { imagesAndVideos } = splitAttachmentsByMediaType(
      rows.flatMap((row) => [
        { ...row, name: 'holiday.mp4' },
        { ...row, id: `${OWNER}:0034A0X7NJ52C`, uri: legacyUri, src: legacyUri, name: `${clip.id}.mp4` },
      ]),
    );

    expect(imagesAndVideos.map(({ name }) => name)).toEqual(['holiday.mp4', `${clip.id}.mp4`]);
    expect(imagesAndVideos.every((file) => !('isNameGenerated' in file))).toBe(true);
  });
});

describe('attachment dimensions', () => {
  it('passes through metadata dimensions for Cards space reservation', () => {
    const file = { ...meta('portrait', 'image/png'), metadata: { width: '600', height: '1200' } };
    expect(splitAttachmentsByMediaType([file]).imagesAndVideos[0]).toMatchObject({ width: 600, height: 1200 });
  });
  it('leaves unknown dimensions for the media load event', () => {
    const file = { ...meta('unknown', 'image/png'), metadata: { width: '0', height: 'unknown' } };
    expect(splitAttachmentsByMediaType([file]).imagesAndVideos[0].width).toBeUndefined();
  });
});
