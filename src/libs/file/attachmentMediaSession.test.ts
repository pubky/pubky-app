import { buildFile } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toUnlockedMedia } from '@/libs/utils/unlockedMedia';
import { FileNormalizer } from '@/pipes/file/file.normalizer';
import { getAttachmentMediaSession, isNameFromAddress } from './attachmentMediaSession';

describe('isNameFromAddress', () => {
  const OWNER = fakeOwner(1);
  const clip = buildFile(OWNER, { bytes: new Uint8Array([1]), type: 'video/mp4' });
  const legacyUri = `pubky://${OWNER}/pub/pubky.app/files/0034A0X7NJ52C`;

  it('knows the name a v1 file gets from its URI, where Nexus keeps none for it', () => {
    const row = FileNormalizer.toV1FileDetails(clip.url);

    expect(row?.name).toBe(`${clip.id}.mp4`);
    expect(isNameFromAddress(row?.name ?? '', clip.url)).toBe(true);
  });

  it('takes the name a file was uploaded under for the file’s own, whatever it reads like', () => {
    expect(isNameFromAddress('holiday.mp4', clip.url)).toBe(false);
    expect(isNameFromAddress(clip.id, clip.url)).toBe(false);
    expect(isNameFromAddress('', clip.url)).toBe(false);
    // Another file's `{hash}.{ext}` is a name somebody gave this one
    const other = buildFile(OWNER, { bytes: new Uint8Array([2]), type: 'video/mp4' });
    expect(isNameFromAddress(`${other.id}.mp4`, clip.url)).toBe(false);
  });

  it('never takes a 0.x file’s name, or a name beside no file address, for an address', () => {
    expect(isNameFromAddress('0034A0X7NJ52C', legacyUri)).toBe(false);
    expect(isNameFromAddress('clip.mp4', 'https://example.org/clip.mp4')).toBe(false);
    expect(isNameFromAddress('', '')).toBe(false);
  });
});

describe('getAttachmentMediaSession', () => {
  beforeEach(() => {
    global.URL.createObjectURL = vi.fn(() => 'blob:unlocked');
  });

  it('names an attachment by its file’s name alone', () => {
    expect(getAttachmentMediaSession({ name: 'clip-1.mp4' })).toEqual({ title: 'clip-1.mp4' });
    expect(getAttachmentMediaSession({ name: 'clip-1.mp4', isNameGenerated: false })).toEqual({ title: 'clip-1.mp4' });
  });

  it.each(['attachment-0', 'attachment-12', 'attachment-1.mp4'])(
    'keeps a file’s own name that reads like a made-up one (%s)',
    (name) => {
      expect(getAttachmentMediaSession({ name })).toEqual({ title: name });
    },
  );

  it.each(['', undefined])('names nothing for a file without a name (%j)', (name) => {
    expect(getAttachmentMediaSession({ name })).toBeNull();
  });

  it('names nothing for a file whose name is said to be made up, whatever the name', () => {
    expect(getAttachmentMediaSession({ name: 'attachment-0', isNameGenerated: true })).toBeNull();
    expect(getAttachmentMediaSession({ name: 'clip-1.mp4', isNameGenerated: true })).toBeNull();
  });

  it('names nothing for an unlocked file, whose name is made up', () => {
    const [first, second] = toUnlockedMedia([
      { id: 'clip', contentType: 'video/mp4', bytes: new Uint8Array([1]), slot: 0 },
      { id: 'song', contentType: 'audio/mpeg', bytes: new Uint8Array([2]), slot: 1 },
    ]);

    expect(getAttachmentMediaSession(first)).toBeNull();
    expect(getAttachmentMediaSession(second)).toBeNull();
  });
});
