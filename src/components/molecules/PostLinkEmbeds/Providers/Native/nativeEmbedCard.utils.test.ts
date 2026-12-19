import { describe, expect, it } from 'vitest';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { getNativeEmbedCard } from './nativeEmbedCard.utils';

describe('getNativeEmbedCard', () => {
  it('keeps a read card with a name, its description left out when it only repeats the name', () => {
    expect(getNativeEmbedCard(videoFixture)).toBe(videoFixture);
    expect(getNativeEmbedCard({ ...videoFixture, name: 'Hello', description: ' Hello ' })?.description).toBeNull();
  });

  it.each([
    ['no card', null],
    ['a pending card', { ...videoFixture, status: 'pending' }],
    ['a card without a name', { ...videoFixture, name: '  ' }],
  ])('drops %s', (_, card) => {
    expect(getNativeEmbedCard(card as typeof videoFixture | null)).toBeNull();
  });

  // An X post Pinakes names nothing for: a quote with no comment, which its network's look draws.
  const UNNAMED_POST: TPinakesResourceDetail = {
    ...videoFixture,
    uri: 'https://x.com/alice/status/1',
    name: null,
    description: null,
    site: 'x.com',
    type: 'SocialMediaPosting',
    type_path: ['Thing', 'CreativeWork', 'SocialMediaPosting'],
    post: {
      network: 'x',
      url: 'https://x.com/alice/status/1',
      author: { name: 'Alice Example', handle: 'alice' },
      text: '',
      media: [],
      quoted: { network: 'x', author: { name: 'Bob Example', handle: 'bob' }, text: 'Quote text' },
    },
  };

  it('keeps a settled card without a name whose post its network’s look draws', () => {
    expect(getNativeEmbedCard(UNNAMED_POST)).toBe(UNNAMED_POST);
  });

  it.each([
    ['a post with nothing to draw', { ...UNNAMED_POST, post: { ...UNNAMED_POST.post, network: 'x', quoted: null } }],
    [
      'a post on a network with no look',
      {
        ...UNNAMED_POST,
        uri: 'https://www.threads.net/@alice/post/1',
        site: 'threads.net',
        post: { ...UNNAMED_POST.post, network: 'threads', url: 'https://www.threads.net/@alice/post/1' },
      },
    ],
    ['a pending post', { ...UNNAMED_POST, status: 'pending' }],
  ])('drops a card without a name for %s', (_, card) => {
    expect(getNativeEmbedCard(card)).toBeNull();
  });
});
