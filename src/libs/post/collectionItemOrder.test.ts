import { fakeOwner } from 'pubky-social-specs/testing';
import { describe, expect, it } from 'vitest';
import { collectionItemsToPostIds, mergeCollectionItems, sortPostIdsByMembership } from './collectionItemOrder';

const uriFor = (pubky: string, postId: string) => `pubky://${pubky}/pub/pubky.app/posts/${postId}`;

const idA = 'author_a:post_a';
const idB = 'author_b:post_b';
const idC = 'author_c:post_c';

const uriA = uriFor('author_a', 'post_a');
const uriB = uriFor('author_b', 'post_b');
const uriC = uriFor('author_c', 'post_c');

describe('sortPostIdsByMembership', () => {
  it('sorts stream ids to match the membership order', () => {
    expect(sortPostIdsByMembership([idA, idB, idC], [idC, idA, idB])).toEqual([idC, idA, idB]);
  });

  it('keeps ids not present in the membership at their original stream position', () => {
    // Only idC is a member: it stays in its slot; idB and idA are untouched.
    expect(sortPostIdsByMembership([idB, idA, idC], [idC])).toEqual([idB, idA, idC]);
    // A post the owner just unlisted (idB) stays put while the others reorder around it.
    expect(sortPostIdsByMembership([idA, idB, idC], [idC, idA])).toEqual([idC, idB, idA]);
  });

  it('ignores membership ids with no matching stream id', () => {
    expect(sortPostIdsByMembership([idB, idA], [idC, idA, idB])).toEqual([idA, idB]);
  });

  it('returns the input when the membership is missing or empty', () => {
    const postIds = [idB, idA];

    expect(sortPostIdsByMembership(postIds, undefined)).toBe(postIds);
    expect(sortPostIdsByMembership(postIds, [])).toBe(postIds);
  });

  it('returns the input when there are fewer than two ids', () => {
    const postIds = [idA];

    expect(sortPostIdsByMembership(postIds, [idB, idA])).toBe(postIds);
  });

  it('uses the first occurrence for duplicate membership ids', () => {
    expect(sortPostIdsByMembership([idB, idA], [idB, idA, idB])).toEqual([idB, idA]);
  });
});

describe('collectionItemsToPostIds', () => {
  it('maps envelope URIs to composite post ids in envelope order', () => {
    expect(collectionItemsToPostIds([uriB, uriA, uriC])).toEqual([idB, idA, idC]);
  });

  it('returns undefined for an unresolved envelope and an empty array for an empty one', () => {
    expect(collectionItemsToPostIds(undefined)).toBeUndefined();
    expect(collectionItemsToPostIds([])).toEqual([]);
  });

  it('drops malformed URIs and duplicates', () => {
    expect(collectionItemsToPostIds(['https://example.com/post', uriA, uriB, uriA])).toEqual([idA, idB]);
  });

  it.each([
    ['', `pubky://${fakeOwner(1)}/pub/eventky.app/posts/0034A0X7NJ52A`],
    [', with a trailing slash', `pubky://${fakeOwner(1)}/pub/eventky.app/posts/0034A0X7NJ52A/`],
    [', with an escape in its path', `pubky://${fakeOwner(1)}/pub/eventky.app/a%20b/posts/0034A0X7NJ52A`],
  ])('derives no post from another app’s object with a `posts` path%s', (_, foreign) => {
    expect(collectionItemsToPostIds([foreign, uriB])).toEqual([idB]);
  });
});

describe('mergeCollectionItems', () => {
  const linkOne = 'https://example.org/articles/one';
  const linkTwo = 'https://example.org/articles/two';
  const order = (items: ReturnType<typeof mergeCollectionItems>) => items.map((item) => item.postId ?? item.uri);

  it('puts a link between the posts it was saved between', () => {
    expect(mergeCollectionItems([idA, idC], [uriA, linkOne, uriC])).toEqual([
      { postId: idA, index: 0 },
      { uri: linkOne },
      { postId: idC, index: 1 },
    ]);
  });

  it('leads with the links saved before the first post and ends with those saved after the last', () => {
    expect(order(mergeCollectionItems([idA, idB], [linkOne, uriA, uriB, linkTwo]))).toEqual([
      linkOne,
      idA,
      idB,
      linkTwo,
    ]);
  });

  it('keeps the links of a collection without posts, in their saved order', () => {
    expect(order(mergeCollectionItems([], [linkTwo, linkOne]))).toEqual([linkTwo, linkOne]);
  });

  it('keeps several links saved in a row in their order', () => {
    expect(order(mergeCollectionItems([idA], [uriA, linkTwo, linkOne]))).toEqual([idA, linkTwo, linkOne]);
  });

  it('lets a link follow the shown post before a post the feed does not show', () => {
    // idB is muted, removed or not hydrated yet: its place is no anchor.
    expect(order(mergeCollectionItems([idA, idC], [uriA, uriB, linkOne, uriC]))).toEqual([idA, linkOne, idC]);
    expect(order(mergeCollectionItems([idC], [uriA, linkOne, uriC]))).toEqual([linkOne, idC]);
  });

  it('never reorders the posts the feed shows, also one the envelope does not list', () => {
    // idB is a card the feed keeps (an optimistic insert, a picker still open).
    expect(order(mergeCollectionItems([idB, idC, idA], [uriA, linkOne, uriC]))).toEqual([idB, idC, idA, linkOne]);
  });

  it('keeps a duplicate link at its first place and drops what a collection does not list', () => {
    const tag = 'pubky://author_a/pub/pubky.app/tags/tag_a';
    expect(order(mergeCollectionItems([idA], [linkOne, uriA, tag, linkOne]))).toEqual([linkOne, idA]);
  });

  it('anchors on a post’s first place when the envelope lists it in both spellings, as the feed orders it', () => {
    const v1UriA = 'pubky://author_a/pub/social/v1/posts/post_a';
    // The feed, the reorder view and the next write keep the first copy: the link was saved after idB.
    expect(order(mergeCollectionItems([idA, idB], [uriA, uriB, v1UriA, linkOne]))).toEqual([idA, idB, linkOne]);
    expect(order(mergeCollectionItems([idA, idB], [uriA, linkOne, uriB, v1UriA, linkTwo]))).toEqual([
      idA,
      linkOne,
      idB,
      linkTwo,
    ]);
  });

  it('shows another app’s object as itself beside the post of the same id', () => {
    const [author, postId] = [fakeOwner(1), '0034A0X7NJ52A'];
    const foreign = `pubky://${author}/pub/eventky.app/posts/${postId}`;
    const postUri = uriFor(author, postId);
    expect(order(mergeCollectionItems([`${author}:${postId}`], [foreign, postUri]))).toEqual([
      foreign,
      `${author}:${postId}`,
    ]);
  });

  it('is the posts alone for a collection of posts', () => {
    expect(mergeCollectionItems([idA, idB], [uriA, uriB])).toEqual([
      { postId: idA, index: 0 },
      { postId: idB, index: 1 },
    ]);
  });
});
