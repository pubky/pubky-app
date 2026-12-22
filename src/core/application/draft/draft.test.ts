import { buildFile, buildPost, decodeContent, decodeObject, editPost, listPrefix, parseUri } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { DraftNormalizer } from '@/pipes/draft/draft.normalizer';
import type { DraftContent } from '@/pipes/draft/draft.types';
import { handleError } from '@/services/homeserver/error.utils';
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

  it('asks a new save at the limit to delete the oldest drafts, and a save of a saved draft nothing', async () => {
    for (let index = 0; index < DRAFTS_MAX_SAVED - 1; index += 1) await persistAt(index + 1, `d${index}`);
    await persistAt(0, DRAFT_AUTOSAVE_ID);
    expect(await DraftApplication.getOverflow(null)).toEqual([]);

    await persistAt(DRAFTS_MAX_SAVED, `d${DRAFTS_MAX_SAVED - 1}`);
    const oldest = { id: 'd0', updated_at: 1, remote_head: null };
    expect(await DraftApplication.getOverflow(null)).toEqual([oldest]);
    expect(await DraftApplication.getOverflow('d5')).toEqual([]);
    expect(await DraftApplication.getOverflow('deleted')).toEqual([oldest]);

    // A fetch from other devices can put the account above the limit.
    const row = (await DraftModel.findById('d0'))!;
    await DraftModel.bulkSave([
      { ...row, id: 'other', updated_at: DRAFTS_MAX_SAVED + 1 },
      { ...row, id: 'another', updated_at: DRAFTS_MAX_SAVED + 2 },
    ]);
    const overflow = await DraftApplication.getOverflow(null);
    expect(overflow.map(({ id }) => id)).toEqual(['d2', 'd1', 'd0']);
    expect(await DraftApplication.persist('new', content(), undefined, [oldest])).toBeNull();
    expect(await DraftModel.table.count()).toBe(DRAFTS_MAX_SAVED + 3);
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
      assert.isNotNull(trimmed);
      await DraftApplication.sync({ id, trimmed, ...remote });
    };
    /** A save of a new draft, which deletes the oldest past the limit, as the composer asks the user to. */
    const saveNew = async (id: string) => {
      const trimmed = await DraftApplication.persist(
        id,
        content(),
        undefined,
        await DraftApplication.getOverflow(null),
      );
      assert.isNotNull(trimmed);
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
      installHomeserverWriteRetryDependenciesForTests(null);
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

    it('keeps a saved version when the one it replaced cannot be deleted, and the next save deletes it', async () => {
      await save('a', content());
      const [first] = await listed(postsDirectory);
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValueOnce(new Error('offline'));

      await save('a', content({ content: 'edited' }));

      expect(await listed(postsDirectory)).toEqual([first, await headOf('a')]);
      expect(Logger.warn).toHaveBeenCalledWith(
        '[DraftApplication] Kept versions a draft save replaced',
        expect.anything(),
      );

      await save('a', content({ content: 'edited again' }));

      expect(await listed(postsDirectory)).toEqual([await headOf('a')]);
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
    });

    it.each(['missing', 'stored', 'edited'])('retries an unanswered create with the first post %s', async (state) => {
      installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0 });
      const put = vi.mocked(HomeserverService.putBlob);
      const store = put.getMockImplementation()!;
      put.mockImplementationOnce(async (request) => {
        if (state !== 'missing') await store(request);
        if (state === 'edited') {
          const first = decodeObject(request.url, await HomeserverService.getBytes(request.url), 'post');
          const next = editPost(owner, request.url, { ...first, content: 'a later edit' });
          await store({ url: next.url, blob: next.body });
          await HomeserverService.deleteIdempotent(request.url);
        }
        handleError({
          error: { name: 'RequestError', message: 'Request failed: HTTP transport error: error sending request' },
        });
      });

      await save('a', content());

      const [first] = put.mock.calls[0];
      expect(put).toHaveBeenCalledTimes(state === 'missing' ? 2 : 1);
      if (state === 'missing') expect(put.mock.calls[1][0]).toMatchObject({ url: first.url, blob: first.blob });
      await DraftApplication.fetchDrafts(owner);
      expect(await listed(postsDirectory)).toEqual([await headOf('a')]);
      expect(await DraftApplication.getAll()).toMatchObject([
        { id: 'a', content: state === 'edited' ? 'a later edit' : 'hello' },
      ]);
    });

    it.each([true, false])('preserves one draft after losing every retry (first PUT stored: %s)', async (stored) => {
      installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0 });
      const put = vi.mocked(HomeserverService.putBlob);
      const store = put.getMockImplementation()!;
      const offline = async (): Promise<never> => {
        throw Err.server(ServerErrorCode.UNKNOWN_ERROR, 'Temporarily unavailable', {
          service: ErrorService.Homeserver,
          operation: 'listAll',
          context: { statusCode: 503 },
        });
      };
      const list = vi.mocked(HomeserverService.listAll);
      list.mockImplementationOnce(offline).mockImplementationOnce(offline);
      put.mockImplementationOnce(async (request) => {
        if (stored) await store(request);
        handleError({
          error: { name: 'RequestError', message: 'Request failed: HTTP transport error: error sending request' },
        });
      });

      await expect(save('a', content())).rejects.toThrow('Temporarily unavailable');
      expect(list).toHaveBeenCalledTimes(2);
      await DraftApplication.fetchDrafts(owner);

      expect(await DraftApplication.getAll()).toMatchObject([{ id: 'a', content: 'hello' }]);
      await save('a', content({ content: 'back online' }));
      await DraftApplication.fetchDrafts(owner);
      expect(await listed(postsDirectory)).toEqual([await headOf('a')]);
      expect(await DraftApplication.getAll()).toMatchObject([{ id: 'a', content: 'back online' }]);
      expect(await DraftModel.table.get('a')).toMatchObject({ unsent: false });
    });

    it('writes over the head, so what another client stored on it stays', async () => {
      const file = buildFile(owner, { bytes: new Uint8Array([1]), type: 'image/png', root: 'private' });
      await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([1]) });
      const built = buildPost(owner, {
        content: 'from another client',
        attachments: [{ uri: file.url, alt: 'a cat' }],
        root: 'private',
      });
      // A newer client's member on the attachment, which `buildPost` does not take
      const other = editPost(owner, built.url, {
        ...built.object,
        attachments: [{ ...built.object.attachments[0], $unknown: '{"focus":[0.5,0.5]}' }],
      });
      await HomeserverService.putBlob({ url: other.url, blob: other.body });
      await DraftApplication.fetchDrafts(owner);
      const [draft] = await DraftApplication.getAll();

      await save(draft.id, content({ content: 'edited here', attachments: draft.attachments }));

      const head = await headOf(draft.id);
      const post = decodeObject(head, await HomeserverService.getBytes(head), 'post');
      expect(post.content).toBe('edited here');
      expect(post.attachments).toEqual([
        expect.objectContaining({ uri: file.url, alt: 'a cat', $unknown: '{"focus":[0.5,0.5]}' }),
      ]);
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

      assert.isNotNull(trimmed);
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

    it('deletes nothing once the account changed while the delete waited', async () => {
      await save('a', content());

      await DraftApplication.commitDelete('a', { pubky: owner, isCurrent: () => false });

      expect(await DraftModel.table.get('a')).toBeDefined();
      expect(await listed(postsDirectory)).not.toEqual([]);
    });

    it('puts a draft back when its homeserver delete fails, so a fetch does not bring it back as new', async () => {
      await save('a', content());
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValueOnce(new Error('offline'));

      await expect(DraftApplication.commitDelete('a', remote)).rejects.toThrow('offline');
      await DraftApplication.fetchDrafts(owner);

      expect((await DraftApplication.getAll()).map(({ id }) => id)).toEqual(['a']);
    });

    it('keeps a save made while a failed delete was in flight', async () => {
      await save('a', content());
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockImplementationOnce(async () => {
        await DraftApplication.persist('a', content({ content: 'saved in another tab' }));
        throw new Error('offline');
      });

      await expect(DraftApplication.commitDelete('a', remote)).rejects.toThrow('offline');

      expect((await DraftModel.table.get('a'))!.content).toBe('saved in another tab');
    });

    it('rejects a stale confirmation after another tab saved and synced the oldest draft', async () => {
      await storeOthers(DRAFTS_MAX_SAVED);
      await DraftApplication.fetchDrafts(owner);
      const selection = await DraftApplication.getOverflow(null);
      const oldest = (await DraftApplication.getAll()).at(-1)!;
      expect(oldest.content).toBe('other 0');

      await save(oldest.id, content({ content: 'new edit in another tab' }));
      const editedHead = await headOf(oldest.id);

      expect(await DraftApplication.persist('new', content(), undefined, selection)).toBeNull();
      expect(await DraftApplication.get('new')).toBeNull();
      expect(await DraftApplication.get(oldest.id)).toMatchObject({ content: 'new edit in another tab' });

      // A fresh confirmation deletes the new oldest and preserves the edit on both copies.
      await saveNew('new');
      expect(await listed(postsDirectory)).toContain(editedHead);
      await DraftApplication.fetchDrafts(owner);
      const texts = (await DraftApplication.getAll()).map(({ content }) => content);
      expect(texts).toHaveLength(DRAFTS_MAX_SAVED);
      expect(texts).toContain('new edit in another tab');
      expect(texts).not.toContain('other 1');
    });

    it('keeps a draft picked as the oldest when another device edited it since, and lists it again', async () => {
      const saveAt = async (time: number, id: string) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(time);
        const trimmed = await DraftApplication.persist(
          id,
          content(),
          undefined,
          await DraftApplication.getOverflow(null),
        );
        vi.useRealTimers();
        assert.isNotNull(trimmed);
        await DraftApplication.sync({ id, trimmed, ...remote });
      };
      for (let index = 0; index < DRAFTS_MAX_SAVED; index += 1) await saveAt(index + 1, `d${index}`);
      const head = await headOf('d0');
      const edited = editPost(owner, head, {
        ...decodeObject(head, await HomeserverService.getBytes(head), 'post'),
        content: 'edited on another device',
      });
      await HomeserverService.putBlob({ url: edited.url, blob: edited.body });
      await HomeserverService.deleteIdempotent(head);

      await saveAt(DRAFTS_MAX_SAVED + 1, 'new');

      expect(await DraftModel.table.get('d0')).toBeUndefined();
      expect(await listed(postsDirectory)).toContain(edited.url);

      await DraftApplication.fetchDrafts(owner);

      expect((await DraftApplication.getAll()).map(({ content }) => content)).toContain('edited on another device');
      expect(await DraftModel.table.count()).toBe(DRAFTS_MAX_SAVED + 1);
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED + 1);
    });

    it.each([false, true])(
      'keeps the oldest copy when another device freed a slot during the save (refetched: %s)',
      async (refetched) => {
        await storeOthers(DRAFTS_MAX_SAVED);
        await DraftApplication.fetchDrafts(owner);
        const [oldest] = await DraftApplication.getOverflow(null);
        const other = (await DraftModel.table.toArray()).find(({ id }) => id !== oldest.id)!;
        const trimmed = await DraftApplication.persist('new', content(), undefined, [oldest]);
        assert.isNotNull(trimmed);
        await HomeserverService.deleteIdempotent(other.remote_head!);
        // A fetch queued by another tab can read the old draft back under a new local id before sync.
        if (refetched) await DraftApplication.fetchDrafts(owner);

        await DraftApplication.sync({ id: 'new', trimmed, ...remote });

        const urls = await listed(postsDirectory);
        expect(urls).toHaveLength(DRAFTS_MAX_SAVED);
        expect(urls).toContain(oldest.remote_head);
        expect(urls).toContain(await headOf('new'));
      },
    );

    it('keeps the old remote drafts if the replacement upload fails', async () => {
      await storeOthers(DRAFTS_MAX_SAVED);
      await DraftApplication.fetchDrafts(owner);
      const before = await listed(postsDirectory);
      vi.spyOn(HomeserverService, 'putBlob').mockRejectedValueOnce(new TypeError('offline'));

      await expect(saveNew('mine')).rejects.toThrow();
      expect(await listed(postsDirectory)).toEqual(before);
      expect((await DraftModel.table.get('mine'))?.unsent).toBe(true);
    });

    it('stops a limit check on an unreadable head instead of using a partial list', async () => {
      await storeOthers(1);
      vi.spyOn(HomeserverService, 'getBytes').mockRejectedValueOnce(new TypeError('offline'));
      await expect(DraftApplication.fetchDrafts(owner, { requireComplete: true })).rejects.toThrow('offline');
      expect(await DraftModel.table.count()).toBe(0);
    });

    it('stores a new draft when deleting the oldest draft fails', async () => {
      for (let index = 0; index < DRAFTS_MAX_SAVED; index += 1) await save(`d${index}`, content());
      vi.spyOn(HomeserverService, 'deleteIdempotent').mockRejectedValueOnce(new Error('offline'));

      await saveNew('new');

      expect((await DraftModel.table.get('new'))!.remote_head).not.toBeNull();
      // The oldest draft is back until a later save deletes it again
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

    it('lists every draft and deletes none on a fetch; a new save deletes the oldest past the limit', async () => {
      const file = buildFile(owner, { bytes: new Uint8Array([7]), type: 'image/png', root: 'private' });
      await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([7]) });
      await storeOthers(DRAFTS_MAX_SAVED + 1, (index) => (index === 0 ? [{ uri: file.url }] : []));
      await DraftApplication.persist('unsent', content());

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftModel.table.count()).toBe(DRAFTS_MAX_SAVED + 2);
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED + 1);
      expect(await listed(filesDirectory)).toEqual([file.url]);

      await saveNew('mine');

      const contents = (await DraftApplication.getAll()).map(({ content }) => content);
      expect(contents).toHaveLength(DRAFTS_MAX_SAVED);
      expect(contents).not.toContain('other 0');
      expect(contents).not.toContain('other 2');
      expect(await listed(postsDirectory)).toHaveLength(DRAFTS_MAX_SAVED - 1);
      expect(await listed(filesDirectory)).toEqual([]);
    });

    it('checks the media of every trimmed draft in one pass', async () => {
      const files = [1, 2, 3].map((byte) =>
        buildFile(owner, { bytes: new Uint8Array([byte]), type: 'image/png', root: 'private' }),
      );
      for (const [index, file] of files.entries()) {
        await HomeserverService.putBlob({ url: file.url, blob: new Uint8Array([index + 1]) });
      }
      await storeOthers(DRAFTS_MAX_SAVED + files.length - 1, (index) =>
        index < files.length ? [{ uri: files[index].url }] : [],
      );
      await DraftApplication.fetchDrafts(owner);
      const listAll = vi.spyOn(HomeserverService, 'listAll');
      listAll.mockClear();

      await saveNew('mine');

      expect(await listed(filesDirectory)).toEqual([]);
      // One listing checks the retained drafts before trimming, one checks shared media after all deletes.
      expect(listAll.mock.calls.filter(([{ baseDirectory }]) => baseDirectory === postsDirectory)).toHaveLength(2);
    });

    it('keeps media another draft still uses', async () => {
      await save('a', content({ attachments: [png([1])] }));
      await save('b', content({ attachments: [png([1])] }));

      await DraftApplication.commitDelete('a', remote);

      expect(await listed(filesDirectory)).toHaveLength(1);
    });

    it('deletes the homeserver copies of the drafts a new save trims', async () => {
      for (let index = 0; index <= DRAFTS_MAX_SAVED; index += 1) await saveNew(`d${index}`);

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

    it('keeps the tags and the choice of embed of a draft whose text another device changed', async () => {
      const embed = { picked: 'https://b.example/', removed: null };
      await save('a', content({ content: 'https://a.example/ https://b.example/', tags: ['mine'], embed }));
      const head = await headOf('a');
      freezeSpecClock(Date.now() + 3_600_000);
      const next = editPost(owner, head, {
        ...decodeObject(head, await HomeserverService.getBytes(head), 'post'),
        content: 'https://a.example/ https://b.example/ edited',
      });
      restoreSpecClock();
      await HomeserverService.putBlob({ url: next.url, blob: next.body });

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftApplication.get('a')).toMatchObject({
        content: 'https://a.example/ https://b.example/ edited',
        tags: ['mine'],
        embed,
      });
    });

    it.each([
      ['a picked link', { picked: 'https://b.example/', removed: null }, null],
      ['a removed one', { picked: null, removed: 'https://b.example/' }, null],
      [
        'the picked one of two',
        { picked: 'https://b.example/', removed: 'https://a.example/' },
        { picked: null, removed: 'https://a.example/' },
      ],
    ])('drops %s that the text of another device no longer holds', async (_, embed, kept) => {
      await save('a', content({ content: 'https://a.example/ https://b.example/', embed }));
      const head = await headOf('a');
      freezeSpecClock(Date.now() + 3_600_000);
      const next = editPost(owner, head, {
        ...decodeObject(head, await HomeserverService.getBytes(head), 'post'),
        content: 'https://a.example/',
      });
      restoreSpecClock();
      await HomeserverService.putBlob({ url: next.url, blob: next.body });

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftApplication.get('a')).toMatchObject({ content: 'https://a.example/', embed: kept });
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
        assert.isNotNull(trimmed);
        sync = DraftApplication.sync({ id: 'a', trimmed, ...remote });
        return read(url);
      });

      await DraftApplication.fetchDrafts(owner);
      await sync;

      expect((await DraftModel.table.get('a'))!.content).toBe('mine');
      const stored = await headOf('a');
      expect(decodeObject(stored, await HomeserverService.getBytes(stored), 'post').content).toBe('mine');
    });

    it('keeps the file a private collection uses as its cover when a draft with the same file is deleted', async () => {
      await save('a', content({ attachments: [png([1])] }));
      const [file] = await listed(filesDirectory);
      const collection = buildPost(owner, {
        kind: 'collection',
        name: 'Reading list',
        items: [],
        cover_image: file,
        root: 'private',
      });
      await HomeserverService.putBlob({ url: collection.url, blob: collection.body });

      await DraftApplication.commitDelete('a', remote);

      expect(await listed(filesDirectory)).toEqual([file]);
    });

    const replaceWithCollection = async (id: string) => {
      const previous = await headOf(id);
      const collection = buildPost(owner, { kind: 'collection', name: 'Reading list', items: [], root: 'private' });
      const head = editPost(owner, previous, collection.object);
      await HomeserverService.putBlob({ url: head.url, blob: head.body });
      await HomeserverService.deleteIdempotent(previous);
      return head.url;
    };

    it('drops a synced draft converted to a private collection without deleting the collection', async () => {
      await save('a', content());
      const collection = await replaceWithCollection('a');

      await DraftApplication.fetchDrafts(owner);

      expect(await DraftApplication.getAll()).toEqual([]);
      expect(await listed(postsDirectory)).toEqual([collection]);
    });

    it('keeps a private collection when deleting a stale draft before a fetch', async () => {
      await save('a', content());
      const collection = await replaceWithCollection('a');

      await DraftApplication.commitDelete('a', remote);

      expect(await DraftApplication.get('a')).toBeNull();
      expect(await listed(postsDirectory)).toEqual([collection]);
    });

    it('keeps an unsent edit through a fetch and saves it separately from a new collection', async () => {
      await save('a', content());
      const collection = await replaceWithCollection('a');
      const trimmed = await DraftApplication.persist('a', content({ content: 'my edit' }));

      await DraftApplication.fetchDrafts(owner);
      assert.isNotNull(trimmed);
      await DraftApplication.sync({ id: 'a', trimmed, ...remote });

      const saved = await headOf('a');
      expect(DraftNormalizer.postIdOf(saved)).not.toBe(DraftNormalizer.postIdOf(collection));
      expect(decodeObject(saved, await HomeserverService.getBytes(saved), 'post').content).toBe('my edit');
      expect(await listed(postsDirectory)).toContain(collection);
      await DraftApplication.commitDelete('a', remote);
      expect(await listed(postsDirectory)).toEqual([collection]);
    });

    it('lists no private collection', async () => {
      const collection = buildPost(owner, { kind: 'collection', name: 'Reading list', items: [], root: 'private' });
      await HomeserverService.putBlob({ url: collection.url, blob: collection.body });
      await storeOthers(2);

      await DraftApplication.fetchDrafts(owner);

      expect((await DraftApplication.getAll()).map(({ content }) => content).sort()).toEqual(['other 0', 'other 1']);
      expect(await listed(postsDirectory)).toContain(collection.url);
    });

    it('skips a draft that cannot be read, and lists it once it can be', async () => {
      await storeOthers(2);
      const [unreadable] = await listed(postsDirectory);
      const getBytes = vi.spyOn(HomeserverService, 'getBytes');
      const read = getBytes.getMockImplementation()!;
      getBytes.mockImplementation(async (url) => {
        if (url === unreadable) throw new Error('offline');
        return read(url);
      });

      await DraftApplication.fetchDrafts(owner);
      expect(await DraftModel.table.count()).toBe(1);

      getBytes.mockImplementation(read);
      await DraftApplication.fetchDrafts(owner);
      expect(await DraftModel.table.count()).toBe(2);
    });

    it('applies nothing once the account changed', async () => {
      await save('a', content());
      await HomeserverService.deleteIdempotent(await headOf('a'));

      await DraftApplication.fetchDrafts(owner, { isCurrent: () => false });

      expect(await DraftModel.table.get('a')).toBeDefined();
    });
  });
});
