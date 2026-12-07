import { describe, expect, it } from 'vitest';
import type { Pubky } from '@/models/models.types';
import {
  advanceCursor,
  buildAuthorCollectionsStreamId,
  buildCollectionItemsStreamId,
  buildContentSearchStreamId,
  buildDiscoverCollectionsStreamId,
  buildPostCollectionsStreamId,
  buildPostReplyStreamId,
  buildSortedAuthorStreamId,
  buildWotDomainStreamId,
  getPostStreamKind,
  getPostStreamTagFilters,
  getStreamDependencyScopes,
  isAuthorScopedContentSearchStream,
  isAuthorStreamSkippingMuteFilter,
  isBookmarkStream,
  isCollectionItemsStream,
  isContentSearchStream,
  isDeletedRetainingStream,
  isPostCollectionsStream,
  isSkipPaginatedStream,
  isViewerExcludedWotStream,
  isWotDomainStream,
  parseContentSearchStreamId,
  PostStreamTypes,
} from '@/models/stream/post/postStream.types';
import { StreamSorting } from '@/services/nexus/nexus.types';
import { StreamKind, StreamSource } from '@/services/nexus/stream/posts/postStream.types';
import { breakDownStreamId } from '@/services/nexus/stream/posts/postStream.utils';
import { POST_STREAM_GRAMMAR_FIXTURES } from '@/test/fixtures/stream/postStreamIds';

const TEST_PUBKY = 'erztyis9oiaho93ckucetcf5xnxacecqwhbst5hnd7mmkf69dhby' as Pubky;
const TEST_POST_ID = 'post-pubky-id';

