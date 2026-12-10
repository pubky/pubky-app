// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ALICE,
  BRAN,
  CLEO,
  DION,
  MINUTE_MS,
  recordsOf,
  socialNetwork,
  T0,
  withPartialActivity,
} from './social.fixtures';
import { buildSocialView, type SocialPost } from './social.view';
import { tiesWith } from './ties';

const network = socialNetwork();
const { a1, b1, repost } = network.posts;
const records = recordsOf(network);
const view = buildSocialView(records);
const minute = (n: number) => T0 + n * MINUTE_MS;
const ids = (posts: readonly SocialPost[]) => posts.map(({ postId }) => postId);

describe('tiesWith', () => {
  it("finds the seed's follow, replies, shares and tags on a person's posts, the newest one last", () => {
    const alice = tiesWith(view, BRAN, [ALICE]).get(ALICE);

    expect(alice).toMatchObject({ followed: true, followsYou: true, followers: [] });
    expect(alice?.followedAtMs).not.toBeNull();
    expect(ids(alice?.replies ?? [])).toEqual([b1.id]);
    expect(ids(alice?.shares ?? [])).toEqual([repost.id]);
    expect(alice?.mentions).toEqual([]);
    expect(alice?.tags).toEqual([{ label: 'rust', atMs: minute(13), postId: a1.id }]);
    expect(alice?.last).toEqual({ kind: 'tag', atMs: minute(13) });
    expect(alice?.held.complete).toBe(true);
  });

  it('finds tags on the profile and mentions in the seed posts', () => {
    const bran = tiesWith(view, ALICE, [BRAN]).get(BRAN);

    expect(bran?.tags).toEqual([{ label: 'friend', atMs: minute(13), postId: null }]);
    expect(ids(bran?.mentions ?? [])).toEqual([a1.id]);
    expect(bran?.replies).toEqual([]);
    expect(bran?.last).toEqual({ kind: 'tag', atMs: minute(13) });
  });

  it('names the other members who follow a person, nearest first, and answers for someone with no tie', () => {
    const ties = tiesWith(view, BRAN, [CLEO, DION, 'stranger']);

    expect(ties.get(CLEO)).toMatchObject({ followed: true, followsYou: false, followers: [ALICE], last: null });
    expect(ties.get(DION)).toMatchObject({ followed: false, followedAtMs: null, followers: [CLEO], last: null });
    expect(ties.get('stranger')).toMatchObject({
      followed: false,
      followers: [],
      replies: [],
      shares: [],
      mentions: [],
      tags: [],
      last: null,
    });
  });

  it("says how far back the seed's own posts are held, so an empty list proves nothing older", () => {
    const partial = buildSocialView(withPartialActivity(records, BRAN, BigInt(1_000)));

    const alice = tiesWith(partial, BRAN, [ALICE]).get(ALICE);

    expect(alice?.replies).toEqual([]);
    expect(alice?.last).toBeNull();
    expect(alice?.held.complete).toBe(false);
  });
});
