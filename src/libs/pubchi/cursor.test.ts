import { buildPost, buildUri } from 'pubky-social-specs';
import { afterEach, describe, expect, it } from 'vitest';
import { freezeSpecClock, restoreSpecClock } from '@/test-utils/spec-clock';
import { isCutCatchUp, nextCatchUpPosition } from './cursor';
import type { PubchiAnswerV1, PubchiEvidenceV1 } from './schemas/answer';

const AUTHOR = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const SINCE = '2026-09-10T00:00:00.000Z';
const UNTIL = '2026-09-12T00:00:00.000Z';
const hour = (count: number) => new Date(Date.parse(SINCE) + count * 3_600_000).toISOString();

function item(section: PubchiEvidenceV1['section'], createdAt: string): PubchiEvidenceV1 {
  freezeSpecClock(Date.parse(createdAt));
  return {
    kind: section === 'tags_on_you' ? 'tag' : 'post',
    label: 'Ada',
    uri:
      section === 'tags_on_you'
        ? buildUri(AUTHOR, 'user')
        : buildUri(AUTHOR, 'post', buildPost(AUTHOR, { content: 'x' }).id),
    claimants: [],
    claimant_count: 0,
    in_your_graph: true,
    section,
  };
}

const posts = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => item('followed_posts', hour(from + index)));
const replies = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => item('replies_to_you', hour(from + index)));
const tags = (count: number) => Array.from({ length: count }, () => item('tags_on_you', SINCE));

function cut(evidence: PubchiEvidenceV1[], overrides: Partial<PubchiAnswerV1> = {}) {
  return {
    evidence,
    continuation: { since: SINCE, until: UNTIL, complete: false, skipped: 0 },
    tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
    ...overrides,
  };
}

afterEach(restoreSpecClock);

describe('the place after a cut catch-up answer', () => {
  it('is the newest post or reply it shows', () => {
    expect(nextCatchUpPosition(cut([...posts(1, 3), ...replies(2, 4), ...tags(1)]))).toBe(hour(5));
  });

  it('does not jump over posts the answer read but had no room to show', () => {
    // The service read 20 posts and then 6 newer replies. It shows 15 of the posts and all of the replies.
    expect(nextCatchUpPosition(cut([...posts(1, 15), ...replies(21, 6)]))).toBe(hour(15));
    expect(nextCatchUpPosition(cut([...posts(30, 3), ...replies(1, 10)]))).toBe(hour(10));
  });

  it('is not moved ahead by an earlier post from a clock that runs fast', () => {
    const fast = item('followed_posts', hour(9));
    expect(nextCatchUpPosition(cut([...posts(1, 2), fast, ...posts(4, 2)]))).toBe(hour(5));
    expect(nextCatchUpPosition(cut([...posts(1, 7), fast, ...posts(8, 7), ...replies(20, 2)]))).toBe(hour(14));
  });

  it('goes on after an old post that was edited, also when it is the last one listed', () => {
    const edited = item('followed_posts', new Date(Date.parse(SINCE) - 3 * 86_400_000).toISOString());

    expect(nextCatchUpPosition(cut([...posts(1, 14), edited]))).toBe(hour(14));
    expect(nextCatchUpPosition(cut([edited]))).toBeNull();
  });

  it('ignores a post that claims to be newer than the answer', () => {
    expect(nextCatchUpPosition(cut([...posts(1, 2), item('followed_posts', '2026-09-13T00:00:00.000Z')]))).toBe(
      hour(2),
    );
  });

  it('ignores a post whose id holds no usable time', () => {
    const broken = { ...posts(1, 1)[0], uri: `pubky://${AUTHOR}/pub/social/v1/posts/7ZZZZZZZZZZZY` };
    expect(nextCatchUpPosition(cut([...posts(1, 2), broken]))).toBe(hour(2));
  });

  it.each([
    ['it shows only tags, which have no time', cut(tags(10))],
    ['it shows nothing', cut([])],
    ['its posts were created before the start', cut(posts(-5, 5))],
    ['its newest post is from the exact start', cut(posts(0, 1))],
    ['it is complete', cut(posts(1, 3), { continuation: { since: SINCE, until: UNTIL, complete: true, skipped: 0 } })],
    [
      'a lookup failed and nothing was cut',
      cut(posts(1, 3), { tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: false } }),
    ],
    ['it is not a catch-up', cut(posts(1, 3), { continuation: undefined })],
  ])('is unknown when %s', (_case, answer) => {
    expect(nextCatchUpPosition(answer)).toBeNull();
  });

  it('leaves nothing unseen behind it, page after page', () => {
    // Like the service: the 36 oldest events are read, and 15 posts and 10 replies of them are shown.
    const waiting = [...posts(1, 60), ...replies(20, 12), ...replies(50, 12)]
      .map((event, index) => ({ event, at: index < 60 ? 1 + index : index < 72 ? 20 + index - 60 : 50 + index - 72 }))
      .sort((a, b) => a.at - b.at);
    const seen = new Set<string>();
    let since = SINCE;
    let pages = 0;
    for (;;) {
      const read = waiting.filter(({ at }) => Date.parse(hour(at)) >= Date.parse(since));
      const page = read.slice(0, 36).map(({ event }) => event);
      const shown = [
        ...page.filter(({ section }) => section === 'followed_posts').slice(0, 15),
        ...page.filter(({ section }) => section === 'replies_to_you').slice(0, 10),
      ];
      shown.forEach(({ uri }) => seen.add(uri));
      pages += 1;
      if (read.length <= 35) break;
      const next = nextCatchUpPosition(
        cut(shown, { continuation: { since, until: UNTIL, complete: false, skipped: 0 } }),
      );
      expect(Date.parse(next!)).toBeGreaterThan(Date.parse(since));
      since = next!;
      const skipped = waiting.filter(
        ({ event, at }) => Date.parse(hour(at)) < Date.parse(since) && !seen.has(event.uri),
      );
      expect(skipped).toEqual([]);
    }
    expect(pages).toBeGreaterThan(2);
  });

  it('knows a cut answer from one that failed', () => {
    expect(isCutCatchUp(cut([]))).toBe(true);
    expect(isCutCatchUp(cut([], { continuation: undefined }))).toBe(false);
  });
});
