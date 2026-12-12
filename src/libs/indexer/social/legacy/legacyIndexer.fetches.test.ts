// @vitest-environment node
//
// Since the move to social v1 every moved author's records exist twice on their homeserver, the older tree beside its
// v1 copy. The view reads a moved author through v1 alone, yet a first read fetched the files of both: on a production
// network 292 of 4,136 GETs, 81 KB of 823 KB, were older-tree files of moved authors that
// no answer ever reads.
import { buildFollow, buildPost, buildTag, buildUri, buildUser } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import { FakeNetwork } from '../../fakeNetwork';
import { createMemoryStore } from '../../memoryStore';
import { fakeTime } from '../../runtime.fixtures';
import type { IndexerTransport } from '../../transport.types';
import { ALICE, at, blake3Hash, BRAN, CLEO, MINUTE_MS, T0 } from '../social.fixtures';
import type { SocialData } from '../social.types';
import { createSocialIndexer } from '../socialIndexer';
import { legacyFollow, legacyPath, legacyPost, legacyPostUri, legacyProfile, legacyTag } from './legacy.fixtures';
import { LEGACY_ROOT, legacySocialTree } from './legacyTree';

const DAY_MS = 24 * 60 * MINUTE_MS;

describe('a first read with the older tree on', () => {
  it('fetches no older-tree file of an author it reads through social v1', async () => {
    const network = new FakeNetwork(blake3Hash).addHomeserver('hs1');
    for (const user of [ALICE, BRAN, CLEO]) network.addUser(user, 'hs1');
    const put = (user: string, built: { path: string; body: Uint8Array }) => network.put(user, built.path, built.body);
    at(0, () => {
      put(ALICE, buildUser(ALICE, { name: 'Alice' }));
      put(ALICE, buildFollow(ALICE, CLEO));
    });
    // Cleo wrote the older tree first: a profile, a follow, ten posts and a tag on each.
    network.put(CLEO, legacyPath.profile, legacyProfile('Cleo before'));
    network.put(CLEO, legacyPath.follow(BRAN), legacyFollow());
    // The posts as the move copies them, ids and all; the older tree held the same ids.
    const copies = Array.from({ length: 10 }, (_, i) => at(10 + i, () => buildPost(CLEO, { content: `older ${i}` })));
    const ids = copies.map(({ id }) => id);
    for (const [i, id] of ids.entries()) {
      network.put(CLEO, legacyPath.post(id), legacyPost({ content: `older ${i}` }));
      network.put(CLEO, legacyPath.tag(`T${i}`), legacyTag(legacyPostUri(CLEO, id), 'mine'));
    }
    // Then she moved: the move copied every record into social v1, the older ones staying where they were.
    at(30, () => {
      put(CLEO, buildUser(CLEO, { name: 'Cleo' }));
      put(CLEO, buildFollow(CLEO, BRAN));
    });
    for (const copy of copies) {
      put(CLEO, copy);
      at(31, () => put(CLEO, buildTag(CLEO, buildUri(CLEO, 'post', copy.id), 'mine')));
    }

    const asked: string[] = [];
    const transport: IndexerTransport = {
      resolveHomeserver: (user) => network.resolveHomeserver(user),
      readEvents: (request) => network.readEvents(request),
      getPublic: (request) => {
        asked.push(`${request.author === CLEO ? 'cleo' : request.author.slice(0, 4)} ${request.path}`);
        return network.getPublic(request);
      },
      indexFiles: network.indexFiles,
    };
    const time = fakeTime(T0 + DAY_MS);
    const indexer = createSocialIndexer({
      transport,
      store: createMemoryStore<SocialData>(),
      now: () => time.clock.now,
      schedule: time.schedule,
      legacyTree: legacySocialTree,
    });
    indexer.start(ALICE);
    await indexer.whenSynced();
    const view = indexer.view();
    indexer.stop();

    // Read through v1: her ten posts show once.
    expect(view.profile(CLEO)?.name).toBe('Cleo');
    expect(view.postsBy(CLEO)).toHaveLength(10);
    // And nothing of her older tree was fetched for it.
    expect(asked.filter((line) => line.startsWith(`cleo ${LEGACY_ROOT}`))).toEqual([]);
  });
});
