import { buildTag, buildUri } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import { groupReceivedTags, receivedTagsReply } from './who-tagged-me';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const TAGGER = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const row = (label: string, source_uri: string, claimant_count: number) => ({
  label,
  source_uri,
  subject_uri: buildUri(OWNER, 'user'),
  claimant_count,
});

describe('received tags', () => {
  it('lists a tag once with everyone behind it, most used first', () => {
    const tags = groupReceivedTags([
      row('builder', buildUri(TAGGER, 'user'), 1),
      row('rust', buildUri(OWNER, 'user'), 7),
      row('rust', buildTag(TAGGER, buildUri(OWNER, 'user'), 'rust').url, 7),
      row('rust', buildUri(TAGGER, 'user'), 7),
    ]);
    expect(tags).toEqual([
      { label: 'rust', count: 7, taggers: [OWNER, TAGGER] },
      { label: 'builder', count: 1, taggers: [TAGGER] },
    ]);
  });

  it('writes a reply that a follow-up question can refer to', () => {
    expect(receivedTagsReply([row('rust', buildUri(OWNER, 'user'), 2), row('art', buildUri(OWNER, 'user'), 1)])).toBe(
      'Tags on your profile include rust (2 people), art (1 person). There may be more.',
    );
    expect(receivedTagsReply([])).toBe('Nobody has tagged you yet.');
  });
});
