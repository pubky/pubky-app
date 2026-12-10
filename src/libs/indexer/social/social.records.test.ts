import { describe, expect, it } from 'vitest';
import type { Entry, MergedRuns } from '../indexer.types';
import { scopeState } from '../store.helpers';
import { createSocialDomain } from './social.domain';
import { recordsOf, socialNetwork } from './social.fixtures';
import { authorRecords, authorRecordsInSlices, type Loaded } from './social.records';
import type { AuthorRecords, SocialData } from './social.types';

const domain = createSocialDomain();

/** What records answer with: two that agree on this make the same part and view. */
const answers = (records: AuthorRecords) => ({
  activity: [...records.activity].sort(([a], [b]) => (a < b ? -1 : 1)),
  graph: [...records.graph].sort(([a], [b]) => (a < b ? -1 : 1)),
  deleted: { posts: [...(records.deleted?.posts ?? [])].sort(), profile: records.deleted?.profile },
  history: records.history,
  hop: records.hop,
});

/** An author's scopes as a store reads them, every other post path a trusted tombstone. */
function loadedOf(records: AuthorRecords, i: number): Loaded {
  const scope = (map: ReadonlyMap<string, Entry<SocialData>>, tombstones: boolean): MergedRuns<SocialData> => {
    const entries = [...map.values()].map((entry, k): Entry<SocialData> =>
      tombstones && k % 2 === 1 && entry.path.startsWith('/pub/social/v1/posts/')
        ? { kind: 'tombstone', path: entry.path, cursor: entry.cursor }
        : entry,
    );
    const head = entries.reduce((most, { cursor }) => (cursor > most ? cursor : most), BigInt(1));
    return scopeState(entries, [{ tail: BigInt(0), head }]);
  };
  return {
    homeserver: records.homeserver,
    membership: 'member',
    hop: records.hop,
    graph: scope(records.graph, false),
    activity: scope(records.activity, i % 2 === 0),
    leaves: [],
    failing: false,
    capped: false,
  };
}

describe('authorRecords', () => {
  it('composes by paths: made from records with no activity a slice of paths at a time, it answers as made whole', () => {
    recordsOf(socialNetwork()).forEach((fixture, i) => {
      const loaded = loadedOf(fixture, i);
      const whole = answers(authorRecords(domain, fixture.author, loaded).records);
      for (const size of [1, 2, 5]) {
        const { activity } = loaded;
        const bare: Loaded = {
          ...loaded,
          activity: { entries: new Map(), live: new Map(), coverage: activity.coverage, trusted: activity.trusted },
        };
        let made = authorRecords(domain, fixture.author, bare);
        let was = bare;
        const paths = [...activity.entries.keys()].reverse();
        for (let k = 0; k < paths.length; k += size) {
          made = authorRecords(domain, fixture.author, loaded, {
            loaded: was,
            records: made.records,
            activity: new Set(paths.slice(k, k + size)),
          });
          was = loaded;
        }
        expect(made.activity, `${fixture.author} by ${size}`).not.toBeNull();
        expect(answers(made.records), `${fixture.author} by ${size}`).toEqual(whole);
      }
    });
  });

  it('made a slice at a time with other tasks between, answers as made whole', async () => {
    for (const [i, fixture] of recordsOf(socialNetwork()).entries()) {
      const loaded = loadedOf(fixture, i);
      const sliced = await authorRecordsInSlices(domain, fixture.author, loaded, 2, async () => undefined);
      expect(answers(sliced), fixture.author).toEqual(answers(authorRecords(domain, fixture.author, loaded).records));
    }
  });
});
