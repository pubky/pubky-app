import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { AppError } from '@/libs/error/error';
import { ClientErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { HttpMethod } from '@/libs/http/http.types';
import { HomeserverService } from '@/services/homeserver/homeserver';
import { LocalModerationService } from '@/services/local/moderation/moderation';
import { NexusResourceService } from '@/services/nexus/resource/resource';
import { TagApplication } from './tag';

vi.mock('@/services/homeserver/homeserver', () => ({ HomeserverService: { request: vi.fn(), putBlob: vi.fn() } }));
vi.mock('@/services/nexus/resource/resource', () => ({
  NexusResourceService: {
    fetchTagsByUri: vi.fn(),
    fetchBatchedTags: vi.fn(),
    applyViewerTag: vi.fn(),
    getCachedTags: vi.fn(),
    getTagsReadAt: vi.fn(),
    hasCurrentTags: vi.fn(),
    hasCutTags: vi.fn(),
    subscribeTags: vi.fn(),
    hasUnconfirmedTags: vi.fn(),
    isByIdsServed: vi.fn(),
  },
}));

const URI = 'https://www.openstreetmap.org/node/240109189';
const VIEWER = 'viewer';
const TAG_URL = `pubky://${VIEWER}/pub/social/v1/tags/ABC.json`;
const BODY = new TextEncoder().encode('{"uri":"x","label":"berlin"}');
const VIEWER_TAG = { uri: URI, label: 'berlin', viewerId: VIEWER };

describe('TagApplication, external resources', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(HomeserverService.putBlob).mockResolvedValue(undefined);
    vi.mocked(HomeserverService.request).mockResolvedValue(undefined);
  });

  it('reads the tags from Nexus', async () => {
    vi.mocked(NexusResourceService.fetchTagsByUri).mockResolvedValue([]);

    await expect(TagApplication.fetchResourceTags({ uri: URI, viewerId: VIEWER })).resolves.toEqual([]);
    expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledWith({ uri: URI, viewerId: VIEWER });
  });

  describe('another link of a card in a feed (`byIdsOnly`)', () => {
    it('reads it only in the batch, with the links asked at the same moment, even before `by_ids` is known', async () => {
      const tags = [{ label: 'rock', taggers: ['a'], taggers_count: 1, relationship: false, tag_uri: null }];
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(false);
      vi.mocked(NexusResourceService.fetchBatchedTags).mockResolvedValue(tags);

      await expect(TagApplication.fetchResourceTags({ uri: URI, viewerId: VIEWER, byIdsOnly: true })).resolves.toEqual(
        tags,
      );
      expect(NexusResourceService.fetchBatchedTags).toHaveBeenCalledWith({ uri: URI, viewerId: VIEWER });
      expect(NexusResourceService.fetchTagsByUri).not.toHaveBeenCalled();
    });

    it('has no tags when the batch could not answer it (no `by_ids`): nothing else is asked', async () => {
      vi.mocked(NexusResourceService.fetchBatchedTags).mockResolvedValue(undefined);

      await expect(TagApplication.fetchResourceTags({ uri: URI, viewerId: VIEWER, byIdsOnly: true })).resolves.toEqual(
        [],
      );
      expect(NexusResourceService.fetchTagsByUri).not.toHaveBeenCalled();
    });
  });

  describe('the moderator’s label gone from a link', () => {
    const key = { uri: URI, viewerId: VIEWER };
    const label = { label: 'nudity', taggers: ['moderator'], taggers_count: 1, relationship: false };

    beforeEach(() => {
      vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue('moderator');
      vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
      vi.spyOn(LocalModerationService, 'endResourceLabels').mockResolvedValue(undefined);
      vi.mocked(NexusResourceService.hasCurrentTags).mockReturnValue(true);
      vi.mocked(NexusResourceService.hasCutTags).mockReturnValue(false);
      vi.mocked(NexusResourceService.getCachedTags).mockReturnValue([]);
      vi.mocked(NexusResourceService.getTagsReadAt).mockReturnValueOnce(3).mockReturnValue(7);
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each([
      ['its own read', {}],
      ['a batch', { byIdsOnly: true }],
    ])('is noted by %s as it answers', async (_name, how) => {
      vi.mocked(NexusResourceService.fetchBatchedTags).mockResolvedValue([]);
      await TagApplication.fetchResourceTags({ ...key, ...how });
      expect(LocalModerationService.endResourceLabels).toHaveBeenCalledExactlyOnceWith([
        { link: URI, answeredAt: 7, isReading: true },
      ]);
    });

    it.each<[string, () => void]>([
      ['the newest answer has it', () => vi.mocked(NexusResourceService.getCachedTags).mockReturnValue([label])],
      [
        'it may be the moderator’s, not listed',
        () =>
          vi
            .mocked(NexusResourceService.getCachedTags)
            .mockReturnValue([{ ...label, taggers: ['a'], taggers_count: 2 }]),
      ],
      [
        'the answer is the one there was',
        () => vi.mocked(NexusResourceService.getTagsReadAt).mockReset().mockReturnValue(7),
      ],
      ['the answer was cut', () => vi.mocked(NexusResourceService.hasCutTags).mockReturnValue(true)],
      ['the link is read again', () => vi.mocked(NexusResourceService.hasCurrentTags).mockReturnValue(false)],
      ['nothing is moderated here', () => vi.mocked(moderationConfig.getModerationId).mockReturnValue('')],
    ])('is not noted where %s', async (_name, given) => {
      given();
      await TagApplication.fetchResourceTags(key);
      expect(LocalModerationService.endResourceLabels).not.toHaveBeenCalled();
    });

    it.each([
      ['its own read', {}, false],
      ['a batch', { byIdsOnly: true }, false],
      ['an answer that was cut', {}, true],
    ])('is noted as found by %s as it answers, tried twice', async (_name, how, isCut) => {
      const keep = vi.spyOn(LocalModerationService, 'keepLabelsFound').mockRejectedValue(new Error('full'));
      vi.mocked(NexusResourceService.getCachedTags).mockReturnValue([label]);
      vi.mocked(NexusResourceService.hasCutTags).mockReturnValue(isCut);
      vi.mocked(NexusResourceService.fetchBatchedTags).mockResolvedValue([label]);
      await TagApplication.fetchResourceTags({ ...key, ...how });
      await vi.waitFor(() => expect(keep.mock.calls).toEqual(Array(2).fill([[{ link: URI, answeredAt: 7 }]])));
      expect(LocalModerationService.endResourceLabels).not.toHaveBeenCalled();
    });

    it('is noted for the resource of a card left while the link is read, also where a later answer takes the note’s place', async () => {
      const found: unknown[] = [];
      let go = () => {};
      const held = new Promise<void>((resolve) => (go = resolve));
      vi.spyOn(LocalModerationService, 'keepLabelsFound').mockImplementation(async (answers) => {
        found.push(...answers);
        if (found.length === 1) await held;
      });
      let now = 0;
      vi.mocked(NexusResourceService.getTagsReadAt).mockReset();
      vi.mocked(NexusResourceService.getTagsReadAt).mockImplementation(() => now);
      vi.mocked(NexusResourceService.getCachedTags).mockReturnValue([label]);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async () => {
        await Promise.resolve();
        now += 1;
        return [label];
      });
      const left = { links: [`${URI}/a`, `${URI}/b`], resources: [`${URI}/b`], viewerId: null };
      // Nothing of it is read: not kept
      TagApplication.keepResourceRead(left);
      await TagApplication.fetchResourceTags({ uri: `${URI}/held` });
      const read = TagApplication.fetchResourceTags({ uri: `${URI}/a` });
      TagApplication.keepResourceRead({ ...left, viewerId: 'someone-else' });
      TagApplication.keepResourceRead(left);
      await read;
      // Read again, with nothing of that card's under way any more
      await TagApplication.fetchResourceTags({ uri: `${URI}/a` });
      go();
      await vi.waitFor(() => expect(found).toHaveLength(2));
      expect(found).toEqual([
        { link: `${URI}/held`, answeredAt: 1 },
        { link: `${URI}/a`, answeredAt: 3, left: [left] },
      ]);
    });

    it('is noted in the order of the answers, one with it never in the place of the one without it before', async () => {
      const written: string[] = [];
      let go = () => {};
      const note = (kind: string) => async (answers: { link: string; answeredAt?: number }[]) => {
        written.push(...answers.map(({ link, answeredAt }) => `${kind} ${link.slice(URI.length)}@${answeredAt}`));
        if (written.length === 1) await new Promise<void>((resolve) => (go = resolve));
      };
      vi.spyOn(LocalModerationService, 'keepLabelsFound').mockImplementation(note('found'));
      vi.mocked(LocalModerationService.endResourceLabels).mockImplementation(note('gone'));
      let now = 0;
      let isLabelled = false;
      vi.mocked(NexusResourceService.getTagsReadAt).mockReset();
      vi.mocked(NexusResourceService.getTagsReadAt).mockImplementation(() => now);
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(() => (isLabelled ? [label] : []));
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async () => {
        await Promise.resolve();
        now += 1;
        return [];
      });
      for (const [name, has] of [
        ['/held', false],
        ['/a', true],
        ['/a', false],
        ['/b', false],
        ['/a', true],
      ] as const) {
        isLabelled = has;
        await TagApplication.fetchResourceTags({ uri: `${URI}${name}` });
      }
      expect(written).toEqual(['gone /held@1']);
      go();
      await vi.waitFor(() => expect(written.slice(1)).toEqual(['gone /a@3', 'gone /b@4', 'found /a@5']));
    });

    it('is noted once for the links and readers that answer while a note is written, the newest answer of each', async () => {
      let written = () => {};
      vi.mocked(LocalModerationService.endResourceLabels).mockReturnValueOnce(
        new Promise<void>((resolve) => (written = resolve)),
      );
      const times: Record<string, number> = {};
      vi.mocked(NexusResourceService.getTagsReadAt).mockReset();
      vi.mocked(NexusResourceService.getTagsReadAt).mockImplementation(({ uri }) => times[uri]);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => {
        await Promise.resolve();
        times[uri] = (times[uri] ?? 0) + 7;
        return [];
      });
      const links = ['a', 'b', 'c'].map((name) => `${URI}/${name}`);
      await TagApplication.fetchResourceTags({ uri: URI });
      for (const uri of [...links, ...links]) await TagApplication.fetchResourceTags({ uri });
      expect(LocalModerationService.endResourceLabels).toHaveBeenCalledTimes(1);

      written();
      await vi.waitFor(() => expect(LocalModerationService.endResourceLabels).toHaveBeenCalledTimes(2));
      expect(LocalModerationService.endResourceLabels).toHaveBeenLastCalledWith(
        links.map((link) => ({ link, answeredAt: 14, isReading: true })),
      );
    });

    it('is noted by a second try, and the read left as it is where that fails too', async () => {
      vi.mocked(NexusResourceService.fetchTagsByUri).mockResolvedValue([]);
      vi.mocked(LocalModerationService.endResourceLabels).mockRejectedValue(new Error('full'));
      await expect(TagApplication.fetchResourceTags(key)).resolves.toEqual([]);
      await vi.waitFor(() => expect(LocalModerationService.endResourceLabels).toHaveBeenCalledTimes(2));
    });
  });

  describe('a link read with its other spellings', () => {
    const SHARE = `${URI}/u`;
    const tag = (label: string, taggers: string[], extra = {}) => ({
      label,
      taggers,
      taggers_count: taggers.length,
      relationship: false,
      tag_uri: null,
      ...extra,
    });
    const answers: Record<string, ReturnType<typeof tag>[]> = {
      [URI]: [tag('punk', ['a'])],
      [SHARE]: [tag('punk', ['b']), tag('rock', [VIEWER], { relationship: true, tag_uri: TAG_URL })],
    };

    beforeEach(() => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(true);
    });

    it('reads the link alone on a Nexus without `by_ids`, once its own read found that out', async () => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(false);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);

      await expect(TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE] })).resolves.toEqual(answers[URI]);
      expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledTimes(1);
    });

    it('reads the spellings once the link’s own read found `by_ids` served', async () => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValueOnce(false).mockReturnValue(true);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);

      const tags = await TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE] });

      expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledTimes(2);
      expect(tags.map((entry) => entry.label)).toEqual(['punk', 'rock']);
    });

    it('reads the spellings on a Nexus without `by_ids` with `spellingsByUri` (the resource page)', async () => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(false);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);

      await TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE], spellingsByUri: true });

      expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledTimes(2);
    });

    it('reads every spelling and merges their tags', async () => {
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);

      const tags = await TagApplication.fetchResourceTags({ uri: URI, viewerId: VIEWER, spellings: [SHARE] });

      expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledTimes(2);
      expect(tags.map((entry) => [entry.label, entry.taggers_count, entry.relationship])).toEqual([
        ['punk', 2, false],
        ['rock', 1, true],
      ]);
    });

    it('leaves out a spelling whose read failed, and fails only when every read did', async () => {
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => {
        if (uri === SHARE) throw new Error('down');
        return answers[uri];
      });
      await expect(TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE] })).resolves.toEqual(answers[URI]);

      vi.mocked(NexusResourceService.fetchTagsByUri).mockRejectedValue(new Error('down'));
      await expect(TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE] })).rejects.toThrow('down');
    });

    it('keeps a link’s last answer when a fresh read of it fails', async () => {
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => {
        if (uri === URI) throw new Error('429');
        return answers[uri];
      });
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(({ uri }) =>
        uri === URI ? answers[URI] : undefined,
      );

      const tags = await TagApplication.fetchResourceTags({
        uri: URI,
        viewerId: VIEWER,
        spellings: [SHARE],
        fresh: true,
      });

      expect(tags.find((entry) => entry.label === 'punk')?.taggers_count).toBe(2);
    });

    it('follows every spelling’s answer, merged with the answers read so far', () => {
      const listeners: (() => void)[] = [];
      const unsubscribe = vi.fn();
      vi.mocked(NexusResourceService.subscribeTags).mockImplementation((_key, listener) => {
        listeners.push(() => listener([]));
        return unsubscribe;
      });
      const cached: Record<string, ReturnType<typeof tag>[] | undefined> = { [URI]: answers[URI] };
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(({ uri }) => cached[uri]);
      const listener = vi.fn();

      const stop = TagApplication.subscribeResourceTags({ uri: URI, viewerId: VIEWER, spellings: [SHARE] }, listener);
      listeners[0]();
      // The spelling not read (or whose read failed) is left out.
      expect(listener).toHaveBeenLastCalledWith(answers[URI]);
      cached[SHARE] = answers[SHARE];
      listeners[1]();
      expect(listener).toHaveBeenLastCalledWith([
        expect.objectContaining({ label: 'punk', taggers_count: 2 }),
        expect.objectContaining({ label: 'rock' }),
      ]);
      stop();
      expect(unsubscribe).toHaveBeenCalledTimes(2);
    });

    it('merges what is known of the spellings it does not ask for on a Nexus without `by_ids`', async () => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(false);
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(({ uri }) => answers[uri]);

      const tags = await TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE] });

      expect(NexusResourceService.fetchTagsByUri).toHaveBeenCalledTimes(1);
      expect(tags.map((entry) => entry.label)).toEqual(['punk', 'rock']);
    });

    it('merges the newest answer of each link, not the one its own read got', async () => {
      const newest: Record<string, ReturnType<typeof tag>[]> = { ...answers, [URI]: [tag('newer', ['c'])] };
      vi.mocked(NexusResourceService.fetchTagsByUri).mockImplementation(async ({ uri }) => answers[uri]);
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(({ uri }) => newest[uri]);

      const tags = await TagApplication.fetchResourceTags({ uri: URI, spellings: [SHARE], spellingsByUri: true });

      expect(tags.map((entry) => [entry.label, entry.taggers])).toEqual([
        ['newer', ['c']],
        ['punk', ['b']],
        ['rock', [VIEWER]],
      ]);
    });

    it('has an unread link while any spelling is without its last read’s answer', () => {
      const current = new Set([URI]);
      vi.mocked(NexusResourceService.hasCurrentTags).mockImplementation(({ uri }) => current.has(uri));

      expect(TagApplication.hasUnreadResourceTags({ uri: URI, viewerId: VIEWER, spellings: [SHARE] })).toBe(true);
      current.add(SHARE);
      expect(TagApplication.hasUnreadResourceTags({ uri: URI, viewerId: VIEWER, spellings: [SHARE] })).toBe(false);
    });

    it('has an unread link while the answer of one was cut', () => {
      vi.mocked(NexusResourceService.hasCurrentTags).mockReturnValue(true);
      vi.mocked(NexusResourceService.hasCutTags).mockImplementation(({ uri }) => uri === SHARE);

      expect(TagApplication.hasUnreadResourceTags({ uri: URI, viewerId: VIEWER, spellings: [SHARE] })).toBe(true);
      expect(TagApplication.hasUnreadResourceTags({ uri: URI, viewerId: VIEWER })).toBe(false);
      vi.mocked(NexusResourceService.hasCutTags).mockReturnValue(false);
    });

    it('has an unread link where the spellings are not asked for, unless they are read by link', () => {
      vi.mocked(NexusResourceService.isByIdsServed).mockReturnValue(false);
      vi.mocked(NexusResourceService.hasCurrentTags).mockReturnValue(true);
      const read = { uri: URI, viewerId: VIEWER, spellings: [SHARE] };

      expect(TagApplication.hasUnreadResourceTags(read)).toBe(true);
      expect(TagApplication.hasUnreadResourceTags({ ...read, spellingsByUri: true })).toBe(false);
      expect(TagApplication.hasUnreadResourceTags({ uri: URI, viewerId: VIEWER })).toBe(false);
    });

    it('names the spellings the viewer’s tag is on, with their files', () => {
      vi.mocked(NexusResourceService.getCachedTags).mockImplementation(({ uri }) => answers[uri]);

      expect(TagApplication.getViewerResourceTagLinks({ uris: [URI, SHARE], viewerId: VIEWER, label: 'Rock' })).toEqual(
        [{ uri: SHARE, tagUri: TAG_URL }],
      );
      expect(TagApplication.getViewerResourceTagLinks({ uris: [URI, SHARE], viewerId: VIEWER, label: 'punk' })).toEqual(
        [],
      );
    });

    it('has an unconfirmed write when any spelling has one', () => {
      vi.mocked(NexusResourceService.hasUnconfirmedTags).mockImplementation(({ uri }) => uri === SHARE);

      expect(TagApplication.hasUnconfirmedResourceTags({ uri: URI, spellings: [SHARE] })).toBe(true);
      expect(TagApplication.hasUnconfirmedResourceTags({ uri: URI })).toBe(false);
    });
  });

  it('PUTs the built tag, then applies it to the shared Nexus answer', async () => {
    await TagApplication.commitCreateResource({ tagUrl: TAG_URL, tagBody: BODY }, VIEWER_TAG);

    expect(HomeserverService.putBlob).toHaveBeenCalledWith({ url: TAG_URL, blob: BODY });
    expect(NexusResourceService.applyViewerTag).toHaveBeenCalledWith({ ...VIEWER_TAG, tagUri: TAG_URL }, true);
  });

  it('applies nothing when the PUT fails', async () => {
    vi.mocked(HomeserverService.putBlob).mockRejectedValue(new Error('down'));

    await expect(TagApplication.commitCreateResource({ tagUrl: TAG_URL, tagBody: BODY }, VIEWER_TAG)).rejects.toThrow(
      'down',
    );
    expect(NexusResourceService.applyViewerTag).not.toHaveBeenCalled();
  });

  it('writes nothing for a session that ended', async () => {
    await TagApplication.commitCreateResource({ tagUrl: TAG_URL, tagBody: BODY, isCurrent: () => false }, VIEWER_TAG);
    await TagApplication.commitDeleteResource(
      { tagUri: TAG_URL, isCurrent: () => false, canWrite: () => true },
      VIEWER_TAG,
    );

    expect(HomeserverService.putBlob).not.toHaveBeenCalled();
    expect(HomeserverService.request).not.toHaveBeenCalled();
  });

  it('DELETEs the tag file, then drops it from the shared Nexus answer', async () => {
    await TagApplication.commitDeleteResource({ tagUri: TAG_URL, canWrite: () => true }, VIEWER_TAG);

    expect(HomeserverService.request).toHaveBeenCalledWith({
      method: HttpMethod.DELETE,
      url: TAG_URL,
      notFoundOk: true,
    });
    expect(NexusResourceService.applyViewerTag).toHaveBeenCalledWith(VIEWER_TAG, false);
  });

  it('DELETEs a second file of the same tag too, once', async () => {
    const other = TAG_URL.replace(/[^/]+\.json$/, 'OTHER.json');

    await TagApplication.commitDeleteResource({ tagUri: TAG_URL, alsoTagUri: other, canWrite: () => true }, VIEWER_TAG);
    await TagApplication.commitDeleteResource(
      { tagUri: TAG_URL, alsoTagUri: TAG_URL, canWrite: () => true },
      VIEWER_TAG,
    );

    // The second file first: a failure on the file Nexus reports leaves the tag as it was.
    expect(vi.mocked(HomeserverService.request).mock.calls.map(([request]) => request.url)).toEqual([
      other,
      TAG_URL,
      TAG_URL,
    ]);
  });

  it('refuses both files when the session cannot write one of them', async () => {
    await expect(
      TagApplication.commitDeleteResource(
        { tagUri: TAG_URL, alsoTagUri: 'pubky://x/pub/other/tags/1', canWrite: (file) => file === TAG_URL },
        VIEWER_TAG,
      ),
    ).rejects.toBeInstanceOf(AppError);
    expect(HomeserverService.request).not.toHaveBeenCalled();
  });

  it('treats an already absent tag file as deleted', async () => {
    await expect(
      TagApplication.commitDeleteResource({ tagUri: TAG_URL, canWrite: () => true }, VIEWER_TAG),
    ).resolves.toBeUndefined();

    // `notFoundOk`: the service resolves the DELETE's own 404, before an error exists.
    expect(HomeserverService.request).toHaveBeenCalledWith({
      method: HttpMethod.DELETE,
      url: TAG_URL,
      notFoundOk: true,
    });
    expect(NexusResourceService.applyViewerTag).toHaveBeenCalledWith(VIEWER_TAG, false);
  });

  it('keeps the tag when credential refresh rejects the DELETE with a 404', async () => {
    const notFound = new AppError({
      category: ErrorCategory.Client,
      code: ClientErrorCode.NOT_FOUND,
      message: 'Grant not found',
      service: ErrorService.Homeserver,
      operation: 'request',
      context: { statusCode: 404 },
    });
    vi.mocked(HomeserverService.request).mockRejectedValue(notFound);

    await expect(
      TagApplication.commitDeleteResource({ tagUri: TAG_URL, canWrite: () => true }, VIEWER_TAG),
    ).rejects.toBe(notFound);
    expect(NexusResourceService.applyViewerTag).not.toHaveBeenCalled();
  });

  it('refuses a tag file the session cannot write', async () => {
    await expect(
      TagApplication.commitDeleteResource({ tagUri: TAG_URL, canWrite: () => false }, VIEWER_TAG),
    ).rejects.toBeInstanceOf(AppError);
    expect(HomeserverService.request).not.toHaveBeenCalled();
  });
});
