// @vitest-environment node
//
// The view a social indexer keeps by following each commit's writes equals the view built from scratch from what the
// store holds, after random interleavings of posts, deletes, tags, follows and unfollows synced in random batches: a
// commit of N records updates what they touch, and that is all a full build would change.
import { buildFollow, buildPost, buildTag, buildUri, type BuiltPost } from 'pubky-social-specs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CRAWLER_OPTIONS } from '../crawler.types';
import { atWindowCap, heldOf } from '../crawler.window';
import { FakeNetwork } from '../fakeNetwork';
import { windowStartOf } from '../history';
import { createMemoryStore } from '../memoryStore';
import { int, type Rng, seeded } from '../merge.generators';
import { fakeTime } from '../runtime.fixtures';
import type { IndexStore } from '../store.types';
import type { TimeSample } from '../timeTable';
import { createSocialDomain } from './social.domain';
import { ALICE, at, blake3Hash, BRAN, CLEO, DAY_MS, DION, T0 } from './social.fixtures';
import { authorRecords } from './social.records';
import type { AuthorRecords, SocialData } from './social.types';
import { buildSocialView } from './social.view';
import { expectNoViewMismatch, findViewMismatch } from './social.view.fixtures';
import { createSocialIndexer, type SocialIndexer } from './socialIndexer';

const USERS = [ALICE, BRAN, CLEO, DION];
const SEEDS = 12;
const STEPS = 14;
const DEBOUNCE = 250;

// Every update in between is checked too, against a full build of the same records.
vi.mock('./social.view', async (importOriginal) => {
  const { checkedUpdates } = await import('./social.view.fixtures');
  return checkedUpdates(await importOriginal<typeof import('./social.view')>());
});

const made: SocialIndexer[] = [];
afterEach(() => {
  for (const indexer of made.splice(0)) indexer.stop();
  expectNoViewMismatch();
});

const pick = <T>(rng: Rng, items: readonly T[]): T => items[int(rng, 0, items.length - 1)];
const realTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 2));

/** The view from scratch: every member's scopes read whole from the store, their records and parts made anew. */
async function fullView(store: IndexStore<SocialData>, nowMs: number, keptFromMs: number | null) {
  const domain = createSocialDomain();
  const members = await store.readScopeMembers(ALICE);
  const hops = new Map<string, number>([[ALICE, 0], ...members]);
  const records: AuthorRecords[] = [];
  const clocks = new Map<string, readonly TimeSample[]>();
  const startMs = Math.max(windowStartOf(nowMs, DEFAULT_CRAWLER_OPTIONS.windowDays), keptFromMs ?? -Infinity);
  for (const [author, hop] of hops) {
    const homeserver = (await store.readUserHomeserver(author))?.homeserver;
    if (homeserver === undefined) continue;
    const graph = await store.readScope({ author, homeserver, group: domain.graphGroup });
    const activity = await store.readScope({ author, homeserver, group: domain.activityGroup });
    const state = await store.readHomeserverState(homeserver);
    clocks.set(homeserver, state.clock);
    const { trusted } = activity;
    const top = [...activity.entries.values()].flatMap(({ cursor, path }) =>
      trusted !== null && cursor > trusted.tail ? [path] : [],
    );
    const capped = atWindowCap(heldOf(domain, domain.activityGroup, top, startMs), DEFAULT_CRAWLER_OPTIONS);
    const loaded = {
      homeserver,
      membership: 'member' as const,
      hop,
      graph,
      activity,
      leaves: [],
      failing: state.failure !== null,
      capped,
    };
    records.push(authorRecords(domain, author, loaded).records);
  }
  return { view: buildSocialView(records, clocks, nowMs, DEFAULT_CRAWLER_OPTIONS.windowDays, keptFromMs), records };
}

