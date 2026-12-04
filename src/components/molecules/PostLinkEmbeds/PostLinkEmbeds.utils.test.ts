import { describe, expect, it } from 'vitest';
import { PlayerProvider } from '@/molecules/ResourcePlayer/playerCategories';
import { getPlatformPlayer } from './PostLinkEmbeds.utils';

describe('getPlatformPlayer', () => {
  it('names the card player’s service of a platform’s link, as a post’s embed reads it', () => {
    expect(getPlatformPlayer('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(PlayerProvider.YOUTUBE);
    expect(getPlatformPlayer('https://youtu.be/dQw4w9WgXcQ')).toBe(PlayerProvider.YOUTUBE);
    expect(getPlatformPlayer('https://vimeo.com/76979871')).toBe(PlayerProvider.VIMEO);
    // An `http:` link embeds too, though the card player takes no player from it.
    expect(getPlatformPlayer('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(PlayerProvider.YOUTUBE);
  });

  it('names none for a platform that is no player, any other link, and no link', () => {
    expect(getPlatformPlayer('https://x.com/someone/status/1234567890')).toBeUndefined();
    expect(getPlatformPlayer('https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq')).toBeUndefined();
    expect(getPlatformPlayer('https://example.com/constructor')).toBeUndefined();
    expect(getPlatformPlayer('ws://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeUndefined();
    expect(getPlatformPlayer('not a link')).toBeUndefined();
    expect(getPlatformPlayer(null)).toBeUndefined();
  });
});
