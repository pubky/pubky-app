import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/database/franky/franky';
import type { AppError } from '@/libs/error/error';
import { Logger } from '@/libs/logger/logger';
import * as errorReporting from '@/libs/observability/sentry';
import { ModerationModel } from '@/models/moderation/moderation';
import { toModerationResourceScope } from '@/models/moderation/moderation.helpers';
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

  describe('syncResource', () => {
    const uri = 'pubky://owner/pub/social/v1/files/FILE1.png';
    const scope = toModerationResourceScope(uri);

    it('should write a blurred resource record when moderated and none exists', async () => {
      await LocalModerationService.syncResource(uri, true, scope);

      const record = await ModerationModel.table.get(uri);
      expect(record).toMatchObject({ id: uri, type: ModerationType.RESOURCE, is_blurred: true });
    });

    it('should keep the viewer reveal of an existing record', async () => {
      await LocalModerationService.syncResource(uri, true, scope);
      await LocalModerationService.setUnBlur(uri);

      await LocalModerationService.syncResource(uri, true, scope);

      const record = await ModerationModel.table.get(uri);
      expect(record!.is_blurred).toBe(false);
    });

    it('should leave a revealed record as stored when the tag is read again', async () => {
      const revealed = { id: uri, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1, scope };
      await ModerationModel.upsert(revealed);

      await LocalModerationService.syncResource(uri, true, scope);
      // A wider read that finds it too
      await LocalModerationService.syncResource(
        uri,
        true,
        toModerationResourceScope(uri, ['https://example.com/alias']),
      );

      // Its reveal and its first date, as a post's record keeps them on a refresh
      expect(await ModerationModel.table.get(uri)).toEqual(revealed);
    });

    it('should remove the resource record once its tags no longer carry the moderator tag', async () => {
      await LocalModerationService.syncResource(uri, true, scope);

      await LocalModerationService.syncResource(uri, false, scope);

      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should never remove a record of another type under the same id', async () => {
      await ModerationModel.upsert({ id: 'author:post1', type: ModerationType.POST, is_blurred: true, created_at: 1 });

      await LocalModerationService.syncResource('author:post1', false, scope);

      expect(await ModerationModel.table.get('author:post1')).toBeTruthy();
    });

    it('should keep the record when a read of fewer links comes back without the tag', async () => {
      const alias = 'https://example.com/alias';
      const wide = toModerationResourceScope(uri, [alias]);
      await LocalModerationService.syncResource(uri, true, wide);

      await LocalModerationService.syncResource(uri, false, scope);
      expect(await ModerationModel.table.get(uri)).toMatchObject({ is_blurred: true, scope: wide });

      // A read that covers it removes it
      await LocalModerationService.syncResource(
        uri,
        false,
        toModerationResourceScope(uri, [alias, 'https://b.example/']),
      );
      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should keep a record found by link when the same links are read without it by ids only', async () => {
      const alias = 'https://example.com/alias';
      const byLink = toModerationResourceScope(uri, [alias], true);
      await LocalModerationService.syncResource(uri, true, byLink);

      await LocalModerationService.syncResource(uri, false, toModerationResourceScope(uri, [alias]));
      expect(await ModerationModel.table.get(uri)).toMatchObject({ scope: byLink });

      await LocalModerationService.syncResource(uri, false, byLink);
      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should keep the narrowest read that found the tag, so every read that covers it can clear it', async () => {
      const wide = toModerationResourceScope(uri, ['https://example.com/alias'], true);
      await LocalModerationService.syncResource(uri, true, wide);
      await LocalModerationService.setUnBlur(uri);

      await LocalModerationService.syncResource(uri, true, scope);
      // A wider or unrelated finder changes nothing
      await LocalModerationService.syncResource(uri, true, wide);

      expect(await ModerationModel.table.get(uri)).toMatchObject({ is_blurred: false, scope });
      await LocalModerationService.syncResource(uri, false, scope);
      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should write nothing for a resource that is not moderated', async () => {
      await LocalModerationService.syncResource(uri, false, scope);

      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should invalidate linked resource records in scope that it covers while keeping wider and non-resource records', async () => {
      const share = 'https://example.com/share';
      const wider = 'https://example.com/wider';
      const pageScope = toModerationResourceScope(uri, [share, wider], true);
      await ModerationModel.upsert({
        id: uri,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: pageScope,
      });
      await ModerationModel.upsert({
        id: share,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: toModerationResourceScope(share, [uri]),
      });
      await ModerationModel.upsert({
        id: wider,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: toModerationResourceScope(wider, ['https://example.com/extra']),
      });
      const postId = 'https://example.com/post';
      await ModerationModel.upsert({ id: postId, type: ModerationType.POST, is_blurred: true, created_at: 1 });

      await LocalModerationService.syncResource(
        uri,
        false,
        toModerationResourceScope(uri, [share, wider, postId], true),
      );

      expect(await ModerationModel.table.get(uri)).toBeUndefined();
      expect(await ModerationModel.table.get(share)).toBeUndefined();
      expect(await ModerationModel.table.get(wider)).toMatchObject({ is_blurred: false });
      expect(await ModerationModel.table.get(postId)).toMatchObject({ type: ModerationType.POST, is_blurred: true });
    });
  });

  describe('revealResource', () => {
    const uri = 'https://example.com/a.jpg';
    const scope = toModerationResourceScope(uri);

    it('should write a revealed resource record when none exists yet', async () => {
      await LocalModerationService.revealResource(uri);

      expect(await ModerationModel.table.get(uri)).toMatchObject({
        id: uri,
        type: ModerationType.RESOURCE,
        is_blurred: false,
      });
    });

    it('should keep the reveal once the moderated tags are synced after it, with the read that found them', async () => {
      await LocalModerationService.revealResource(uri);
      expect((await ModerationModel.table.get(uri))!.scope).toBeUndefined();

      await LocalModerationService.syncResource(uri, true, scope);

      expect(await ModerationModel.table.get(uri)).toMatchObject({ is_blurred: false, scope });
    });

    it('should let any read without the tag remove a reveal no read backed', async () => {
      await LocalModerationService.revealResource(uri);

      await LocalModerationService.syncResource(uri, false, scope);

      expect(await ModerationModel.table.get(uri)).toBeUndefined();
    });

    it('should un-blur an existing record', async () => {
      await LocalModerationService.syncResource(uri, true, scope);

      await LocalModerationService.revealResource(uri);

      expect(await ModerationModel.table.get(uri)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: false });
    });

    it('should keep the reveal under the resource’s own link too, a stored record keeping its read', async () => {
      const own = 'https://example.com/a';
      const ownScope = toModerationResourceScope(own);
      await LocalModerationService.syncResource(own, true, ownScope);

      await LocalModerationService.revealResource(uri, own);

      expect(await ModerationModel.table.get(uri)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: false });
      expect(await ModerationModel.table.get(own)).toMatchObject({ is_blurred: false, scope: ownScope });
      expect(await ModerationModel.table.count()).toBe(2);
    });

    it('reveals the own link’s record alone when the card was blurred by it, and writes none under the link', async () => {
      const own = `${uri}/own`;
      await LocalModerationService.syncResource(own, true, { links: [own], by_uri: false });

      await LocalModerationService.revealResource(uri, own, false);

      expect(await ModerationModel.findById(own)).toMatchObject({ is_blurred: false, scope: { links: [own] } });
      expect(await ModerationModel.findById(uri)).toBeFalsy();
    });

    it('should write no reveal of a record alone once a read removed that record', async () => {
      const own = 'https://example.com/a';
      await LocalModerationService.syncResource(uri, true, scope);
      // The read that found the tag comes back without it, just before the tap's write
      await LocalModerationService.syncResource(uri, false, scope);

      await LocalModerationService.revealResource(uri, own, false);

      expect(await ModerationModel.table.count()).toBe(0);
    });

    it('should reveal a record alone while it is stored, under the own link too', async () => {
      const own = 'https://example.com/a';
      await LocalModerationService.syncResource(uri, true, scope);

      await LocalModerationService.revealResource(uri, own, false);

      expect(await ModerationModel.table.get(uri)).toMatchObject({ is_blurred: false, scope });
      expect(await ModerationModel.table.get(own)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: false });
    });

    it('should write the own link’s record when there is none, and one record when it is the link itself', async () => {
      const own = 'https://example.com/a';

      await LocalModerationService.revealResource(uri, own);
      expect(await ModerationModel.table.get(own)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: false });
      expect(await ModerationModel.table.count()).toBe(2);

      await ModerationModel.table.clear();
      await LocalModerationService.revealResource(uri, uri);
      expect(await ModerationModel.table.count()).toBe(1);
    });
  });

  describe('a reveal and the links the tag is on', () => {
    const own = 'https://example.com/a';
    const share = 'https://share.example/a';
    const get = (link: string) => ModerationModel.table.get(link);
    /** Revealed on the share link's card, with the tag on `labelled`. */
    const reveal = async (labelled: string[]) => {
      await LocalModerationService.syncResource(share, true, toModerationResourceScope(share, [own]), labelled);
      await LocalModerationService.revealResource(share, own, true, labelled);
    };

    it('should end under every link once a read of the tagged link alone is without the tag', async () => {
      await reveal([own]);
      expect(await get(share)).toMatchObject({ is_blurred: false, labelled: [own] });
      expect(await get(own)).toMatchObject({ is_blurred: false, labelled: [own] });

      await LocalModerationService.endResourceLabel([own]);

      expect(await ModerationModel.table.count()).toBe(0);
    });

    it('should stay while the tag is still on one of its links, for that link alone', async () => {
      await reveal([own, share]);

      await LocalModerationService.endResourceLabel([own, 'https://other.example/']);

      expect(await get(share)).toMatchObject({ is_blurred: false, labelled: [share] });
      expect(await get(own)).toMatchObject({ is_blurred: false, labelled: [share] });
    });

    it('should leave blurred records, other resources and records of another type', async () => {
      const post = { id: 'author:post1', type: ModerationType.POST, is_blurred: false, created_at: 1 };
      await ModerationModel.upsert(post);
      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own), [own]);
      await LocalModerationService.revealResource(share, null, true, [share]);

      await LocalModerationService.endResourceLabel([own]);

      expect(await get(post.id)).toEqual(post);
      expect(await get(own)).toMatchObject({ is_blurred: true, labelled: [own] });
      expect(await get(share)).toMatchObject({ is_blurred: false, labelled: [share] });
    });

    it('should outlive the end of a blur beside it, which is removed once all its links are without the tag', async () => {
      const scope = toModerationResourceScope(own, [share], true);
      const blur = { type: ModerationType.RESOURCE, is_blurred: true, created_at: 1, scope, labelled: [own, share] };
      await ModerationModel.table.bulkPut([
        { ...blur, id: own },
        // A reveal with no scope: any read covers it
        {
          id: share,
          type: ModerationType.RESOURCE,
          is_blurred: false,
          created_at: 1,
          labelled: ['https://third.example/'],
        },
      ]);

      await LocalModerationService.endResourceBlur(own, [own]);
      expect(await ModerationModel.table.count()).toBe(2);
      await LocalModerationService.endResourceBlur(share, [own, share, 'https://third.example/']);
      expect(await ModerationModel.table.count()).toBe(2);

      await LocalModerationService.endResourceBlur(own, [own, share]);
      expect(await get(own)).toBeUndefined();
      expect(await get(share)).toMatchObject({ is_blurred: false });
    });

    it('should give way to a blur once the tag is on another link alone', async () => {
      await reveal([share]);

      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own), [own, share]);
      expect(await get(own)).toMatchObject({ is_blurred: false });
      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own), [own]);
      expect(await get(own)).toMatchObject({ is_blurred: true, labelled: [own] });

      // And the old reveal is not copied over that blur
      await LocalModerationService.copyResourceReveal(share, own);
      expect(await get(own)).toMatchObject({ is_blurred: true });
    });

    it('should carry when its tag was found, copies too, and outlive older answers without it', async () => {
      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own), [own], { [own]: 20 });
      expect(await get(own)).toMatchObject({ is_blurred: true, found_at: { [own]: 20 } });

      // Another tab's older answer without the tag, by every way it could take the blur away
      const scope = toModerationResourceScope(own, [share], true);
      await LocalModerationService.syncResource(own, false, scope, [], { [own]: 10, [share]: 30 });
      await LocalModerationService.syncResource(share, false, scope, [], { [own]: 19 });
      await LocalModerationService.endResourceBlur(own, [own], { [own]: 10 });
      expect(await get(own)).toMatchObject({ is_blurred: true, found_at: { [own]: 20 } });

      await LocalModerationService.revealResource(own, share, true, [own], { [own]: 20 });
      await LocalModerationService.copyResourceReveal(own, 'https://third.example/');
      await LocalModerationService.endResourceLabel([own], { [own]: 10 });
      for (const link of [own, share, 'https://third.example/'])
        expect(await get(link)).toMatchObject({ is_blurred: false, found_at: { [own]: 20 } });

      await LocalModerationService.endResourceLabel([own], { [own]: 21 });
      expect(await ModerationModel.table.count()).toBe(0);
    });

    it('should make a reveal of the last answer that found its tag, never of one older than what it reveals', async () => {
      const scope = toModerationResourceScope(own);
      await LocalModerationService.syncResource(own, true, scope, [own], { [own]: 20 });
      await LocalModerationService.revealResource(own, null, true, [own], { [own]: 10 });
      expect(await get(own)).toMatchObject({ is_blurred: false, found_at: { [own]: 20 } });
      await LocalModerationService.revealResource(own, null, true, [own], { [own]: 30 });
      await LocalModerationService.endResourceLabel([own], { [own]: 25 });
      expect(await get(own)).toMatchObject({ is_blurred: false, found_at: { [own]: 30 } });
    });

    it('should lose a link found without its tag while others are left, by the times of each', async () => {
      const scope = toModerationResourceScope(own, [share]);
      await LocalModerationService.syncResource(own, true, scope, [own, share], { [own]: 10, [share]: 100 });
      await LocalModerationService.endResourceLabel([share], { [share]: 99 });
      expect(await get(own)).toMatchObject({ labelled: [own, share] });
      await LocalModerationService.endResourceLabel([share], { [share]: 120 });
      expect(await get(own)).toMatchObject({
        is_blurred: true,
        labelled: [own],
        scope: toModerationResourceScope(own),
      });

      // The last one is a read's to remove that asked for it
      await LocalModerationService.endResourceLabel([own], { [own]: 50 });
      expect(await get(own)).toMatchObject({ is_blurred: true, labelled: [own] });
      await LocalModerationService.syncResource(own, false, toModerationResourceScope(own), [], { [own]: 50 });
      expect(await get(own)).toBeUndefined();
    });

    it('should never let a blur name a link a reveal is of, stored before it or since, but for its last', async () => {
      const third = 'https://third.example/';
      const all = toModerationResourceScope(own, [share, third]);
      await LocalModerationService.syncResource(third, true, all, [own, share, third], { [third]: 3 });
      await LocalModerationService.syncResource(share, true, toModerationResourceScope(share), [share]);
      await LocalModerationService.revealResource(own, null, true, [own, share]);
      const left = { is_blurred: true, labelled: [third], found_at: { [third]: 3 } };
      expect(await get(third)).toMatchObject({ ...left, scope: toModerationResourceScope(third) });
      expect(await get(share)).toMatchObject({ is_blurred: true, labelled: [share] });

      await LocalModerationService.syncResource(third, true, all, [share, third], { [share]: 9, [third]: 3 });
      expect(await get(third)).toMatchObject(left);
    });

    it('should let a blur go by a newer answer, not one that took its place since', async () => {
      const scope = toModerationResourceScope(own);
      await LocalModerationService.syncResource(own, true, scope, [own], { [own]: 1 });
      await LocalModerationService.endResourceBlur(own, [own], { [own]: 2 });
      expect(await get(own)).toBeUndefined();

      await LocalModerationService.syncResource(own, true, scope, [own], { [own]: 3 });
      await LocalModerationService.endResourceBlur(own, [own], { [own]: 2 });
      expect(await get(own)).toMatchObject({ is_blurred: true });
      await LocalModerationService.syncResource(own, false, scope, [], { [own]: 4 });
      expect(await get(own)).toBeUndefined();
    });

    it('should be of the links its record names where the card did not read the tag', async () => {
      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own), [own]);

      await LocalModerationService.revealResource(share, own, false, []);
      expect(await get(own)).toMatchObject({ is_blurred: false, labelled: [own] });
      expect(await get(share)).toBeUndefined();

      await LocalModerationService.copyResourceReveal(own, share);
      expect(await get(share)).toMatchObject({ is_blurred: false, labelled: [own] });
    });
  });

  describe('copyResourceReveal', () => {
    const uri = 'https://example.com/a.jpg';
    const own = 'https://example.com/a';
    const scope = toModerationResourceScope(uri);

    it('should keep a stored reveal under the other link, written or un-blurred there', async () => {
      await LocalModerationService.revealResource(uri);

      await LocalModerationService.copyResourceReveal(uri, own);
      expect(await ModerationModel.table.get(own)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: false });

      await LocalModerationService.syncResource(own, false, toModerationResourceScope(own));
      await LocalModerationService.syncResource(own, true, toModerationResourceScope(own));
      await LocalModerationService.copyResourceReveal(uri, own);
      expect(await ModerationModel.table.get(own)).toMatchObject({ is_blurred: false });
    });

    it('should write nothing once a read removed the reveal it copies', async () => {
      await LocalModerationService.syncResource(uri, true, scope);
      await LocalModerationService.revealResource(uri);
      await LocalModerationService.syncResource(uri, false, scope);

      await LocalModerationService.copyResourceReveal(uri, own);

      expect(await ModerationModel.table.count()).toBe(0);
    });

    it('should write nothing from a blurred record or a record of another type', async () => {
      await LocalModerationService.syncResource(uri, true, scope);
      await ModerationModel.upsert({ id: 'post-1', type: ModerationType.POST, is_blurred: false, created_at: 1 });

      await LocalModerationService.copyResourceReveal(uri, own);
      await LocalModerationService.copyResourceReveal('post-1', own);

      expect(await ModerationModel.table.get(own)).toBeUndefined();
    });
  });

  describe('error reports', () => {
    // A resource's record is keyed by its link, which may be from a draft nobody published.
    const uri = 'https://example.org/draft?topic=synthetic-marker';
    const own = 'https://example.org/own?topic=synthetic-marker';
    const scope = toModerationResourceScope(uri, [own]);
    const failure = new Error('disk full');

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
        'a first write',
        () => vi.spyOn(ModerationModel.table, 'add').mockRejectedValue(failure),
        () => LocalModerationService.syncResource(uri, true, scope),
      ],
      [
        'a removal',
        () => vi.spyOn(ModerationModel.table, 'delete').mockRejectedValue(failure),
        () => LocalModerationService.syncResource(uri, false, scope),
      ],
      [
        'a reveal',
        () => vi.spyOn(ModerationModel.table, 'update').mockRejectedValue(failure),
        () => LocalModerationService.revealResource(uri, own),
      ],
      [
        'the end of a reveal',
        () =>
          vi.spyOn(ModerationModel.table, 'where').mockImplementation(() => {
            throw failure;
          }),
        () => LocalModerationService.endResourceLabel([uri, own]),
      ],
      [
        'the end of a blur',
        () => vi.spyOn(ModerationModel, 'findById').mockRejectedValue(failure),
        () => LocalModerationService.endResourceBlur(uri, [uri, own]),
      ],
      [
        'an un-blur',
        () => vi.spyOn(ModerationModel.table, 'update').mockRejectedValue(failure),
        () => LocalModerationService.setUnBlur(uri),
      ],
      [
        'a copied reveal',
        () => vi.spyOn(ModerationModel.table, 'add').mockRejectedValue(failure),
        () => LocalModerationService.copyResourceReveal(uri, own),
      ],
      [
        'a transaction that fails as a whole',
        () => vi.spyOn(db, 'transaction').mockRejectedValue(failure),
        () => LocalModerationService.copyResourceReveal(uri, own),
      ],
    ])('should name no link of the resource when %s fails', async (name, fail, run) => {
      // What the call finds stored: a revealed record to copy, else a blurred one, none for a first write.
      if (name !== 'a first write') {
        await ModerationModel.table.put({
          id: uri,
          type: ModerationType.RESOURCE,
          is_blurred: name !== 'a copied reveal',
          created_at: 1,
        });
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
