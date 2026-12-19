import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { throwOnIntlError } from '@/test-utils/intl-errors';
import messages from '../../../../../../messages/en-US.json';
import {
  chooseNativeEmbed,
  getLinkServiceName,
  getNamedNativeEmbedCard,
  getNativeEmbedCandidate,
  getShowPostLabel,
} from './nativeEmbed.utils';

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

describe('getNamedNativeEmbedCard', () => {
  it('keeps a read card with a name', () => {
    expect(getNamedNativeEmbedCard(videoFixture)).toBe(videoFixture);
  });

  it.each([
    ['no card', null],
    ['a pending card', { ...videoFixture, status: 'pending' }],
    ['a failed read', { ...videoFixture, status: 'error' }],
    ['a card without a name', { ...videoFixture, name: '  ' }],
  ])('drops %s', (_, card) => {
    expect(getNamedNativeEmbedCard(card as typeof videoFixture | null)).toBeNull();
  });

  it('leaves out a description that only repeats the name (a post)', () => {
    const card = getNamedNativeEmbedCard({ ...videoFixture, name: 'Hello', description: ' Hello ' });
    expect(card?.description).toBeNull();
    expect(card?.name).toBe('Hello');
  });
});

describe('getNativeEmbedCandidate', () => {
  // An X post Pinakes names nothing for, with Pinakes' `post`: whether its look draws it is the card's code's to tell.
  const UNNAMED_POST: TPinakesResourceDetail = {
    ...videoFixture,
    uri: 'https://x.com/alice/status/1',
    name: null,
    description: null,
    site: 'x.com',
    type: 'SocialMediaPosting',
    type_path: ['Thing', 'CreativeWork', 'SocialMediaPosting'],
    post: { network: 'x', url: 'https://x.com/alice/status/1', text: '', media: [] },
  };

  it('keeps a named card as `getNamedNativeEmbedCard` does', () => {
    const card = getNativeEmbedCandidate({ ...videoFixture, name: 'Hello', description: 'Hello' });
    expect(card?.description).toBeNull();
  });

  it('keeps a settled post without a name that carries Pinakes’ `post`', () => {
    expect(getNativeEmbedCandidate(UNNAMED_POST)).toBe(UNNAMED_POST);
  });

  it.each([
    ['without `post`', { ...UNNAMED_POST, post: null }],
    ['still being read', { ...UNNAMED_POST, status: 'pending' }],
    ['Pinakes could not reach', { ...UNNAMED_POST, status: 'unreachable' }],
    ['that is no post', { ...UNNAMED_POST, type: 'VideoObject', type_path: ['Thing', 'CreativeWork', 'VideoObject'] }],
  ])('drops a card without a name %s', (_, card) => {
    expect(getNativeEmbedCandidate(card)).toBeNull();
  });
});
