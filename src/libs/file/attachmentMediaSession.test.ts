import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toUnlockedMedia } from '@/libs/utils/unlockedMedia';
import { getAttachmentMediaSession } from './attachmentMediaSession';

describe('getAttachmentMediaSession', () => {
  beforeEach(() => {
    global.URL.createObjectURL = vi.fn(() => 'blob:unlocked');
  });

  it('names an attachment by its file’s name alone', () => {
    expect(getAttachmentMediaSession('clip-1.mp4')).toEqual({ title: 'clip-1.mp4' });
    // A file's own name that only starts like a made-up one.
    expect(getAttachmentMediaSession('attachment-1.mp4')).toEqual({ title: 'attachment-1.mp4' });
  });

  it.each(['', undefined])('names nothing for a file without a name (%j)', (name) => {
    expect(getAttachmentMediaSession(name)).toBeNull();
  });

  it('names nothing for an unlocked file, whose name is made up', () => {
    const [first, second] = toUnlockedMedia([
      { id: 'clip', contentType: 'video/mp4', bytes: new Uint8Array([1]), slot: 0 },
      { id: 'song', contentType: 'audio/mpeg', bytes: new Uint8Array([2]), slot: 1 },
    ]);

    expect(getAttachmentMediaSession(first.name)).toBeNull();
    expect(getAttachmentMediaSession(second.name)).toBeNull();
  });
});