describe('the view kept by following writes', () => {
  it(`equals the view built from scratch after random interleavings of commits (${SEEDS} seeds)`, async () => {
    // Scopes the commits told the view the writes of, which it takes in without reading them.
    let toldWrites = 0;
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const rng = seeded(seed);
      const network = new FakeNetwork(blake3Hash).addHomeserver('hs1').addHomeserver('hs2');
      USERS.forEach((user, i) => network.addUser(user, i < 2 ? 'hs1' : 'hs2'));
      const memory = createMemoryStore<SocialData>();
      const store: IndexStore<SocialData> = {
        ...memory,
        commit: async (batch) => {
          const committed = await memory.commit(batch);
          toldWrites += committed.written.length;
          return committed;
        },
      };
      for (const user of USERS.slice(1))
        network.put(ALICE, buildFollow(ALICE, user).path, buildFollow(ALICE, user).body);
      // Every other seed, one author too large for a task of their own: read whole, made a slice at a time.
      if (seed % 2 === 1) {
        for (let i = 0; i < 700; i += 1) {
          const tag = at(30 + (i % 20), () => buildTag(DION, buildUri(pick(rng, USERS), 'user'), `bulk${i}`));
          network.put(DION, tag.path, tag.body);
        }
      }
      const time = fakeTime(T0 + DAY_MS);
      // Every other seed under a storage limit, whose cuts evict the bottom of windows.
      const crawler = { storageLimitBytes: seed % 2 === 0 ? 900 : null };
      const indexer = createSocialIndexer({
        transport: network,
        store,
        now: () => time.clock.now,
        schedule: time.schedule,
        options: { crawler },
      });
      made.push(indexer);
      const posts: Array<{ author: string; post: BuiltPost }> = [];
      const tags: Array<{ author: string; path: string }> = [];
      /** Lets every change reach the view: debounces on the fake clock, files on real timers, until nothing moves. */
      const quiet = async () => {
        let last = indexer.view();
        for (let still = 0; still < 4;) {
          await time.advance(DEBOUNCE);
          await realTurn();
          const now = indexer.view();
          still = now === last && !indexer.status().bodiesPending ? still + 1 : 0;
          last = now;
        }
      };
      indexer.start(ALICE);
      await indexer.whenSynced();
      for (let step = 0; step < STEPS; step += 1) {
        const author = pick(rng, USERS);
        // Dated within the day before now, newer as the steps go, so a storage cut takes whole hours of the oldest.
        const minute = 60 + step * 90 + int(rng, 0, 60);
        for (let ops = int(rng, 1, 4); ops > 0; ops -= 1) {
          const op = int(rng, 0, 5);
          if (op <= 1 || posts.length === 0) {
            const target = posts.length > 0 && rng() < 0.4 ? pick(rng, posts) : null;
            const ref = target === null ? undefined : buildUri(target.author, 'post', target.post.id);
            const post = at(minute, () =>
              buildPost(author, {
                content: `p${seed}.${step}`,
                ...(ref === undefined ? {} : rng() < 0.5 ? { parent: ref } : { embed: ref }),
              }),
            );
            network.put(author, post.path, post.body);
            posts.push({ author, post });
          } else if (op === 2) {
            const gone = pick(rng, posts);
            network.del(gone.author, gone.post.path);
          } else if (op === 3) {
            const target =
              rng() < 0.5
                ? buildUri(pick(rng, posts).author, 'post', pick(rng, posts).post.id)
                : buildUri(pick(rng, USERS), 'user');
            const tag = at(minute, () => buildTag(author, target, `l${int(rng, 0, 3)}`));
            network.put(author, tag.path, tag.body);
            tags.push({ author, path: tag.path });
          } else if (op === 4 && tags.length > 0) {
            const tag = pick(rng, tags);
            network.del(tag.author, tag.path);
          } else {
            const followee = pick(
              rng,
              USERS.filter((user) => user !== author),
            );
            const follow = buildFollow(author, followee);
            if (rng() < 0.6) network.put(author, follow.path, follow.body);
            else network.del(author, follow.path);
          }
        }
        // A random batch synced at a time: commits of some authors land before others'.
        const batch = USERS.filter(() => rng() < 0.6);
        await indexer.refresh(batch.length === 0 ? undefined : batch);
        await quiet();
        const { view, records } = await fullView(store, time.clock.now, indexer.status().storage?.keptFromMs ?? null);
        expect(findViewMismatch(view, indexer.view(), records), `seed ${seed} step ${step}`).toBeNull();
        expect([...indexer.view().authors].sort(), `seed ${seed} step ${step}`).toEqual([...view.authors].sort());
      }
    }
    expect(toldWrites).toBeGreaterThan(SEEDS * STEPS);
  }, 120_000);
});
