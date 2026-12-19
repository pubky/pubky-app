import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import { throwOnIntlError } from '@/test-utils/intl-errors';
import messages from '../../../../../../messages/en-US.json';
import { chooseNativeEmbed, getLinkServiceName, getNativeEmbedCard, getShowPostLabel } from './nativeEmbed.utils';

const ui = createTranslator({
  locale: 'en-US',
  timeZone: 'UTC',
  messages: messages as Record<string, unknown>,
  namespace: 'NativeEmbed',
  onError: throwOnIntlError,
});

describe('getShowPostLabel', () => {
  it('names the site it is given to show or close the post', () => {
    expect(getShowPostLabel('x.com', false, false, ui)).toBe('Show on x.com');
    expect(getShowPostLabel('x.com', true, false, ui)).toBe('Close the x.com post');
    expect(getShowPostLabel('X', false, false, ui)).toBe('Show on X');
  });

  it('plays or closes a video', () => {
    expect(getShowPostLabel('YouTube', false, true, ui)).toBe('Play on YouTube');
    expect(getShowPostLabel('YouTube', true, true, ui)).toBe('Close the YouTube video');
  });
});

describe('getLinkServiceName', () => {
  it('names a link by its host without `www.`, never by the username or password it carries', () => {
    expect(getLinkServiceName('https://alice:secret@x.com/jack/status/20')).toBe('x.com');
    expect(getLinkServiceName('https://alice:secret@www.youtube.com:8443/watch?v=dQw4w9WgXcQ')).toBe('youtube.com');
    expect(getLinkServiceName('https://www.com/a')).toBe('www.com');
  });

  it('keeps a value with no host as written', () => {
    expect(getLinkServiceName('at://did:plc:ab/app.bsky.feed.post/1')).toBe('at://did:plc:ab/app.bsky.feed.post/1');
    expect(getLinkServiceName('isbn:9780141439518')).toBe('isbn:9780141439518');
    expect(getLinkServiceName('not a link')).toBe('not a link');
  });
});

describe('chooseNativeEmbed', () => {
  it.each([
    [{ hasCard: true }, 'card'],
    [{ hasCard: false }, 'embed'],
    [{ hasCard: true, embedFailed: true }, 'card'],
    [{ hasCard: false, embedFailed: true }, 'embed'],
    [{ hasCard: true, engaged: true }, 'embed'],
    [{ hasCard: true, embedFailed: true, engaged: true }, 'card'],
  ] as const)('%o -> %s', (input, expected) => {
    expect(chooseNativeEmbed(input)).toBe(expected);
  });
});

describe('getNativeEmbedCard', () => {
  it('keeps a read card with a name', () => {
    expect(getNativeEmbedCard(videoFixture)).toBe(videoFixture);
  });

  it.each([
    ['no card', null],
    ['a pending card', { ...videoFixture, status: 'pending' }],
    ['a failed read', { ...videoFixture, status: 'error' }],
    ['a card without a name', { ...videoFixture, name: '  ' }],
  ])('drops %s', (_, card) => {
    expect(getNativeEmbedCard(card as typeof videoFixture | null)).toBeNull();
  });

  it('leaves out a description that only repeats the name (a post)', () => {
    const card = getNativeEmbedCard({ ...videoFixture, name: 'Hello', description: ' Hello ' });
    expect(card?.description).toBeNull();
    expect(card?.name).toBe('Hello');
  });
});