describe('post-stream id builders', () => {
  describe('buildContentSearchStreamId', () => {
    it('never carries locked, because Nexus text search cannot filter by lock', () => {
      // @ts-expect-error A content-search stream has no locked kind.
      const streamId = buildContentSearchStreamId('bitcoin', 'locked');

      expect(parseContentSearchStreamId(streamId)).toBeNull();
      expect(parseContentSearchStreamId(`${streamId}:reach:wot`)).toBeNull();
      expect(getPostStreamKind(streamId)).toBeUndefined();
    });

    it.each(['following', 'friends', 'wot'] as const)(
      'keeps %s search separate from All and profile search',
      (reach) => {
        const streamId = buildContentSearchStreamId('bitcoin: wallets 🔥', 'all', { type: 'reach', reach });

        expect(streamId).toBe(`content_search:q~bitcoin%3A%20wallets%20%F0%9F%94%A5:all:reach:${reach}`);
        expect(parseContentSearchStreamId(streamId)).toEqual({ query: 'bitcoin: wallets 🔥', kind: 'all', reach });
        expect(isSkipPaginatedStream(streamId)).toBe(true);
        expect(isAuthorScopedContentSearchStream(streamId)).toBe(false);
        expect(isAuthorStreamSkippingMuteFilter(streamId)).toBe(false);
        expect(getPostStreamKind(streamId)).toBe('all');
      },
    );

    it('round-trips queries with spaces and punctuation without changing their kind', () => {
      const streamId = buildContentSearchStreamId('bitcoin: wallets & privacy', StreamKind.COLLECTION);

      expect(streamId).toBe('content_search:q~bitcoin%3A%20wallets%20%26%20privacy:collection');
      expect(isContentSearchStream(streamId)).toBe(true);
      expect(parseContentSearchStreamId(streamId)).toEqual({
        query: 'bitcoin: wallets & privacy',
        kind: StreamKind.COLLECTION,
      });
    });

    it('shields reserved-word queries from every segment-based stream classifier', () => {
      for (const reservedQuery of ['bookmarks', 'author', 'wot', 'wot_domain']) {
        const streamId = buildContentSearchStreamId(reservedQuery);

        expect(isBookmarkStream(streamId)).toBe(false);
        expect(isDeletedRetainingStream(streamId)).toBe(false);
        expect(isAuthorStreamSkippingMuteFilter(streamId)).toBe(false);
        expect(isWotDomainStream(streamId)).toBe(false);
      }
    });

    it('round-trips queries whose text collides with the id syntax', () => {
      const queries = [
        'key:value colons',
        '50% off',
        'ビットコイン 🔥',
        'inner   whitespace runs',
        'q~literal marker prefix',
      ];
      for (const query of queries) {
        expect(parseContentSearchStreamId(buildContentSearchStreamId(query))).toEqual({ query, kind: 'all' });
        expect(parseContentSearchStreamId(buildContentSearchStreamId(query, StreamKind.COLLECTION))).toEqual({
          query,
          kind: StreamKind.COLLECTION,
        });
      }
    });

    it('maps differently-cased queries to one id so they share a stream cache', () => {
      expect(buildContentSearchStreamId('Bitcoin Wallets')).toBe(buildContentSearchStreamId('bitcoin wallets'));
      expect(buildContentSearchStreamId('BITCOIN', StreamKind.COLLECTION, { type: 'author', author: TEST_PUBKY })).toBe(
        buildContentSearchStreamId('bitcoin', StreamKind.COLLECTION, { type: 'author', author: TEST_PUBKY }),
      );
      expect(buildContentSearchStreamId('Bitcoin Wallets')).toBe('content_search:q~bitcoin%20wallets:all');
      expect(parseContentSearchStreamId(buildContentSearchStreamId('Bitcoin Wallets'))?.query).toBe('bitcoin wallets');
    });

    it.each(['following', 'friends', 'wot'] as const)(
      'shares differently-cased queries within %s reach without dropping the scope',
      (reach) => {
        const streamId = buildContentSearchStreamId('Bitcoin Wallets', StreamKind.COLLECTION, { type: 'reach', reach });

        expect(streamId).toBe(
          buildContentSearchStreamId('bitcoin wallets', StreamKind.COLLECTION, { type: 'reach', reach }),
        );
        expect(parseContentSearchStreamId(streamId)).toEqual({
          query: 'bitcoin wallets',
          kind: StreamKind.COLLECTION,
          reach,
        });
      },
    );

    it('round-trips author-scoped ids (profile "Filter posts") preserving the q~ marker', () => {
      const streamId = buildContentSearchStreamId('bitcoin: wallets & privacy', StreamKind.COLLECTION, {
        type: 'author',
        author: TEST_PUBKY,
      });

      expect(streamId).toBe(`content_search:q~bitcoin%3A%20wallets%20%26%20privacy:collection:${TEST_PUBKY}`);
      expect(isContentSearchStream(streamId)).toBe(true);
      expect(isAuthorScopedContentSearchStream(streamId)).toBe(true);
      expect(parseContentSearchStreamId(streamId)).toEqual({
        query: 'bitcoin: wallets & privacy',
        kind: StreamKind.COLLECTION,
        author: TEST_PUBKY,
      });
    });

    it('keeps unscoped ids unscoped and colon-carrying queries out of the author segment', () => {
      const unscoped = buildContentSearchStreamId('key:value colons');
      expect(isAuthorScopedContentSearchStream(unscoped)).toBe(false);
      expect(parseContentSearchStreamId(unscoped)).toEqual({ query: 'key:value colons', kind: 'all' });

      // The encoded query can never leak a ':' that would shift the author segment.
      const scoped = buildContentSearchStreamId('key:value colons', 'all', { type: 'author', author: TEST_PUBKY });
      expect(parseContentSearchStreamId(scoped)).toEqual({
        query: 'key:value colons',
        kind: 'all',
        author: TEST_PUBKY,
      });
    });

    it('rejects malformed content-search ids without throwing', () => {
      // Old-format id from before the q~ marker existed.
      expect(parseContentSearchStreamId('content_search:bitcoin:all')).toBeNull();
      // Undecodable percent-encoding.
      expect(parseContentSearchStreamId('content_search:q~%:all')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:not-a-kind')).toBeNull();
      // Anything past the author segment is malformed.
      expect(parseContentSearchStreamId(`content_search:q~bitcoin:all:${TEST_PUBKY}:extra`)).toBeNull();
      // A trailing ':' (empty author segment) is malformed, not an unscoped search.
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach:')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach:all')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach:bogus')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach:followers')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~bitcoin:all:reach:friends:extra')).toBeNull();
      expect(parseContentSearchStreamId('content_search:q~:all')).toBeNull();
      expect(isAuthorScopedContentSearchStream('content_search:q~bitcoin:all:')).toBe(false);
    });

    it('keeps isContentSearchStream prefix-based so malformed family ids stay skip-paginated', () => {
      expect(isContentSearchStream('content_search:bitcoin:all')).toBe(true);
      expect(isContentSearchStream('content_search:q~%:all')).toBe(true);
      expect(isContentSearchStream('content_search:q~bitcoin:not-a-kind')).toBe(true);
      expect(isContentSearchStream(`content_search:q~bitcoin:all:${TEST_PUBKY}:extra`)).toBe(true);
      expect(isContentSearchStream('content_search:q~:all')).toBe(true);
      expect(isContentSearchStream('timeline:all:all')).toBe(false);
    });

    it('skips the mute filter only for author-scoped content searches (profile timeline stance)', () => {
      expect(
        isAuthorStreamSkippingMuteFilter(
          buildContentSearchStreamId('bitcoin', 'all', { type: 'author', author: TEST_PUBKY }),
        ),
      ).toBe(true);
      expect(isAuthorStreamSkippingMuteFilter(buildContentSearchStreamId('bitcoin'))).toBe(false);
    });
  });

  describe('buildPostReplyStreamId', () => {
    it('produces post_replies:<compositeId>', () => {
      expect(buildPostReplyStreamId(`${TEST_PUBKY}:${TEST_POST_ID}`)).toBe(
        `${StreamSource.REPLIES}:${TEST_PUBKY}:${TEST_POST_ID}`,
      );
    });
  });

  describe('buildWotDomainStreamId', () => {
    it('produces a canonical wot_domain stream id', () => {
      expect(buildWotDomainStreamId(StreamSorting.TIMELINE, 1, 'all', ['dev', 'bitcoin'])).toBe(
        'timeline:wot_domain:1:all:bitcoin,dev',
      );
    });

    it('supports emoji profile tags and content-specific kind', () => {
      expect(buildWotDomainStreamId(StreamSorting.ENGAGEMENT, 2, StreamKind.IMAGE, ['🔥'])).toBe(
        'total_engagement:wot_domain:2:image:🔥',
      );
    });

    it('supports the depth-0 (Me/observer-only) trust set', () => {
      expect(buildWotDomainStreamId(StreamSorting.TIMELINE, 0, 'all', ['dev', 'bitcoin'])).toBe(
        'timeline:wot_domain:0:all:bitcoin,dev',
      );
    });

    it('keeps profile tags canonical while preserving post-tag order in the sixth segment', () => {
      expect(
        buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['developer', 'bitcoiner'], ['second', 'first']),
      ).toBe('timeline:wot_domain:2:all:bitcoiner,developer:second,first');
    });

    it('round-trips through breakDownStreamId as named fields', () => {
      const streamId = buildWotDomainStreamId(StreamSorting.TIMELINE, 2, StreamKind.COLLECTION, ['bitcoin']);
      expect(breakDownStreamId(streamId)).toEqual({
        sorting: StreamSorting.TIMELINE,
        invokeEndpoint: StreamSource.WOT_DOMAIN,
        kind: StreamKind.COLLECTION,
        wotDepth: 2,
        domainTags: 'bitcoin',
      });
    });

    it('identifies wot_domain stream ids', () => {
      expect(isWotDomainStream('timeline:wot_domain:1:all:bitcoin')).toBe(true);
      expect(isWotDomainStream('timeline:wot:all')).toBe(false);
    });
  });

  describe('buildSortedAuthorStreamId', () => {
    it('includes sorting and optional post tags in custom Me identity', () => {
      expect(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'all')).toBe(
        `timeline:author:${TEST_PUBKY}:all`,
      );
      expect(buildSortedAuthorStreamId(StreamSorting.ENGAGEMENT, TEST_PUBKY, StreamKind.IMAGE, ['photo'])).toBe(
        `total_engagement:author:${TEST_PUBKY}:image:photo`,
      );
    });
  });

  describe('buildAuthorCollectionsStreamId (My Collections)', () => {
    it('produces <pubky>:author:collection', () => {
      expect(buildAuthorCollectionsStreamId(TEST_PUBKY)).toBe(`${TEST_PUBKY}:author:collection`);
    });

    it('round-trips through breakDownStreamId as named fields', () => {
      const streamId = buildAuthorCollectionsStreamId(TEST_PUBKY);
      expect(breakDownStreamId(streamId)).toEqual({
        sorting: TEST_PUBKY,
        invokeEndpoint: StreamSource.AUTHOR,
        kind: StreamKind.COLLECTION,
      });
    });
  });

  describe('the bookmarks stream (Followed Collections walks it too)', () => {
    it('is the one bookmark stream, and keeps deleted posts for their placeholders', () => {
      expect(isBookmarkStream(PostStreamTypes.TIMELINE_BOOKMARKS_ALL)).toBe(true);
      expect(isDeletedRetainingStream(PostStreamTypes.TIMELINE_BOOKMARKS_ALL)).toBe(true);
      expect(isBookmarkStream('timeline:all:collection')).toBe(false);
      expect(isDeletedRetainingStream('timeline:all:collection')).toBe(false);
    });

    it('is matched by its exact id, so a Tagged-as feed whose only domain tag is "bookmarks" is not it', () => {
      const singlePostTag = buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['bookmarks'], ['rust']);
      const twoPostTags = buildWotDomainStreamId(StreamSorting.TIMELINE, 0, 'all', ['bookmarks'], ['a', 'b']);
      expect(singlePostTag).toBe('timeline:wot_domain:2:all:bookmarks:rust');
      expect(twoPostTags).toBe('timeline:wot_domain:0:all:bookmarks:a,b');

      for (const streamId of [singlePostTag, twoPostTags]) {
        expect(isBookmarkStream(streamId)).toBe(false);
        expect(isDeletedRetainingStream(streamId)).toBe(false);
      }
      expect(isBookmarkStream(PostStreamTypes.TIMELINE_BOOKMARKS_ALL)).toBe(true);
    });
  });

  describe('buildDiscoverCollectionsStreamId (Discover Collections)', () => {
    it('produces the static total_engagement:all:collection id', () => {
      expect(buildDiscoverCollectionsStreamId()).toBe('total_engagement:all:collection');
    });

    it('round-trips through breakDownStreamId as named fields', () => {
      const streamId = buildDiscoverCollectionsStreamId();
      expect(breakDownStreamId(streamId)).toEqual({
        sorting: StreamSorting.ENGAGEMENT,
        invokeEndpoint: StreamSource.ALL,
        kind: StreamKind.COLLECTION,
      });
    });
  });

  describe('buildCollectionItemsStreamId (single-collection items)', () => {
    it('produces collection:<authorPubky>:<postId>', () => {
      expect(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID)).toBe(
        `${StreamSource.COLLECTION}:${TEST_PUBKY}:${TEST_POST_ID}`,
      );
    });

    it('round-trips through breakDownStreamId as named fields', () => {
      const streamId = buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID);
      expect(breakDownStreamId(streamId)).toEqual({
        sorting: TEST_PUBKY,
        invokeEndpoint: StreamSource.COLLECTION,
        kind: TEST_POST_ID,
      });
    });
  });

  describe('buildPostCollectionsStreamId (collections containing a post)', () => {
    it('produces post_collections:<authorPubky>:<postId>', () => {
      expect(buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID)).toBe(
        `${StreamSource.POST_COLLECTIONS}:${TEST_PUBKY}:${TEST_POST_ID}`,
      );
    });

    it('round-trips through breakDownStreamId as named fields', () => {
      const streamId = buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID);
      expect(breakDownStreamId(streamId)).toEqual({
        sorting: TEST_PUBKY,
        invokeEndpoint: StreamSource.POST_COLLECTIONS,
        kind: TEST_POST_ID,
      });
    });

    it('encodes no kind: the third segment is the anchored post id', () => {
      expect(getPostStreamKind(buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID))).toBeUndefined();
    });
  });
});

