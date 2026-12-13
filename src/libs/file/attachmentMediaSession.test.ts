import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toUnlockedMedia } from '@/libs/utils/unlockedMedia';
import { getAttachmentMediaSession } from './attachmentMediaSession';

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
