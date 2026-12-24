import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/database/franky/franky';
import type { AppError } from '@/libs/error/error';
import { DatabaseErrorCode } from '@/libs/error/error.codes';
import { Logger } from '@/libs/logger/logger';
import * as errorReporting from '@/libs/observability/sentry';
import { ModerationModel } from '@/models/moderation/moderation';
import { toLinkRecordId, toResourceRecordId } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { LocalModerationService } from '@/services/local/moderation/moderation';

describe('LocalModerationService', () => {
  beforeEach(async () => {
    await db.initialize();
    await db.transaction('rw', [ModerationModel.table], async () => {
      await ModerationModel.table.clear();
    });
  });

  describe('setUnblur', () => {
    it('should set is_blurred to false for posts', async () => {
      const postId = 'author:post1';
      await ModerationModel.upsert({
        id: postId,
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      await LocalModerationService.setUnBlur(postId);

      const record = await ModerationModel.table.get(postId);
      expect(record).toBeTruthy();
      expect(record!.is_blurred).toBe(false);
    });

    it('should set is_blurred to false for profiles', async () => {
      const profileId = 'pk:user1';
      await ModerationModel.upsert({
        id: profileId,
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: Date.now(),
      });

      await LocalModerationService.setUnBlur(profileId);

      const record = await ModerationModel.table.get(profileId);
      expect(record).toBeTruthy();
      expect(record!.is_blurred).toBe(false);
    });

    it('should do nothing if item is not in moderation table', async () => {
      const postId = 'author:post1';

      await LocalModerationService.setUnBlur(postId);

      const record = await ModerationModel.table.get(postId);
      expect(record).toBeUndefined();
    });
  });

  describe('getModerationRecord', () => {
    it('should return null when record does not exist', async () => {
      const postId = 'author:post1';

      const result = await LocalModerationService.getModerationRecord(postId);

      expect(result).toBeNull();
    });

    it('should return record when it exists', async () => {
      const postId = 'author:post1';
      await ModerationModel.upsert({
        id: postId,
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const result = await LocalModerationService.getModerationRecord(postId);

      expect(result).toBeTruthy();
      expect(result!.id).toBe(postId);
      expect(result!.is_blurred).toBe(true);
    });

    it('should return correct record for specific post', async () => {
      const postId1 = 'author:post1';
      const postId2 = 'author:post2';
      await ModerationModel.upsert({
        id: postId1,
        type: ModerationType.POST,
        is_blurred: false,
        created_at: Date.now(),
      });
      await ModerationModel.upsert({
        id: postId2,
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const result1 = await LocalModerationService.getModerationRecord(postId1);
      const result2 = await LocalModerationService.getModerationRecord(postId2);

      expect(result1!.is_blurred).toBe(false);
      expect(result2!.is_blurred).toBe(true);
    });

    it('should return null when type filter does not match', async () => {
      const postId = 'author:post1';
      await ModerationModel.upsert({
        id: postId,
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const result = await LocalModerationService.getModerationRecord(postId, ModerationType.PROFILE);

      expect(result).toBeNull();
    });

    it('should return record when type filter matches', async () => {
      const profileId = 'pk:user1';
      await ModerationModel.upsert({
        id: profileId,
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: Date.now(),
      });

      const result = await LocalModerationService.getModerationRecord(profileId, ModerationType.PROFILE);

      expect(result).toBeTruthy();
      expect(result!.id).toBe(profileId);
      expect(result!.type).toBe(ModerationType.PROFILE);
    });
  });

  describe('getModerationRecords', () => {
    it('should return all records when no type filter', async () => {
      await ModerationModel.upsert({
        id: 'pk:user1',
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: Date.now(),
      });
      await ModerationModel.upsert({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const results = await LocalModerationService.getModerationRecords(['pk:user1', 'author:post1']);

      expect(results).toHaveLength(2);
      expect(results.map((r) => r.id)).toContain('pk:user1');
      expect(results.map((r) => r.id)).toContain('author:post1');
    });

    it('should return only profile records when filtered by type', async () => {
      await ModerationModel.upsert({
        id: 'pk:user1',
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: Date.now(),
      });
      await ModerationModel.upsert({
        id: 'pk:user2',
        type: ModerationType.PROFILE,
        is_blurred: false,
        created_at: Date.now(),
      });
      await ModerationModel.upsert({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const results = await LocalModerationService.getModerationRecords(
        ['pk:user1', 'pk:user2', 'author:post1'],
        ModerationType.PROFILE,
      );

      expect(results).toHaveLength(2);
      expect(results.map((r) => r.id)).toContain('pk:user1');
      expect(results.map((r) => r.id)).toContain('pk:user2');
      expect(results.map((r) => r.id)).not.toContain('author:post1');
    });

    it('should return only post records when filtered by type', async () => {
      await ModerationModel.upsert({
        id: 'pk:user1',
        type: ModerationType.PROFILE,
        is_blurred: true,
        created_at: Date.now(),
      });
      await ModerationModel.upsert({
        id: 'author:post1',
        type: ModerationType.POST,
        is_blurred: true,
        created_at: Date.now(),
      });

      const results = await LocalModerationService.getModerationRecords(
        ['pk:user1', 'author:post1'],
        ModerationType.POST,
      );

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('author:post1');
    });
  });

  describe('the records of a resource', () => {
    const own = 'https://example.com/a';
    const share = 'https://share.example/a';
    const third = 'https://third.example/a';
    const both = [share, own];
    const get = (resource: string, link: string) => ModerationModel.table.get(toResourceRecordId(resource, link));
    /** Every record but those of the links themselves. */
    const count = () => ModerationModel.table.where('type').notEqual(ModerationType.RESOURCE_LINK).count();
    const getGone = (link: string) => ModerationModel.table.get(toLinkRecordId(link));
    const put = (resource: string, link: string, isBlurred: boolean, foundAt?: number, more: object = {}) =>
      ModerationModel.table.put({
        id: toResourceRecordId(resource, link),
        type: ModerationType.RESOURCE,
        link,
        is_blurred: isBlurred,
        created_at: 1,
        ...(foundAt && { found_at: foundAt }),
        ...more,
      });

    it('should be one per link with the label, blurred, under each link of the resource', async () => {
      await LocalModerationService.syncResource(both, both, [{ link: share, foundAt: 5 }, { link: own }]);

      for (const resource of both) {
        expect(await get(resource, share)).toMatchObject({
          type: ModerationType.RESOURCE,
          link: share,
          is_blurred: true,
          found_at: 5,
        });
        expect((await get(resource, own))!.found_at).toBeUndefined();
      }
      expect(await count()).toBe(4);
    });

    it('should write nothing where no label is found and none is stored', async () => {
      await LocalModerationService.syncResource(both, both);
      expect(await count()).toBe(0);
    });

    it('should leave a blur as last found, and keep with a reveal when its label was found again', async () => {
      await put(own, own, false, 5);
      await put(own, share, true, 5);
      const before = await ModerationModel.table.toArray();

      await LocalModerationService.syncResource([own], both, [
        { link: own, foundAt: 4 },
        { link: share, foundAt: 4 },
      ]);
      expect(await ModerationModel.table.toArray()).toEqual(before);

      await LocalModerationService.syncResource([own], both, [
        { link: own, foundAt: 9 },
        { link: share, foundAt: 9 },
      ]);
      expect(await get(own, own)).toMatchObject({ is_blurred: false, found_at: 9, revealed_at: 5, created_at: 1 });
      expect(await get(own, share)).toMatchObject({ is_blurred: true, found_at: 9, created_at: 1 });
    });

    describe('of a link that only answered with the label, with no card there to store it', () => {
      beforeEach(() => LocalModerationService.keepLabelsFound([{ link: own, answeredAt: 5 }]));

      it('should be none, but when the link last had it, the latest answer', async () => {
        await LocalModerationService.keepLabelsFound([
          { link: own, answeredAt: 4 },
          { link: share, answeredAt: 6 },
        ]);
        expect(await count()).toBe(0);
        expect(await getGone(own)).toMatchObject({ type: ModerationType.RESOURCE_LINK, link: own, found_at: 5 });
        expect((await getGone(own))!.gone_at).toBeUndefined();
        expect(await getGone(share)).toMatchObject({ found_at: 6 });
      });

      it.each([{}, { isReading: true }])(
        'should be none by that answer after one without it, nor a tap (%j)',
        async (how) => {
          await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 8, ...how }]);
          expect(await getGone(own)).toMatchObject({ found_at: 5, gone_at: 8 });
          await LocalModerationService.syncResource(both, both, [{ link: own, foundAt: 5 }]);
          await LocalModerationService.revealResource(both, [{ link: own, foundAt: 5 }]);
          expect(await count()).toBe(0);
          // Found again: stored, and gone again by the next answer without it
          await LocalModerationService.keepLabelsFound([{ link: own, answeredAt: 10 }]);
          await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 10 }]);
          expect(await get(own, own)).toMatchObject({ is_blurred: true });
          await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 12, ...how }]);
          expect(await getGone(own)).toMatchObject({ found_at: 10, gone_at: 12 });
        },
      );

      it.each([
        ['that is still there', [{ link: own, answeredAt: 5 }], [], { is_blurred: false, is_shown_along: true }],
        ['whose label no answer is known to have', [], [], { is_blurred: true }],
        [
          'that an answer since has ended',
          [{ link: own, answeredAt: 5 }],
          [{ link: own, answeredAt: 6, isReading: true }],
          { is_blurred: true },
        ],
      ])('should be stored for a resource left before, beside a reveal %s', async (_on, found, gone, expected) => {
        await ModerationModel.table.clear();
        await LocalModerationService.keepLabelsFound(found);
        await LocalModerationService.revealResource([own], [{ link: own, foundAt: 5 }]);
        await LocalModerationService.endResourceLabels(gone);
        // Found again after that, which its reveal is not of
        if (gone.length > 0) await LocalModerationService.keepLabelsFound([{ link: own, answeredAt: 7 }]);
        await LocalModerationService.keepLabelsFound([
          { link: share, answeredAt: 8, left: [{ links: both, resources: [own] }] },
        ]);
        expect(await get(own, share)).toMatchObject({ found_at: 8, ...expected });
      });

      it('should be over by an answer without it, also where it was found at a time still to come', async () => {
        const ahead = Date.now() + 60_000;
        await LocalModerationService.keepLabelsFound([{ link: own, answeredAt: ahead }]);
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 9 }]);
        expect(await getGone(own)).toMatchObject({ found_at: 9, gone_at: 9 });
      });

      it('should keep an answer without it from before it too, which says nothing of it, and each kind once', async () => {
        const upsert = vi.spyOn(ModerationModel, 'upsert');
        await LocalModerationService.endResourceLabels([{ link: own }]);
        expect(upsert).not.toHaveBeenCalled();
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 4 }]);
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 3 }]);
        expect(await count()).toBe(0);
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 5 }]);
        expect(await count()).toBe(1);
        upsert.mockClear();
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 4 }]);
        expect(upsert).not.toHaveBeenCalled();
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 8 }]);
        expect(await count()).toBe(0);
        upsert.mockClear();
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 9 }]);
        expect(upsert).not.toHaveBeenCalled();
      });
    });

    describe('of a link whose label was removed with its records', () => {
      beforeEach(async () => {
        await put(own, own, false, 5);
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 10 }]);
      });

      it('should keep since when it is gone, the latest answer, once per link and nothing where none was stored', async () => {
        expect(await count()).toBe(0);
        expect(await getGone(own)).toMatchObject({ link: own, gone_at: 10 });
        await put(third, own, true, 6);
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 8 }]);
        expect(await getGone(own)).toMatchObject({ gone_at: 10 });
        await put(third, own, true, 11);
        await LocalModerationService.endResourceLabels([
          { link: own, answeredAt: 12 },
          { link: share, answeredAt: 12 },
        ]);
        expect(await getGone(own)).toMatchObject({ gone_at: 12 });
        expect(await getGone(share)).toBeUndefined();
        expect(await ModerationModel.table.count()).toBe(1);
      });

      it.each([undefined, 5, 9])(
        'should store neither it nor a reveal of it as found at %s, before that',
        async (foundAt) => {
          await LocalModerationService.syncResource(both, both, [{ link: own, foundAt }]);
          await LocalModerationService.syncResource(both, both, [{ link: own, foundAt, isRevealed: true }]);
          await LocalModerationService.revealResource(both, [{ link: own, foundAt }]);
          expect(await count()).toBe(0);
        },
      );

      it('should store one found after that answer, and its reveal, but none of the very same time', async () => {
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 10 }]);
        await LocalModerationService.revealResource([own], [{ link: own, foundAt: 10 }]);
        expect(await count()).toBe(0);
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 11 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: true, found_at: 11 });
        await LocalModerationService.revealResource([own], [{ link: own, foundAt: 11 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: false, found_at: 11 });
      });

      it('should blur one found after it by a card that shows a tap from before it', async () => {
        await LocalModerationService.syncResource(
          [own],
          [own],
          [{ link: own, foundAt: 12, isRevealed: true, revealedAt: 5 }],
        );
        expect(await get(own, own)).toMatchObject({ is_blurred: true, found_at: 12 });
      });

      it('should say nothing where the clock was set back since', async () => {
        await put(own, own, true, 5);
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: Date.now() + 60_000 }]);
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: Date.now() }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: true });
      });
    });

    it.each(['the blur', 'the reveal'])(
      'should add another link’s label beside %s there is, saying nothing of it',
      async (kept) => {
        await put(own, own, kept === 'the blur');
        await LocalModerationService.syncResource(both, both, [{ link: share, foundAt: 7 }]);

        for (const resource of both) {
          expect(await get(resource, own)).toMatchObject({ is_blurred: kept === 'the blur' });
          expect(await get(resource, share)).toMatchObject({ is_blurred: true, found_at: 7 });
        }
        // An answer of the own link alone ends its own label only
        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 9 }]);
        expect(await get(own, own)).toBeUndefined();
        expect(await get(own, share)).toMatchObject({ is_blurred: true });
        expect(await count()).toBe(2);
      },
    );

    it('should keep what was stored before the own link was known under that link too, a reveal over a blur', async () => {
      await put(share, share, false, 3);
      await put(own, share, true, 8);
      await LocalModerationService.syncResource(both, both);
      expect(await get(own, share)).toMatchObject({ is_blurred: false });
      expect(await get(share, share)).toMatchObject({ is_blurred: false });
    });

    it('should take a label stored for one of its links alone as found, not as revealed', async () => {
      await put(third, third, false, 3);
      await LocalModerationService.syncResource([own], [own, third]);
      expect(await get(own, third)).toMatchObject({ is_blurred: true, found_at: 3 });
      expect(await get(third, third)).toMatchObject({ is_blurred: false });
    });

    it('should store a label found revealed where the viewer has seen it', async () => {
      await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 3, isRevealed: true }]);
      expect(await get(own, own)).toMatchObject({ is_blurred: false, found_at: 3 });
    });

    it('should store a label shown along as a blur where the reveal it was shown with has ended meanwhile', async () => {
      const along = { link: share, foundAt: 4, isRevealed: true, isShownAlong: true };
      await LocalModerationService.syncResource([own], [own, share], [along]);
      expect(await get(own, share)).toMatchObject({ is_blurred: true, found_at: 4 });
      expect((await get(own, share))!.is_shown_along).toBeUndefined();

      // With the reveal among what is found, whichever comes first
      await LocalModerationService.syncResource([third], [third, share], [along, { link: third, isRevealed: true }]);
      expect(await get(third, share)).toMatchObject({ is_blurred: false, is_shown_along: true });
    });

    it('should blur a label shown along once the last one tapped on the resource ends', async () => {
      const shown = { isRevealed: true, isShownAlong: true };
      await put(own, own, false, 3);
      await LocalModerationService.syncResource(both, both, [
        { link: share, foundAt: 4, ...shown },
        { link: third, foundAt: 4, ...shown },
      ]);
      expect(await get(share, share)).toMatchObject({ is_blurred: false, is_shown_along: true });
      await LocalModerationService.revealResource(both, [{ link: third }]);
      expect((await get(own, third))!.is_shown_along).toBeUndefined();

      // An answer from before the label was found ends neither
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 2 }]);
      expect(await get(own, share)).toMatchObject({ is_blurred: false });

      // The third link's, tapped since, is left; then none is
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 5 }]);
      for (const resource of both) expect(await get(resource, share)).toMatchObject({ is_blurred: false });
      await LocalModerationService.endResourceLabels([{ link: third, answeredAt: 5 }]);
      for (const resource of both) {
        expect(await get(resource, share)).toMatchObject({ is_blurred: true, found_at: 4 });
        expect((await get(resource, share))!.is_shown_along).toBeUndefined();
      }
    });

    it('should blur a label shown along also where a blur of that one, found since, is left', async () => {
      await put(own, own, false, 3);
      await put(third, own, true, 9);
      await LocalModerationService.syncResource([own], both, [
        { link: share, foundAt: 4, isRevealed: true, isShownAlong: true },
      ]);
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 5 }]);
      expect(await get(third, own)).toBeTruthy();
      expect(await get(own, share)).toMatchObject({ is_blurred: true });
    });

    it('should reveal the labels named alone, under each link, stored before or not', async () => {
      await put(own, own, true, 3);
      await put(own, third, true, 3);
      await LocalModerationService.revealResource(both, [{ link: own, foundAt: 2 }, { link: share }]);

      for (const resource of both) {
        expect(await get(resource, own)).toMatchObject({ is_blurred: false, found_at: 3 });
        expect(await get(resource, share)).toMatchObject({ is_blurred: false });
      }
      expect(await get(own, third)).toMatchObject({ is_blurred: true });
      expect(await count()).toBe(5);
    });

    it('should reveal a label known from its record alone only while that is stored', async () => {
      await put(own, own, true);
      await LocalModerationService.revealResource(both, [
        { link: own, isStoredOnly: true },
        { link: third, isStoredOnly: true },
      ]);
      expect(await get(share, own)).toMatchObject({ is_blurred: false });
      expect(await count()).toBe(2);

      await LocalModerationService.endResourceLabels([{ link: own }]);
      await LocalModerationService.revealResource(both, [{ link: own, isStoredOnly: true }]);
      expect(await count()).toBe(0);
    });

    it('should end a label for every resource, blurred or revealed, and leave the others', async () => {
      const post = { id: 'author:post1', type: ModerationType.POST, is_blurred: false, created_at: 1 };
      await ModerationModel.table.put(post);
      await put(own, share, true);
      await put(share, share, false);
      await put(third, share, true);
      await put(own, own, false);

      await LocalModerationService.endResourceLabels([{ link: share }, { link: 'author:post1' }]);

      expect(await count()).toBe(2);
      expect(await get(own, own)).toBeTruthy();
      expect(await ModerationModel.table.get(post.id)).toEqual(post);
    });

    it('should not end a label found since the answer without it, but for a time still to come', async () => {
      await put(own, own, true, 20);
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 10 }]);
      expect(await get(own, own)).toBeTruthy();
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 21 }]);
      expect(await count()).toBe(0);

      // The clock was set back since
      await put(own, own, true, Date.now() + 60_000);
      await LocalModerationService.endResourceLabels([{ link: own, answeredAt: Date.now() }]);
      expect(await count()).toBe(0);
    });

    it.each([
      ['blurred', false],
      ['shown along with another reveal of the viewer’s', true],
    ])(
      'should end a reveal by an answer from before its label was found again, that label left %s',
      async (_n, isBeside) => {
        for (const resource of both) await put(resource, own, false, 20, { revealed_at: 10 });
        // Of another resource, revealed later there; and a blur found since
        await put(third, own, false, 20);
        await put(third, share, true, 20);
        if (isBeside) for (const resource of both) await put(resource, share, false, 5);

        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 9 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: false, revealed_at: 10 });

        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 15 }]);
        for (const resource of both) {
          const record = (await get(resource, own))!;
          expect(record).toMatchObject({ is_blurred: !isBeside, found_at: 20 });
          expect([record.is_shown_along, record.revealed_at]).toEqual([isBeside || undefined, undefined]);
        }
        expect(await get(third, own)).toMatchObject({ is_blurred: false, found_at: 20 });
        expect(await get(third, share)).toMatchObject({ is_blurred: true });
      },
    );

    describe('an answer without the label while the resource’s other links are still read', () => {
      const note = (answeredAt: number, link = own) =>
        LocalModerationService.endResourceLabels([{ link, answeredAt, isReading: true }]);

      it('should be kept with every record of it, the latest one, and leave each as it is', async () => {
        for (const resource of both) await put(resource, own, false, 5);
        await put(third, own, true, 5);
        await put(own, share, false, 5, { is_shown_along: true });
        for (const answeredAt of [4, 10, 8]) {
          await note(answeredAt);
          await note(answeredAt, share);
        }
        for (const resource of both) {
          expect(await get(resource, own)).toMatchObject({ is_blurred: false, found_at: 5, gone_at: 10 });
        }
        expect(await get(third, own)).toMatchObject({ is_blurred: true, found_at: 5, gone_at: 10 });
        expect(await get(own, share)).toMatchObject({ is_blurred: false, is_shown_along: true, gone_at: 10 });

        await LocalModerationService.endResourceLabels([{ link: own, answeredAt: 10 }]);
        // Blurred, as no reveal is left beside it
        expect(await count()).toBe(1);
        expect(await get(own, share)).toMatchObject({ is_blurred: true });
      });

      it('should end a reveal of the label from before that is made only after it', async () => {
        await put(own, own, true, 5);
        await note(10);
        await LocalModerationService.revealResource([own], [{ link: own, foundAt: 5 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: false, gone_at: 10 });
        await LocalModerationService.syncResource([own], [own], [{ link: own, foundAt: 20 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: true, found_at: 20 });
      });

      it('should leave a label shown along beside it as it is while another resource’s label ends', async () => {
        await put(own, own, false, 5);
        await put(own, share, false, 5, { is_shown_along: true });
        await put(third, third, true, 5);
        await note(10);
        await LocalModerationService.endResourceLabels([{ link: third, answeredAt: 20 }]);
        expect(await get(own, share)).toMatchObject({ is_blurred: false, is_shown_along: true });
      });

      it('should end the reveal once the label is found after it, and not by a finding from before', async () => {
        await put(own, own, false, 5);
        await put(own, share, false, 5, { is_shown_along: true });
        await note(10);
        await LocalModerationService.syncResource(both, [own], [{ link: own, foundAt: 8 }]);
        for (const resource of both) {
          expect(await get(resource, own)).toMatchObject({
            is_blurred: false,
            found_at: 8,
            revealed_at: 5,
            gone_at: 10,
          });
        }

        await LocalModerationService.syncResource(both, [own], [{ link: own, foundAt: 20 }]);
        for (const resource of both) {
          const record = (await get(resource, own))!;
          expect(record).toMatchObject({ is_blurred: true, found_at: 20 });
          expect([record.is_shown_along, record.revealed_at, record.gone_at]).toEqual([
            undefined,
            undefined,
            undefined,
          ]);
        }
        expect(await get(own, share)).toMatchObject({ is_blurred: true });

        await LocalModerationService.revealResource([own], [{ link: own, foundAt: 20 }]);
        expect(await get(own, own)).toMatchObject({ is_blurred: false, found_at: 20 });
      });

      it('should not show the label found after it for another reveal whose label is gone as well', async () => {
        for (const link of both) {
          await put(own, link, false, 5);
          await note(10, link);
        }
        await LocalModerationService.syncResource([own], both, [{ link: share, foundAt: 20 }]);
        expect(await get(own, share)).toMatchObject({ is_blurred: true, found_at: 20 });
        expect(await get(own, own)).toMatchObject({ is_blurred: false, gone_at: 10 });
      });

      it('should end at once the reveal of a label found again since', async () => {
        await put(own, own, false, 20, { revealed_at: 5 });
        await note(10);
        expect(await get(own, own)).toMatchObject({ is_blurred: true, found_at: 20 });
      });
    });

    it('should reveal a label as the card knew it: one found since by another reader is not of that tap', async () => {
      await put(own, own, true, 20);
      await LocalModerationService.revealResource([own], [{ link: own, foundAt: 10 }]);
      expect(await get(own, own)).toMatchObject({ is_blurred: false, found_at: 20, revealed_at: 10 });

      // Tapped again, on a card that knows of it
      await LocalModerationService.revealResource([own], [{ link: own, foundAt: 20 }]);
      expect((await get(own, own))!.revealed_at).toBeUndefined();
    });

    it('should open no write where no label is to end', async () => {
      await put(own, own, true);
      const write = vi.spyOn(db, 'transaction');
      await LocalModerationService.endResourceLabels([{ link: share }]);
      expect(write).not.toHaveBeenCalled();
      write.mockRestore();
    });

    it('should be read under its own links and, for its other ones, as each stored it itself', async () => {
      await put(own, share, true);
      await put(share, own, true);
      await put(third, third, true);
      await put(third, own, true);
      // A link that begins as another does is another link
      await put(`${own}/b`, own, true);
      await ModerationModel.table.put({ id: own, type: ModerationType.POST, is_blurred: true, created_at: 1 });

      const ids = (await LocalModerationService.getResourceRecords([own], [own, third])).map(({ id }) => id);
      expect(ids.sort()).toEqual([toResourceRecordId(own, share), toResourceRecordId(third, third)].sort());
    });
  });

  describe('error reports', () => {
    // A resource's record is keyed by its links, which may be from a draft nobody published.
    const uri = 'https://example.org/draft?topic=synthetic-marker';
    const own = 'https://example.org/own?topic=synthetic-marker';
    const links = [uri, own];
    const failure = new Error('disk full');

    it.each<[string, () => Promise<unknown>]>([
      ['the records of a resource are read', () => LocalModerationService.getResourceRecords(links, links)],
      ['a label is stored', () => LocalModerationService.syncResource(links, links, [{ link: uri }])],
      ['a label is revealed', () => LocalModerationService.revealResource(links, [{ link: uri }])],
      ['a label ends', () => LocalModerationService.endResourceLabels([{ link: uri }])],
    ])('should pass on the model’s own error, logged once, where its read fails as %s', async (_name, run) => {
      vi.spyOn(ModerationModel.table, 'where').mockImplementation(() => {
        throw failure;
      });
      const thrown = (await run().catch((error: unknown) => error)) as AppError;
      expect(thrown.code).toBe(DatabaseErrorCode.QUERY_FAILED);
      expect(thrown.cause).toBe(failure);
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    beforeEach(() => {
      vi.spyOn(errorReporting, 'captureAppError').mockImplementation(() => {});
      vi.spyOn(Logger, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each<[string, () => void, () => Promise<unknown>]>([
      [
        'a read',
        () => vi.spyOn(ModerationModel.table, 'get').mockRejectedValue(failure),
        () => LocalModerationService.getModerationRecord(uri, ModerationType.RESOURCE),
      ],
      [
        'a read of several',
        () =>
          vi.spyOn(ModerationModel.table, 'where').mockImplementation(() => {
            throw failure;
          }),
        () => LocalModerationService.getModerationRecords([uri, own], ModerationType.RESOURCE),
      ],
      [
        'a read of a resource',
        () =>
          vi.spyOn(ModerationModel.table, 'where').mockImplementation(() => {
            throw failure;
          }),
        () => LocalModerationService.getResourceRecords(links, links),
      ],
      [
        'a first write',
        () => vi.spyOn(ModerationModel.table, 'bulkPut').mockRejectedValue(failure),
        () => LocalModerationService.syncResource(links, links, [{ link: uri }]),
      ],
      [
        'a removal',
        () => vi.spyOn(ModerationModel.table, 'delete').mockRejectedValue(failure),
        () => LocalModerationService.endResourceLabels([{ link: uri }]),
      ],
      [
        'a reveal',
        () => vi.spyOn(ModerationModel.table, 'bulkPut').mockRejectedValue(failure),
        () => LocalModerationService.revealResource(links, [{ link: uri }]),
      ],
      [
        'the end of a label',
        () =>
          vi.spyOn(ModerationModel.table, 'where').mockImplementation(() => {
            throw failure;
          }),
        () => LocalModerationService.endResourceLabels([{ link: uri }, { link: own }]),
      ],
      [
        'an un-blur',
        () => vi.spyOn(ModerationModel.table, 'update').mockRejectedValue(failure),
        () => LocalModerationService.setUnBlur(uri),
      ],
      [
        'a transaction that fails as a whole',
        () => vi.spyOn(db, 'transaction').mockRejectedValue(failure),
        () => LocalModerationService.syncResource(links, links, [{ link: uri }]),
      ],
    ])('should name no link of the resource when %s fails', async (name, fail, run) => {
      // What the call finds stored, but for a first write: the label on the link, and the record un-blurred by its id.
      if (name !== 'a first write') {
        const record = { type: ModerationType.RESOURCE, link: uri, is_blurred: true, created_at: 1 };
        await ModerationModel.table.bulkPut([uri, toResourceRecordId(uri, uri)].map((id) => ({ ...record, id })));
      }
      fail();

      const thrown = (await run().catch((error: unknown) => error)) as AppError;

      const captured = vi.mocked(errorReporting.captureAppError).mock.calls.map(([error]) => error);
      expect(captured).toHaveLength(1);
      // The report, and every error over it: a local log line has their messages and contexts too.
      for (const error of [...captured, thrown]) {
        expect(error.context).toMatchObject({ table: 'moderation' });
        expect(`${error.message} ${JSON.stringify(error.context)}`).not.toMatch(/example\.org|synthetic-marker/);
      }
    });
  });
});
