import { describe, expect, it } from 'vitest';
import {
  findTextLinks,
  formatPostCount,
  formatPostDate,
  getAuthorUrl,
  getLinkText,
  getMastodonHandle,
  getPostEntities,
  getPostMedia,
  getPostNetwork,
  splitPostText,
} from './ResourcePost.utils';

describe('getPostNetwork', () => {
  it.each([
    [{ uri: 'https://example.com/a', embed: null, post: { network: 'Bluesky' } }, 'bluesky'],
    [{ uri: 'https://example.com/a', embed: { provider: 'mastodon' } }, 'mastodon'],
    [{ uri: 'https://twitter.com/jack/status/20', embed: null }, 'x'],
    [{ uri: 'https://www.instagram.com/p/a/', embed: null }, 'instagram'],
    [{ uri: 'https://bsky.app/profile/a/post/b', embed: null }, 'bluesky'],
    [
      {
        uri: 'https://social.example/@a/1',
        embed: null,
        facts: { activitypub_id: 'https://social.example/users/a/1' },
      },
      'mastodon',
    ],
    [{ uri: 'https://www.threads.net/@a/post/1', embed: null, post: { network: 'threads' } }, 'other'],
  ])('tells %j is on %s', (card, network) => {
    expect(getPostNetwork(card as Parameters<typeof getPostNetwork>[0])).toBe(network);
  });
});

describe('getPostNetwork: a host that is a name every object has', () => {
  it.each(['constructor', '__proto__'])('keeps a post on the host `%s` on no network', (host) => {
    expect(getPostNetwork({ uri: `https://${host}/a/1`, embed: null })).toBe('other');
    expect(getPostNetwork({ uri: 'https://social.example/a/1', embed: null, site: host })).toBe('other');
  });
});

