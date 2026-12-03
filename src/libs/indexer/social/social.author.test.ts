import { describe, expect, it } from 'vitest';
import { type AuthorPart, authorPartInSlices, authorPartOf } from './social.author';
import { recordsOf, socialNetwork } from './social.fixtures';
import type { AuthorRecords } from './social.types';

/** What a part answers with, its index aside: two parts that agree on this give the same view. */
const answers = (part: AuthorPart) => ({
  profile: part.profile,
  following: part.following,
  posts: part.posts,
  unfilled: part.unfilled,
  byId: [...part.byId].sort(([a], [b]) => (a < b ? -1 : 1)),
  tags: part.tags,
  samples: [...part.samples].sort(([a], [b]) => (a < b ? -1 : 1)),
  files: [...part.files].sort(([a], [b]) => (a < b ? -1 : 1)),
  tagCounts: [...part.index.tagCounts].sort(([a], [b]) => (a < b ? -1 : 1)),
});

/** The part made from an empty activity, then `size` of the activity's paths at a time. */
function bySlices(records: AuthorRecords, size: number): AuthorPart {
  const paths = [...records.activity.keys()];
  let part = authorPartOf({ ...records, activity: new Map() });
  for (let i = 0; i < paths.length; i += size)
    part = authorPartOf(records, { part, activity: paths.slice(i, i + size) });
  return part;
}

describe('authorPartOf', () => {
  it('composes by paths: made a slice of paths at a time, in any order, it answers as made whole', () => {
    for (const records of recordsOf(socialNetwork())) {
      const whole = answers(authorPartOf(records));
      for (const size of [1, 2, 3])
        expect(answers(bySlices(records, size)), `${records.author} by ${size}`).toEqual(whole);
      const reversed = { ...records, activity: new Map([...records.activity].reverse()) };
      expect(answers(bySlices(reversed, 2)), records.author).toEqual(whole);
    }
  });

  it('made a slice at a time with other tasks between, answers as made whole', async () => {
    for (const records of recordsOf(socialNetwork())) {
      let turns = 0;
      const sliced = await authorPartInSlices(records, 2, async () => {
        turns += 1;
      });
      expect(answers(sliced), records.author).toEqual(answers(authorPartOf(records)));
      expect(turns, records.author).toBe(Math.ceil(records.activity.size / 2));
    }
  });

  it('takes a path back out: a record removed and added again answers as before', () => {
    for (const records of recordsOf(socialNetwork())) {
      const whole = authorPartOf(records);
      for (const path of records.activity.keys()) {
        const without = new Map(records.activity);
        without.delete(path);
        const removed = authorPartOf({ ...records, activity: without }, { part: whole, activity: [path] });
        expect(answers(removed), path).toEqual(answers(authorPartOf({ ...records, activity: without })));
        expect(answers(authorPartOf(records, { part: removed, activity: [path] })), path).toEqual(answers(whole));
      }
    }
  });
});
