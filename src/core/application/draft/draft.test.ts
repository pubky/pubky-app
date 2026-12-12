import { buildFile, buildPost, decodeContent, decodeObject, editPost, listPrefix, parseUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftApplication } from '@/application/draft/draft';
import { DRAFTS_MAX_SAVED } from '@/config/drafts';
import { db } from '@/database/franky/franky';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import { createStagedMediaUri } from '@/libs/post/articleInlineMedia';
import { DraftModel } from '@/models/draft/draft';
import { DRAFT_AUTOSAVE_ID } from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import type { DraftContent } from '@/pipes/draft/draft.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { installHomeserverWriteRetryDependenciesForTests } from '@/services/homeserver/write-retry';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { freezeSpecClock, restoreSpecClock } from '@/test-utils/spec-clock';

const owner = fakeOwner(1) as Pubky;

const content = (overrides: Partial<DraftContent> = {}): DraftContent => ({
  content: 'hello',
  articleTitle: '',
  isArticle: false,
  tags: ['pubky'],
  attachments: [],
  inlineMedia: [],
  ...overrides,
});

describe('DraftApplication', () => {
  beforeEach(async () => {
    await db.initialize();
    await DraftModel.table.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const persistAt = async (time: number, id: string, value = content()) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(time);
    await DraftApplication.persist(id, value);
    vi.useRealTimers();
  };

  it('round-trips the composer, files included', async () => {
    const cover = new File([new Uint8Array([1, 2])], 'cover.png', { type: 'image/png', lastModified: 7 });
    const inline = new File([new Uint8Array([3])], 'inline.jpg', { type: 'image/jpeg', lastModified: 8 });
    await DraftApplication.persist(
      'a',
      content({
        isArticle: true,
        articleTitle: 'Title',
        attachments: [cover],
        inlineMedia: [{ uri: 'pubky://author/pub/social/v1/files/x.jpg', file: inline }],
      }),
    );

    const draft = await DraftApplication.get('a');

    expect(draft).toMatchObject({
      id: 'a',
      isAutosave: false,
      content: 'hello',
      articleTitle: 'Title',
      isArticle: true,
    });
    expect(draft!.tags).toEqual(['pubky']);
    expect(draft!.attachments[0]).toMatchObject({ name: 'cover.png', type: 'image/png', lastModified: 7 });
    expect(new Uint8Array(await draft!.attachments[0].arrayBuffer())).toEqual(new Uint8Array([1, 2]));
    expect(draft!.inlineMedia[0].uri).toBe('pubky://author/pub/social/v1/files/x.jpg');
    expect(new Uint8Array(await draft!.inlineMedia[0].file.arrayBuffer())).toEqual(new Uint8Array([3]));
  });

  it('lists the autosave first, then saved drafts newest first', async () => {
    await persistAt(1, DRAFT_AUTOSAVE_ID, content({ content: 'typing' }));
    await persistAt(2, 'a');
    await persistAt(3, 'b');

    const drafts = await DraftApplication.getAll();

    expect(drafts.map(({ id, isAutosave }) => [id, isAutosave])).toEqual([
      [DRAFT_AUTOSAVE_ID, true],
      ['b', false],
      ['a', false],
    ]);
  });

  it('leaves out an autosave that holds a saved draft unchanged, as after loading it', async () => {
    const cover = (size: number) =>
      new File([new Uint8Array(size)], 'cover.png', { type: 'image/png', lastModified: 7 });
    await DraftApplication.persist('a', content({ attachments: [cover(2)] }));
    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content({ attachments: [cover(2)] }));

    expect((await DraftApplication.getAll()).map(({ id }) => id)).toEqual(['a']);

    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content({ attachments: [cover(3)] }));
    expect((await DraftApplication.getAll()).map(({ id }) => id)).toEqual([DRAFT_AUTOSAVE_ID, 'a']);

    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content({ content: 'edited', attachments: [cover(2)] }));
    expect((await DraftApplication.getAll()).map(({ id }) => id)).toEqual([DRAFT_AUTOSAVE_ID, 'a']);
  });

  it('restores the saved draft the autosave holds unchanged, and the autosave otherwise', async () => {
    expect(await DraftApplication.getAutosaveToRestore()).toBeNull();
    await DraftApplication.persist('a', content());
    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content());

    expect(await DraftApplication.getAutosaveToRestore()).toMatchObject({ id: 'a', isAutosave: false });

    await DraftApplication.persist(DRAFT_AUTOSAVE_ID, content({ content: 'edited' }));
    expect(await DraftApplication.getAutosaveToRestore()).toMatchObject({ id: DRAFT_AUTOSAVE_ID, content: 'edited' });
  });

  it(`keeps ${DRAFTS_MAX_SAVED} saved drafts, dropping the oldest`, async () => {
    for (let index = 0; index <= DRAFTS_MAX_SAVED; index += 1) await persistAt(index + 1, `d${index}`);

    const ids = (await DraftApplication.getAll()).map(({ id }) => id);
    expect(ids).toHaveLength(DRAFTS_MAX_SAVED);
    expect(ids).not.toContain('d0');
  });

  it('deletes a draft', async () => {
    await DraftApplication.persist('a', content());

    await DraftApplication.commitDelete('a');

    expect(await DraftApplication.get('a')).toBeNull();
  });

  describe('homeserver copy', () => {
    const postsDirectory = `${listPrefix(owner, 'private')}posts/`;
    const filesDirectory = `${listPrefix(owner, 'private')}files/`;
    const remote = { pubky: owner };
    const png = (bytes: number[], name = 'cat.png') =>
      new File([new Uint8Array(bytes)], name, { type: 'image/png', lastModified: 1 });
    const listed = (baseDirectory: string) => HomeserverService.listAll({ baseDirectory });
    const save = async (id: string, draft: DraftContent) => {
      const trimmed = await DraftApplication.persist(id, draft);
      await DraftApplication.sync({ id, trimmed, ...remote });
    };
    const headOf = async (id: string) => (await DraftModel.table.get(id))!.remote_head!;
    /** Drafts another device saved, a second apart and older than any save here. */
    const storeOthers = async (count: number, attachmentsOf: (index: number) => { uri: string }[] = () => []) => {
      const start = Date.now() - count * 1000;
      try {
        for (let index = 0; index < count; index += 1) {
          freezeSpecClock(start + index * 1000);
          const other = buildPost(owner, {
            content: `other ${index}`,
            attachments: attachmentsOf(index),
            root: 'private',
          });
          await HomeserverService.putBlob({ url: other.url, blob: other.body });
        }
      } finally {
        restoreSpecClock();
      }
    };

    beforeEach(() => {
      stubMemoryHomeserver(owner);
      vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('stores a saved draft as a private post, its media first', async () => {
      await save('a', content({ attachments: [png([1, 2])] }));

      const [version] = await listed(postsDirectory);
      const [file] = await listed(filesDirectory);
      const post = decodeObject(version, await HomeserverService.getBytes(version), 'post');
      expect(post.content).toBe('hello');
      expect(post.attachments).toEqual([expect.objectContaining({ uri: file, name: 'cat.png' })]);
      expect(await HomeserverService.getBytes(file)).toEqual(new Uint8Array([1, 2]));
      expect(await DraftModel.table.get('a')).toMatchObject({ remote_head: version, remote_media: [file] });
    });

    it('replaces the previous version and keeps its media, which the delete collects', async () => {
      await save('a', content({ attachments: [png([1])] }));
      const [first] = await listed(postsDirectory);

      await save('a', content({ content: 'edited', attachments: [png([2])] }));

      const versions = await listed(postsDirectory);
      expect(versions).toEqual([await headOf('a')]);
      expect(versions[0] > first).toBe(true);
      expect(await listed(filesDirectory)).toHaveLength(2);

      await DraftApplication.commitDelete('a', remote);
      expect(await listed(filesDirectory)).toEqual([]);
    });

    it('reads the head again before it retries a refused write', async () => {
      installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0 });
      await save('a', content());
      const listAll = vi.spyOn(HomeserverService, 'listAll');
      listAll.mockClear();
      vi.spyOn(HomeserverService, 'putBlob').mockImplementationOnce(async () => {
        throw Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Too many requests', {
          service: ErrorService.Homeserver,
          operation: 'putBlob',
          context: { statusCode: 429 },
        });
      });

      await save('a', content({ content: 'edited' }));

      expect(listAll).toHaveBeenCalledTimes(2);
      expect(await listed(postsDirectory)).toEqual([await headOf('a')]);
      installHomeserverWriteRetryDependenciesForTests(null);
    });

    it('writes over the head, so what another client stored on it stays', async () => {
      const file = buildFile(owner, { bytes: new Uint8Array([1]), type: 'image/png', root: 'private' });
      await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([1]) });
      const other = buildPost(owner, {
        content: 'from another client',
        attachments: [{ uri: file.url, alt: 'a cat' }],
        root: 'private',
      });
      await HomeserverService.putBlob({ url: other.url, blob: other.body });
      await DraftApplication.fetchDrafts(owner);
      const [draft] = await DraftApplication.getAll();

      await save(draft.id, content({ content: 'edited here', attachments: draft.attachments }));

      const head = await headOf(draft.id);
      const post = decodeObject(head, await HomeserverService.getBytes(head), 'post');
      expect(post.content).toBe('edited here');
      expect(post.attachments).toEqual([expect.objectContaining({ uri: file.url, alt: 'a cat' })]);
    });

    it('stores a private copy of the public media an article body references', async () => {
      const published = buildFile(owner, { bytes: new Uint8Array([9]), type: 'image/png' });
      await HomeserverService.putBlob({ url: published.url, blob: new Uint8Array([9]) });

      await save('a', content({ isArticle: true, articleTitle: 'Title', content: `![](${published.url})` }));

      const head = await headOf('a');
      const [attachment] = decodeObject(head, await HomeserverService.getBytes(head), 'post').attachments;
      expect(parseUri(attachment.uri).root).toBe('private');
      expect(await HomeserverService.getBytes(attachment.uri)).toEqual(new Uint8Array([9]));
    });

    it('keeps referencing a public body image that is gone, and still stores the draft', async () => {
      const gone = buildFile(owner, { bytes: new Uint8Array([9]), type: 'image/png' }).url;

      await save('a', content({ isArticle: true, articleTitle: 'Title', content: `![](${gone})` }));

      const head = await headOf('a');
      expect(decodeObject(head, await HomeserverService.getBytes(head), 'post').attachments).toEqual([
        expect.objectContaining({ uri: gone }),
      ]);
    });

    it.each([
      ['an article without a title', content({ isArticle: true, articleTitle: ' ' })],
      ['tags alone', content({ content: ' ' })],
    ])('keeps %s on this device', async (_, draft) => {
      await save('a', draft);

      expect(await listed(postsDirectory)).toEqual([]);
      expect((await DraftModel.table.get('a'))!.remote_head).toBeNull();
    });

    it('writes nothing once the account changed', async () => {
      const trimmed = await DraftApplication.persist('a', content());

      await DraftApplication.sync({ id: 'a', trimmed, pubky: owner, isCurrent: () => false });

      expect(await listed(postsDirectory)).toEqual([]);
    });

    it('stores an article with its cover and body images, which another device reads back', async () => {
      const staged = createStagedMediaUri(owner, 'image/png');
      await save(
        'a',
        content({
          isArticle: true,
          articleTitle: 'Title',
          content: `Intro\n\n![](${staged})`,
          attachments: [png([1], 'cover.png')],
          inlineMedia: [{ uri: staged, file: png([2], 'inline.png') }],
        }),
      );
      const [version] = await listed(postsDirectory);
      const envelope = decodeContent(decodeObject(version, await HomeserverService.getBytes(version), 'post'));
      expect(envelope?.kind === 'article' && envelope.content.body).toBe('Intro\n\n![](attachment:0)');

      await DraftModel.table.clear();
      await DraftApplication.fetchDrafts(owner);

      const [draft] = await DraftApplication.getAll();
      expect(draft).toMatchObject({ isArticle: true, articleTitle: 'Title', tags: [] });
      expect(draft.inlineMedia).toHaveLength(1);
      expect(draft.content).toBe(`Intro\n\n![](${draft.inlineMedia[0].uri})`);
      expect(new Uint8Array(await draft.inlineMedia[0].file.arrayBuffer())).toEqual(new Uint8Array([2]));
      expect(draft.attachments[0]).toMatchObject({ name: expect.stringMatching(/\.png$/), type: 'image/png' });
      expect(new Uint8Array(await draft.attachments[0].arrayBuffer())).toEqual(new Uint8Array([1]));
    });

    it('shows a fetched draft whose file is gone, without that file', async () => {
      await save('a', content({ attachments: [png([1])] }));
      const [file] = await listed(filesDirectory);
      await HomeserverService.deleteIdempotent(file);
      await DraftModel.table.clear();

      await DraftApplication.fetchDrafts(owner);

      const [draft] = await DraftApplication.getAll();
      expect(draft).toMatchObject({ content: 'hello', attachments: [] });
    });

    it('keeps the media of its own versions as delete candidates when another device writes the head', async () => {
      await save('a', content({ attachments: [png([1])] }));
      const [mine] = await listed(filesDirectory);
      const head = await headOf('a');
      const next = editPost(owner, head, {
        ...decodeObject(head, await HomeserverService.getBytes(head), 'post'),
        attachments: [],
      });
      await HomeserverService.putBlob({ url: next.url, blob: next.body });

      await DraftApplication.fetchDrafts(owner);
      await DraftApplication.commitDelete('a', remote);

      expect(await listed(filesDirectory)).not.toContain(mine);
    });

    it('deletes a draft and its media from the homeserver', async () => {
      await save('a', content({ attachments: [png([1])] }));

      await DraftApplication.commitDelete('a', remote);

      expect(await DraftModel.table.get('a')).toBeUndefined();
      expect(await listed(postsDirectory)).toEqual([]);
      expect(await listed(filesDirectory)).toEqual([]);
    });

    it('puts a draft back when its homeserver delete fails, so a fetch does not bring it back as new', async () => {
      await save('a', content());
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValueOnce(new Error('offline'));

      await expect(DraftApplication.commitDelete('a', remote)).rejects.toThrow('offline');
      await DraftApplication.fetchDrafts(owner);

      expect((await DraftApplication.getAll()).map(({ id }) => id)).toEqual(['a']);
    });

    it('stores a new draft when deleting a draft the limit pushed out fails', async () => {
      for (let index = 0; index < DRAFTS_MAX_SAVED; index += 1) await save(`d${index}`, content());
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValueOnce(new Error('offline'));

      await save('new', content());

      expect((await DraftModel.table.get('new'))!.remote_head).not.toBeNull();
      // The pushed-out draft is back until a later save deletes it again
      expect(await DraftModel.table.get('d0')).toBeDefined();
    });

    it('keeps media a private post this device does not hold still uses', async () => {
      await save('a', content({ attachments: [png([1])] }));
      const [file] = await listed(filesDirectory);
      const other = buildPost(owner, { content: 'from another client', attachments: [{ uri: file }], root: 'private' });
      await HomeserverService.putBlob({ url: other.url, blob: other.body });

      await DraftApplication.commitDelete('a', remote);

      expect(await listed(filesDirectory)).toEqual([file]);
    });

    it('keeps only the newest drafts, on the homeserver too', async () => {
      const file = buildFile(owner, { bytes: new Uint8Array([7]), type: 'image/png', root: 'private' });
      await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([7]) });
      await storeOthers(DRAFTS_MAX_SAVED + 1, (index) => (index === 0 ? [{ uri: file.url }] : []));

      await DraftApplication.fetchDrafts(owner);

      expect((await DraftApplication.getAll()).map(({ content }) => content)).not.toContain('other 0');
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED);
      expect(await listed(filesDirectory)).toEqual([]);

      await save('mine', content());

      expect(await DraftModel.table.count()).toBe(DRAFTS_MAX_SAVED);
      expect((await DraftApplication.getAll()).map(({ content }) => content)).not.toContain('other 1');
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED);
    });

    it('checks the media of every draft past the limit in one pass', async () => {
      const files = [1, 2, 3].map((byte) =>
        buildFile(owner, { bytes: new Uint8Array([byte]), type: 'image/png', root: 'private' }),
      );
      for (const [index, file] of files.entries()) {
        await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([index + 1]) });
      }
      await storeOthers(DRAFTS_MAX_SAVED + files.length, (index) =>
        index < files.length ? [{ uri: files[index].url }] : [],
      );
      const listAll = vi.spyOn(HomeserverService, 'listAll');
      listAll.mockClear();

      await DraftApplication.fetchDrafts(owner);

      expect(await listed(filesDirectory)).toEqual([]);
      expect(listAll.mock.calls.filter(([{ baseDirectory }]) => baseDirectory === postsDirectory)).toHaveLength(2);
    });

    it('deletes from the homeserver a fetched draft that unsent ones push past the limit', async () => {
      await storeOthers(DRAFTS_MAX_SAVED);
      await DraftApplication.persist('unsent', content());

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftModel.table.get('unsent')).toBeDefined();
      expect((await DraftApplication.getAll()).map(({ content }) => content)).not.toContain('other 0');
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED - 1);
    });

    it('keeps media another draft still uses', async () => {
      await save('a', content({ attachments: [png([1])] }));
      await save('b', content({ attachments: [png([1])] }));

      await DraftApplication.commitDelete('a', remote);

      expect(await listed(filesDirectory)).toHaveLength(1);
    });

    it('deletes the homeserver copies of the drafts the limit pushed out', async () => {
      for (let index = 0; index <= DRAFTS_MAX_SAVED; index += 1) await save(`d${index}`, content());

      const ids = new Set(
        (await DraftModel.table.toArray()).map(({ remote_head }) => remote_head && remote_head.split('/').at(-2)),
      );
      const postIds = new Set((await listed(postsDirectory)).map((url) => url.split('/').at(-2)));
      expect(postIds.size).toBe(DRAFTS_MAX_SAVED);
      expect(postIds).toEqual(ids);
    });

    it('drops drafts another device deleted, keeps the unsent ones and the tags of those it holds', async () => {
      await save('kept', content({ tags: ['mine'] }));
      await save('gone', content());
      await DraftApplication.persist('unsent', content());
      await HomeserverService.deleteIdempotent(await headOf('gone'));

      await DraftApplication.fetchDrafts(owner);

      const drafts = await DraftApplication.getAll();
      expect(drafts.map(({ id }) => id).sort()).toEqual(['kept', 'unsent']);
      expect(drafts.find(({ id }) => id === 'kept')!.tags).toEqual(['mine']);
    });

    it('keeps a save made while the fetch reads, and writes it over the head', async () => {
      await save('a', content());
      const head = await headOf('a');
      // Written on a device whose clock runs an hour ahead
      freezeSpecClock(Date.now() + 3_600_000);
      const next = editPost(owner, head, {
        ...decodeObject(head, await HomeserverService.getBytes(head), 'post'),
        content: 'from another device',
      });
      restoreSpecClock();
      await HomeserverService.putBlob({ url: next.url, blob: next.body });
      const getBytes = vi.spyOn(HomeserverService, 'getBytes');
      const read = getBytes.getMockImplementation()!;
      let sync: Promise<void> = Promise.resolve();
      getBytes.mockImplementationOnce(async (url) => {
        const trimmed = await DraftApplication.persist('a', content({ content: 'mine' }));
        sync = DraftApplication.sync({ id: 'a', trimmed, ...remote });
        return read(url);
      });

      await DraftApplication.fetchDrafts(owner);
      await sync;

      expect((await DraftModel.table.get('a'))!.content).toBe('mine');
      const stored = await headOf('a');
      expect(decodeObject(stored, await HomeserverService.getBytes(stored), 'post').content).toBe('mine');
    });

    it('lists no private collection, and neither counts nor deletes one', async () => {
      const storeCollection = async (at: number) => {
        freezeSpecClock(at);
        const collection = buildPost(owner, { kind: 'collection', name: 'Reading list', items: [], root: 'private' });
        restoreSpecClock();
        await HomeserverService.putBlob({ url: collection.url, blob: collection.body });
        return collection.url;
      };
      const oldest = await storeCollection(Date.now() - 100_000);
      await storeOthers(DRAFTS_MAX_SAVED + 1);
      const newest = await storeCollection(Date.now() + 1000);

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftModel.table.count()).toBe(DRAFTS_MAX_SAVED);
      expect((await DraftApplication.getAll()).map(({ content }) => content)).not.toContain('other 0');
      const urls = await listed(postsDirectory);
      expect(urls).toEqual(expect.arrayContaining([oldest, newest]));
      expect(urls).toHaveLength(DRAFTS_MAX_SAVED + 2);
    });

    it('applies nothing once the account changed', async () => {
      await save('a', content());
      await HomeserverService.deleteIdempotent(await headOf('a'));

      await DraftApplication.fetchDrafts(owner, { isCurrent: () => false });

      expect(await DraftModel.table.get('a')).toBeDefined();
    });
  });
});