describe('post text', () => {
  it('finds the links of a text without entities, without a sentence’s end', () => {
    expect(findTextLinks('see https://a.example/x?y=1. and (http://b.example)')).toEqual([
      { start: 4, end: 27, href: 'https://a.example/x?y=1' },
      { start: 34, end: 50, href: 'http://b.example' },
    ]);
  });

  it('keeps a closing bracket the link opens and leaves out one that closes the text around it', () => {
    const wiki = 'https://en.wikipedia.org/wiki/Foo_(bar)';
    expect(findTextLinks(`read ${wiki}`)).toEqual([{ start: 5, end: 5 + wiki.length, href: wiki }]);
    // A link in brackets: the closing one is the sentence's.
    expect(findTextLinks('a page (https://a.example/x) here')).toEqual([
      { start: 8, end: 27, href: 'https://a.example/x' },
    ]);
    // Both at once: the link keeps its own, the text keeps its own.
    expect(findTextLinks(`(${wiki}).`)).toEqual([{ start: 1, end: 1 + wiki.length, href: wiki }]);
  });

  it('links only what is written with `http(s)://`: a bare host or an address is plain text', () => {
    expect(findTextLinks('visit a.example or www.b.example, mail someone@c.example, ftp://d.example/x')).toEqual([]);
  });

  it('links an address glued to what stands before it: an emoji, text without spaces, a word', () => {
    const link = 'https://a.example/x';
    // An emoji is two UTF-16 units: the link starts after both.
    expect(findTextLinks(`👉${link}`)).toEqual([{ start: 2, end: 2 + link.length, href: link }]);
    expect(findTextLinks(`详情${link}。`)).toEqual([{ start: 2, end: 2 + link.length, href: link }]);
    expect(findTextLinks(`see${link}, then`)).toEqual([{ start: 3, end: 3 + link.length, href: link }]);
    // Two with no space between them are two links, each ending where the app's parser ends it.
    expect(findTextLinks(`${link}、${link}`)).toEqual([
      { start: 0, end: link.length, href: link },
      { start: link.length + 1, end: 2 * link.length + 1, href: link },
    ]);
  });

  it('keeps a scheme inside a link as that link’s own, not a second link', () => {
    const archived = 'https://archive.example/web/2026/https://a.example/x';
    expect(findTextLinks(`read ${archived}.`)).toEqual([{ start: 5, end: 5 + archived.length, href: archived }]);
  });

  it('links no part of an address that carries a sign-in: its user is not its host', () => {
    expect(findTextLinks('https://user:pw@a.example/x')).toEqual([]);
    expect(findTextLinks('see https://user@a.example/x.')).toEqual([]);
    // What reads as a host and its port is the user and password of another host.
    expect(findTextLinks('https://a.example:8080@b.example/x')).toEqual([]);
    // A user name with a character no host holds, an encoded e-mail address first of all.
    for (const user of ['me%40mail.example', 'a,b', 'a;b', 'a&b', 'a*b', "a'b"]) {
      expect(findTextLinks(`see https://${user}:pw@a.example/x.`)).toEqual([]);
      expect(findTextLinks(`https://${user}@a.example`)).toEqual([]);
    }
    // So does a user name in another script, which no punctuation parts from the `@`.
    for (const user of ['ユーザー', 'ユー,ザー']) {
      expect(findTextLinks(`https://${user}:pw@a.example/x`)).toEqual([]);
      expect(findTextLinks(`https://${user}@a.example/x`)).toEqual([]);
    }
    // A link that runs on into an address with nothing but letters or a user name's own punctuation between
    // reads as a sign-in too, as a browser would read it.
    expect(findTextLinks('https://a.example,me@b.example')).toEqual([]);
    expect(findTextLinks('https://example.jpからinfo@example.jpへ')).toEqual([]);
    // A browser's parser takes into a user name or password what RFC 3986 does not (brackets, quotes, an emoji or
    // a symbol): the link that stops there is no link either, as the host the browser opens is the one after `@`.
    for (const part of ['🙂', '[x]', '{x}', '"x', '<x>', '`x', '|x', '^x', '★', '€']) {
      expect(findTextLinks(`https://a.example:p${part}@b.example`)).toEqual([]);
      expect(findTextLinks(`see https://a.example${part}@b.example/x.`)).toEqual([]);
    }
    // So is an address the browser's parser refuses after its `@`.
    expect(findTextLinks('https://a.example:p🙂@[b.example')).toEqual([]);
    // CJK punctuation inside a password does not end the link before it: the link already stopped at the `:`.
    expect(findTextLinks('https://a.example:p🙂、@b.example')).toEqual([]);
    // Nothing of it is a link, a second address inside it neither; the next one in the text still is.
    expect(findTextLinks('https://user:pw@a.example/?next=https://b.example/y https://c.example/z')).toEqual([
      { start: 52, end: 71, href: 'https://c.example/z' },
    ]);
  });

  it.each([
    ['公式サイト https://example.jp、お問い合わせはinfo@example.jp', 'https://example.jp'],
    ['官网 https://example.com，邮箱hello@example.com', 'https://example.com'],
    ['新作はこちら https://example.jp、@alice さんありがとう', 'https://example.jp'],
  ])('keeps a link whose text goes on without a space to an address or a mention: %s', (text, link) => {
    // The punctuation after the link ends it: the `@` further on is the text's, not a sign-in's.
    const start = text.indexOf(link);
    expect(findTextLinks(text)).toEqual([{ start, end: start + link.length, href: link }]);
  });

  it('links an ordinary link that follows a sign-in address without a space', () => {
    const text = '認証https://user:pw@a.example、詳細https://b.example/x';
    const start = text.indexOf('https://b.example/x');
    // The sign-in address ends where a link would, at the punctuation: what follows is read again.
    expect(findTextLinks(text)).toEqual([{ start, end: text.length, href: 'https://b.example/x' }]);
    // A port, and an `@` or a colon in the path or the query, are the link's own.
    for (const link of ['https://a.example:8080/x', 'https://a.example/@alice', 'https://a.example/x?u=b:c@d']) {
      expect(findTextLinks(link)).toEqual([{ start: 0, end: link.length, href: link }]);
    }
  });

  it('keeps entities that lead somewhere, in order, none overlapping, within the text (UTF-16 offsets)', () => {
    const text = '🌄 hi @a #b https://c.example';
    const entities = getPostEntities(
      {
        entities: [
          { kind: 'url', start: 12, end: 29, href: 'https://c.example' },
          { kind: 'mention', start: 6, end: 8, href: 'https://x.com/a' },
          { kind: 'mention', start: 7, end: 9, href: 'https://x.com/overlap' },
          { kind: 'hashtag', start: 9, end: 11, href: 'javascript:alert(1)' },
          { kind: 'url', start: 20, end: 99, href: 'https://too.long' },
        ],
      },
      text,
    );
    expect(entities.map((entity) => text.slice(entity.start, entity.end))).toEqual(['@a', 'https://c.example']);
    expect(splitPostText(text, entities)).toEqual([
      { text: '🌄 hi ', href: null },
      { text: '@a', href: 'https://x.com/a' },
      { text: ' #b ', href: null },
      { text: 'https://c.example', href: 'https://c.example' },
    ]);
  });

  it('drops an entity that overlaps the last one kept, not only the one before it', () => {
    const text = 'abcdefghijklmn';
    const entities = getPostEntities(
      {
        entities: [
          { kind: 'url', start: 0, end: 10, href: 'https://a.example' },
          { kind: 'url', start: 5, end: 8, href: 'https://b.example' },
          { kind: 'url', start: 9, end: 12, href: 'https://c.example' },
        ],
      },
      text,
    );
    expect(entities).toEqual([{ start: 0, end: 10, href: 'https://a.example' }]);
    expect(
      splitPostText(text, entities)
        .map((run) => run.text)
        .join(''),
    ).toBe(text);
  });
});