describe('isSkipPaginatedStream', () => {
  it('returns true for relevance-ordered content-search streams', () => {
    expect(isSkipPaginatedStream(buildContentSearchStreamId('bitcoin wallets'))).toBe(true);
    expect(
      isSkipPaginatedStream(
        buildContentSearchStreamId('bitcoin wallets', 'all', { type: 'author', author: TEST_PUBKY }),
      ),
    ).toBe(true);
  });

  it('returns true for engagement streams (no stable score cursor)', () => {
    expect(isSkipPaginatedStream(buildDiscoverCollectionsStreamId())).toBe(true);
    expect(isSkipPaginatedStream('total_engagement:all:all')).toBe(true);
    expect(isSkipPaginatedStream(buildSortedAuthorStreamId(StreamSorting.ENGAGEMENT, TEST_PUBKY, 'all'))).toBe(true);
  });

  it('returns true for single-collection item streams (index-ordered)', () => {
    expect(isSkipPaginatedStream(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(true);
  });

  it('returns true for post-collections streams (graph-served, skip/limit paginated)', () => {
    expect(isSkipPaginatedStream(buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(true);
  });

  it('returns false for timeline / author / bookmarks streams (timestamp-paginated)', () => {
    expect(isSkipPaginatedStream('timeline:all:all')).toBe(false);
    expect(isSkipPaginatedStream(PostStreamTypes.TIMELINE_BOOKMARKS_ALL)).toBe(false);
    expect(isSkipPaginatedStream(buildAuthorCollectionsStreamId(TEST_PUBKY))).toBe(false);
    expect(isSkipPaginatedStream(`${TEST_PUBKY}:author`)).toBe(false);
  });
});

describe('isCollectionItemsStream', () => {
  it('returns true only for single-collection item streams', () => {
    expect(isCollectionItemsStream(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(true);
    expect(isCollectionItemsStream(buildAuthorCollectionsStreamId(TEST_PUBKY))).toBe(false);
    expect(isCollectionItemsStream(PostStreamTypes.TIMELINE_BOOKMARKS_ALL)).toBe(false);
    // `post_collections:` must not read as the `collection:` prefix.
    expect(isCollectionItemsStream(buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(false);
  });
});

describe('isPostCollectionsStream', () => {
  it('returns true only for collections-containing-a-post streams', () => {
    expect(isPostCollectionsStream(buildPostCollectionsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(true);
    expect(isPostCollectionsStream(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(false);
    expect(isPostCollectionsStream(buildAuthorCollectionsStreamId(TEST_PUBKY))).toBe(false);
    expect(isPostCollectionsStream('timeline:all:collection')).toBe(false);
  });
});

describe('isViewerExcludedWotStream', () => {
  it('returns true for wot_domain (Tagged as) streams', () => {
    expect(isViewerExcludedWotStream(buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['bitcoin']))).toBe(true);
  });

  it('returns false for streams that carry the viewer own posts', () => {
    // My network always includes the viewer's own posts (#2733)
    expect(isViewerExcludedWotStream('timeline:wot:all')).toBe(false);
    expect(isViewerExcludedWotStream('timeline:all:all')).toBe(false);
    expect(isViewerExcludedWotStream('timeline:following:all')).toBe(false);
    expect(isViewerExcludedWotStream('timeline:friends:short')).toBe(false);
    expect(isViewerExcludedWotStream(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'all'))).toBe(false);
    expect(isViewerExcludedWotStream(`author:${TEST_PUBKY}`)).toBe(false);
  });
});

describe('getPostStreamKind', () => {
  it('extracts the kind from content-search streams', () => {
    expect(getPostStreamKind(buildContentSearchStreamId('bitcoin', StreamKind.COLLECTION))).toBe(StreamKind.COLLECTION);
    expect(getPostStreamKind(buildContentSearchStreamId('bitcoin'))).toBe('all');
    expect(
      getPostStreamKind(
        buildContentSearchStreamId('bitcoin', StreamKind.COLLECTION, { type: 'author', author: TEST_PUBKY }),
      ),
    ).toBe(StreamKind.COLLECTION);
  });

  it('extracts the kind from sorting-first stream ids', () => {
    expect(getPostStreamKind('timeline:all:all')).toBe('all');
    expect(getPostStreamKind('timeline:following:short')).toBe(StreamKind.SHORT);
    expect(getPostStreamKind('total_engagement:friends:image')).toBe(StreamKind.IMAGE);
    expect(getPostStreamKind('timeline:wot:short')).toBe(StreamKind.SHORT);
    expect(getPostStreamKind('timeline:following:collection')).toBe(StreamKind.COLLECTION);
  });

  it('extracts the locked segment from every stream shape that has a kind', () => {
    expect(getPostStreamKind('timeline:all:locked')).toBe('locked');
    expect(getPostStreamKind('timeline:all:locked:bitcoin')).toBe('locked');
    expect(getPostStreamKind(buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'locked', ['bitcoin']))).toBe('locked');
    expect(getPostStreamKind(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'locked'))).toBe('locked');
  });

  it('extracts the kind from 4-segment tag stream ids', () => {
    expect(getPostStreamKind('timeline:all:image:bitcoin')).toBe(StreamKind.IMAGE);
    expect(getPostStreamKind('timeline:all:all:bitcoin,dev')).toBe('all');
  });

  it('extracts the kind from wot_domain stream ids', () => {
    expect(getPostStreamKind(buildWotDomainStreamId(StreamSorting.TIMELINE, 2, StreamKind.IMAGE, ['bitcoin']))).toBe(
      StreamKind.IMAGE,
    );
    expect(getPostStreamKind('timeline:wot_domain:2:collection:bitcoin')).toBe(StreamKind.COLLECTION);
    expect(getPostStreamKind('total_engagement:wot_domain:1:all:🔥')).toBe('all');
    expect(getPostStreamKind('timeline:wot_domain:0:short:dev')).toBe(StreamKind.SHORT);
    // #2190 shape with a trailing post-tags segment keeps the kind at index 3.
    expect(getPostStreamKind('timeline:wot_domain:2:image:bitcoin:dev')).toBe(StreamKind.IMAGE);
  });

  it('extracts the kind from author-kind stream ids', () => {
    expect(getPostStreamKind(`${TEST_PUBKY}:author:image`)).toBe(StreamKind.IMAGE);
    expect(getPostStreamKind(buildAuthorCollectionsStreamId(TEST_PUBKY))).toBe(StreamKind.COLLECTION);
  });

  it('extracts the kind from sorted-author stream ids (#2190 shape)', () => {
    expect(getPostStreamKind(`timeline:author:${TEST_PUBKY}:image`)).toBe(StreamKind.IMAGE);
    expect(getPostStreamKind(`total_engagement:author:${TEST_PUBKY}:all:bitcoin`)).toBe('all');
  });

  it('returns undefined for stream ids that encode no kind', () => {
    expect(getPostStreamKind(`author:${TEST_PUBKY}`)).toBeUndefined();
    expect(getPostStreamKind(`author_replies:${TEST_PUBKY}`)).toBeUndefined();
    expect(getPostStreamKind(buildPostReplyStreamId(`${TEST_PUBKY}:${TEST_POST_ID}`))).toBeUndefined();
    expect(getPostStreamKind(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID))).toBeUndefined();
  });

  it('returns undefined for invalid kind segments', () => {
    expect(getPostStreamKind('timeline:wot_domain:2:not-a-kind:bitcoin')).toBeUndefined();
    expect(getPostStreamKind('timeline:all:not-a-kind')).toBeUndefined();
  });
});

describe('getPostStreamTagFilters', () => {
  const NONE = { tags: [], domainTags: [] };

  it('returns the post-tag filter of reach and sorted-author streams', () => {
    expect(getPostStreamTagFilters('timeline:wot:all:bitcoin')).toEqual({ tags: ['bitcoin'], domainTags: [] });
    expect(getPostStreamTagFilters('total_engagement:following:image:bitcoin,nostr')).toEqual({
      tags: ['bitcoin', 'nostr'],
      domainTags: [],
    });
    expect(
      getPostStreamTagFilters(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'all', ['dev'])),
    ).toEqual({ tags: ['dev'], domainTags: [] });
  });

  it('keeps the profile tags of a Tagged as stream apart from its post tags', () => {
    expect(
      getPostStreamTagFilters(buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['builder'], ['rust'])),
    ).toEqual({ tags: ['rust'], domainTags: ['builder'] });
    expect(getPostStreamTagFilters(buildWotDomainStreamId(StreamSorting.TIMELINE, 2, 'all', ['builder']))).toEqual({
      tags: [],
      domainTags: ['builder'],
    });
  });

  it('reads the fourth segment of pubky-first author and post-anchored streams', () => {
    expect(getPostStreamTagFilters(`${TEST_PUBKY}:author:image:bitcoin`)).toEqual({
      tags: ['bitcoin'],
      domainTags: [],
    });
    expect(getPostStreamTagFilters(`${buildPostReplyStreamId(`${TEST_PUBKY}:POST1`)}:bitcoin,nostr`)).toEqual({
      tags: ['bitcoin', 'nostr'],
      domainTags: [],
    });
  });

  it('returns nothing for streams without a tag filter', () => {
    expect(getPostStreamTagFilters('timeline:wot:all')).toEqual(NONE);
    expect(getPostStreamTagFilters('timeline:all:all:')).toEqual(NONE);
    expect(getPostStreamTagFilters(PostStreamTypes.TIMELINE_ALL_ALL)).toEqual(NONE);
    expect(getPostStreamTagFilters(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'all'))).toEqual(NONE);
    expect(getPostStreamTagFilters(`author:${TEST_PUBKY}`)).toEqual(NONE);
    expect(getPostStreamTagFilters(buildPostReplyStreamId(`${TEST_PUBKY}:POST1`))).toEqual(NONE);
    expect(getPostStreamTagFilters(buildContentSearchStreamId('bitcoin'))).toEqual(NONE);
  });

  it('keeps only the tags Nexus applies, each segment limited on its own', () => {
    expect(getPostStreamTagFilters('timeline:all:all:a,b,c,d,e,f').tags).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(getPostStreamTagFilters('timeline:wot_domain:2:all:a,b,c,d,e,f:g,h,i,j,k,l')).toEqual({
      tags: ['g', 'h', 'i', 'j', 'k'],
      domainTags: ['a', 'b', 'c', 'd', 'e'],
    });
  });

  it('keeps an empty label inside the limit, as the Nexus request does', () => {
    expect(getPostStreamTagFilters('timeline:all:all:a,,b').tags).toEqual(['a', '', 'b']);
  });
});

describe('getStreamDependencyScopes', () => {
  it.each(POST_STREAM_GRAMMAR_FIXTURES)('classifies $streamId', ({ streamId, scopes }) => {
    expect(getStreamDependencyScopes(streamId)).toEqual(new Set(scopes));
  });

  it.each([
    'recent:following:all',
    'timeline:following',
    'timeline:following:not-a-kind',
    'timeline:following:all:tag:extra',
    'timeline:wot_domain:3:all:developer',
    'timeline:wot_domain:2:not-a-kind:developer',
    'timeline:wot_domain:2:all:',
    'timeline:wot_domain:2:all:developer:',
    'timeline:wot_domain:0:all:',
  ])('classifies malformed dependency stream %s as scopeless', (streamId) => {
    expect(getStreamDependencyScopes(streamId).size).toBe(0);
  });
});

describe('isAuthorStreamSkippingMuteFilter', () => {
  it('returns true for author profile streams', () => {
    expect(isAuthorStreamSkippingMuteFilter(`author:${TEST_PUBKY}`)).toBe(true);
    expect(isAuthorStreamSkippingMuteFilter(`author_replies:${TEST_PUBKY}`)).toBe(true);
    expect(isAuthorStreamSkippingMuteFilter(buildAuthorCollectionsStreamId(TEST_PUBKY))).toBe(true);
    expect(isAuthorStreamSkippingMuteFilter(`${TEST_PUBKY}:author:image`)).toBe(true);
    expect(isAuthorStreamSkippingMuteFilter(buildSortedAuthorStreamId(StreamSorting.TIMELINE, TEST_PUBKY, 'all'))).toBe(
      true,
    );
  });

  it('returns false for global and discover streams', () => {
    expect(isAuthorStreamSkippingMuteFilter('timeline:all:all')).toBe(false);
    expect(isAuthorStreamSkippingMuteFilter(buildDiscoverCollectionsStreamId())).toBe(false);
    expect(isAuthorStreamSkippingMuteFilter(buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID))).toBe(false);
  });
});

describe('advanceCursor', () => {
  const discover = buildDiscoverCollectionsStreamId(); // total_engagement:all:collection (skip)
  const hot = 'total_engagement:all:all'; // engagement (skip)
  const items = buildCollectionItemsStreamId(TEST_PUBKY, TEST_POST_ID); // collection:… (skip)
  const timeline = 'timeline:all:all'; // score-cursor stream

  it('advances skip streams by the RAW page size, ignoring how many survive filtering', () => {
    // A page of 10 raw ids advances the offset by 10 even if all 10 are filtered out.
    expect(advanceCursor(hot, 0, { ids: Array.from({ length: 10 }, (_, i) => `p${i}`), lastScore: null })).toBe(10);
    expect(advanceCursor(discover, 40, { ids: ['a', 'b', 'c'], lastScore: null })).toBe(43);
    expect(advanceCursor(items, 5, { ids: [], lastScore: null })).toBe(5);
  });

  it('never uses lastScore for skip streams (Nexus returns null for them)', () => {
    // Even if a score leaks in, skip streams advance purely by raw count.
    expect(advanceCursor(hot, 0, { ids: ['a', 'b'], lastScore: 999 })).toBe(2);
  });

  it('advances score streams to the last raw postscore', () => {
    expect(advanceCursor(timeline, 100, { ids: ['a', 'b'], lastScore: 1717171717 })).toBe(1717171717);
  });

  it('holds position for score streams when no score is present (empty/last page)', () => {
    expect(advanceCursor(timeline, 1717171717, { ids: [], lastScore: null })).toBe(1717171717);
    expect(advanceCursor(timeline, 1717171717, { ids: [], lastScore: undefined })).toBe(1717171717);
  });

  it('keeps a falsy-but-valid score of 0 (guards `??` vs `||`)', () => {
    expect(advanceCursor(timeline, 100, { ids: ['a'], lastScore: 0 })).toBe(0);
  });
});