describe('getPostMedia', () => {
  it('serves every still from the app’s image route, plays only http(s) files, drops unknown kinds', () => {
    const media = getPostMedia('https://x.com/a/status/1', {
      media: [
        { kind: 'photo', url: 'https://pbs.twimg.com/a.jpg', width: 10, height: 0 },
        {
          kind: 'video',
          url: 'https://pbs.twimg.com/v.jpg',
          poster: 'https://pbs.twimg.com/p.jpg',
          video_url: 'ftp://v',
        },
        { kind: 'audio', url: 'https://a.example/a.mp3' },
        { kind: 'photo', url: 'javascript:alert(1)' },
      ],
    });
    expect(media).toEqual([
      {
        kind: 'photo',
        src: '/api/image?uri=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1&src=https%3A%2F%2Fpbs.twimg.com%2Fa.jpg',
        width: 10,
        height: null,
        alt: null,
        videoUrl: null,
      },
      {
        kind: 'video',
        src: '/api/image?uri=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1&src=https%3A%2F%2Fpbs.twimg.com%2Fp.jpg',
        width: null,
        height: null,
        alt: null,
        still: 'https://pbs.twimg.com/p.jpg',
        videoUrl: null,
      },
    ]);
  });
});

describe('formatPostDate', () => {
  const at = '2026-11-09T16:33:00.000Z';
  it('writes the date as each network’s embed does', () => {
    expect(formatPostDate(at, 'time', 'en-US', 'UTC')).toBe('4:33 PM · Nov 9, 2026');
    expect(formatPostDate(at, 'day', 'en-US', 'UTC')).toBe('Nov 9, 2026');
    expect(formatPostDate(at, 'full', 'en-US', 'UTC')).toBe('Nov 9, 2026, 04:33 PM');
  });

  it('writes a day alone when there is no time, and nothing for no date', () => {
    expect(formatPostDate('2026-11-09', 'time', 'en-US', 'America/Los_Angeles')).toBe('Nov 9, 2026');
    expect(formatPostDate('not a date', 'time', 'en-US')).toBeNull();
    expect(formatPostDate(null, 'day', 'en-US')).toBeNull();
  });
});

describe('counts, pictures and profiles', () => {
  it('writes counts short', () => {
    expect([108, 3615, 53000, 1_200_000].map((n) => formatPostCount(n, 'other', 'en-US'))).toEqual([
      '108',
      '3.6K',
      '53K',
      '1.2M',
    ]);
    // X rounds down, a decimal only under 10K; Mastodon rounds down to one decimal.
    expect([108, 3489, 53149, 1_290_000].map((n) => formatPostCount(n, 'x', 'en-US'))).toEqual([
      '108',
      '3.4K',
      '53K',
      '1.2M',
    ]);
    expect(formatPostCount(1152, 'mastodon', 'en-US')).toBe('1.1K');
  });

  it('shows a link as the networks do: no scheme nor www., cut past X’s 23 characters or 30 elsewhere', () => {
    expect(getLinkText('https://go.nasa.gov/astro2026', 'x')).toBe('go.nasa.gov/astro2026');
    expect(getLinkText('https://www.github.com/pubky/pubky-app/pull/3271', 'x')).toBe('github.com/pubky/pubky-…');
    expect(getLinkText('https://www.github.com/pubky/pubky-app/pull/3271', 'mastodon')).toBe(
      'github.com/pubky/pubky-app/pul…',
    );
    expect(getLinkText('#alps', 'instagram')).toBe('#alps');
  });

  it('links the author’s profile: their own link, else the network’s address for the handle', () => {
    expect(getAuthorUrl('x', 'jack')).toBe('https://x.com/jack');
    expect(getAuthorUrl('bluesky', 'bsky.app')).toBe('https://bsky.app/profile/bsky.app');
    expect(getAuthorUrl('instagram', 'nasa')).toBe('https://www.instagram.com/nasa/');
    expect(getAuthorUrl('mastodon', 'Gargron', null, 'https://mastodon.social/@Gargron/1')).toBe(
      'https://mastodon.social/@Gargron',
    );
    expect(getAuthorUrl('mastodon', 'a@other.example', null, 'https://mastodon.social/@a/1')).toBe(
      'https://other.example/@a',
    );
    expect(getAuthorUrl('mastodon', 'a@not a host', null, 'https://mastodon.social/@a/1')).toBeNull();
    expect(getAuthorUrl('x', 'jack', 'https://x.com/Jack')).toBe('https://x.com/Jack');
    expect(getAuthorUrl('other', 'jack')).toBeNull();
  });
});

describe('Bluesky videos and Mastodon handles (Pinakes’ contract notes 3 and 4)', () => {
  it('plays no HLS playlist in the app’s player: the press shows the network’s own post', () => {
    const [video] = getPostMedia('https://bsky.app/profile/a/post/b', {
      media: [
        {
          kind: 'video',
          url: 'https://video.bsky.app/a/thumbnail.jpg',
          poster: 'https://video.bsky.app/a/thumbnail.jpg',
          video_url: 'https://video.bsky.app/a/playlist.m3u8',
          video_type: 'application/x-mpegURL',
        },
      ],
    });
    expect(video).toMatchObject({ kind: 'video', videoUrl: null });
    expect(video.src).toMatch(/^\/api\/image\?/);
  });

  it('reads a Mastodon handle with its server: shown alone on the post’s server, its profile there', () => {
    expect(getMastodonHandle('Gargron@mastodon.social', 'https://mastodon.social/@Gargron/1')).toBe('Gargron');
    expect(getMastodonHandle('someone@other.example', 'https://mastodon.social/@someone@other.example/1')).toBe(
      'someone@other.example',
    );
    expect(
      getAuthorUrl('mastodon', 'Gargron@mastodon.social', null, 'https://mastodon.social/users/Gargron/statuses/1'),
    ).toBe('https://mastodon.social/@Gargron');
    expect(getAuthorUrl('mastodon', 'Gargron', null, 'https://mastodon.social/users/Gargron/statuses/1')).toBe(
      'https://mastodon.social/@Gargron',
    );
  });
});
