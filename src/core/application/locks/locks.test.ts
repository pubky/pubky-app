import { readFileSync } from 'node:fs';
import { initSync } from '@synonymdev/locks-sdk';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientErrorCode, ServerErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpStatusCodeToError } from '@/libs/error/error.http';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import {
  getImageUploadSizeLimitToastMessage,
  IMAGE_UPLOAD_SIZE_LIMIT_KIND_CONTEXT_KEY,
} from '@/libs/image/imageUploadSizeLimit';
import { Logger } from '@/libs/logger/logger';
import { GuardedPostBuilder } from '@/pipes/locks/guardedPost.builder';
import { GuardedContentParser } from '@/pipes/locks/locks.parser';
import {
  HOMESERVER_PUBLISH_CONFLICT_MESSAGE,
  installHomeserverWriteRetryDependenciesForTests,
} from '@/services/homeserver/write-retry';
import type { LockFile, ReplicatedPost, TGuardedResource, TUnlockedContent } from '@/services/locks/locks.types';
import { MOCK_LOCK_AUTHOR_PUBKY, mockLockFile, mockVerificationTask } from '@/test-utils/locks';
import { asOpaque } from '@/test-utils/type-assertions';
import messages from '../../../../messages/en-US.json';
import { LocksApplication } from './locks';

const mocks = vi.hoisted(() => ({
  strip: vi.fn<(file: File) => Promise<File>>(),
  registerGuardedResource: vi.fn(),
  creatorCreateContentLock: vi.fn(),
  getLockSession: vi.fn(),
  randomUUID: vi.fn(),
  generateBundleId: vi.fn(),
  submitProof: vi.fn(),
  lookupPaykitConnectionState: vi.fn(),
  lookupVerificationTask: vi.fn(),
  issueAccessCredential: vi.fn(),
  readContentLock: vi.fn(),
  proxyReadGuardedResource: vi.fn(),
  putBlob: vi.fn(),
  getBytes: vi.fn(),
  getBytesIfExists: vi.fn(),
  listAll: vi.fn(),
  exists: vi.fn(),
  // The social roots of builds before #3206 get their own mocks, so the queued answers of a test
  // about the new root are not taken by those reads.
  socialGetBytesIfExists: vi.fn(),
  socialListAll: vi.fn(),
  cacheGet: vi.fn().mockResolvedValue(null),
  cacheDescriptor: vi.fn().mockResolvedValue(undefined),
  cachePost: vi.fn().mockResolvedValue(undefined),
  cacheDelete: vi.fn().mockResolvedValue(undefined),
  cacheUnlockedList: vi.fn().mockResolvedValue([]),
  deleteContentLock: vi.fn(),
  deleteGuardedResource: vi.fn(),
}));

vi.mock('@/libs/image/stripImageMetadata', () => ({
  stripImageMetadata: (file: File) => mocks.strip(file),
}));

vi.mock('@/services/local/locks/locks', () => ({
  LocalLocksService: {
    get: mocks.cacheGet,
    upsertDescriptor: mocks.cacheDescriptor,
    upsertPost: mocks.cachePost,
    delete: mocks.cacheDelete,
    getUnlockedList: mocks.cacheUnlockedList,
  },
}));

vi.mock('@/services/homeserver/homeserver', () => ({
  HomeserverService: {
    createWriteFence: () => ({ enter: () => {}, assertCurrent: () => {} }),
    putBlob: mocks.putBlob,
    getBytes: mocks.getBytes,
    exists: mocks.exists,
    getBytesIfExists: (url: string) =>
      (url.includes('/priv/social/') ? mocks.socialGetBytesIfExists : mocks.getBytesIfExists)(url),
    listAll: (params: { baseDirectory: string }) =>
      (params.baseDirectory.includes('/priv/social/') ? mocks.socialListAll : mocks.listAll)(params),
  },
}));

vi.mock('@/services/locks/locks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/locks/locks')>();
  return {
    LocksService: {
      registerGuardedResource: mocks.registerGuardedResource,
      // Publishing uses the production service and SDK builder; only creator transport is mocked.
      createContentLock: actual.LocksService.createContentLock,
      deleteContentLock: mocks.deleteContentLock,
      deleteGuardedResource: mocks.deleteGuardedResource,
      generateBundleId: mocks.generateBundleId,
      submitProof: mocks.submitProof,
      lookupPaykitConnectionState: mocks.lookupPaykitConnectionState,
      lookupVerificationTask: mocks.lookupVerificationTask,
      issueAccessCredential: mocks.issueAccessCredential,
      readContentLock: mocks.readContentLock,
      proxyReadGuardedResource: mocks.proxyReadGuardedResource,
    },
  };
});

vi.mock('@/services/locks/locks.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/locks/locks.utils')>();
  return {
    ...actual,
    // Initialize the installed web SDK's WASM from disk instead of fetching it in jsdom.
    ensureLocksSdkReady: async () => {},
    getLockSession: mocks.getLockSession,
  };
});

beforeEach(() => {
  LocksApplication.resetSocialCopyStateForTests();
  mocks.socialGetBytesIfExists.mockReset().mockResolvedValue(null);
  mocks.socialListAll.mockReset().mockResolvedValue([]);
  mocks.cacheGet.mockReset().mockResolvedValue(null);
  mocks.cacheDescriptor.mockReset().mockResolvedValue(undefined);
  mocks.cachePost.mockReset().mockResolvedValue(undefined);
});

/** A picked attachment, as the composer hands it over. */
const picked = (type: string, body = 'x') => new File([body], 'picked', { type });
const resourceMetadata = { hash: '07'.repeat(32), content_type: 'application/json', size: 1 };
const descriptor = (path: string) => ({ path: `/priv/app.locks/content/${path}`, ...resourceMetadata });
/** The post to guard, as the composer captured it; the application builds the primary over the uploads. */
const lockedPost = { content: 'my secret', kind: 'short' };
/** The guarded primary the application uploaded last, read back as the reader does. */
const uploadedPrimary = () => {
  const calls = mocks.registerGuardedResource.mock.calls;
  return GuardedContentParser.parsePost(calls[calls.length - 1][0].bytes);
};
const paymentConfig = { amount: '1000', asset: 'BTC' as const };
const CREATOR_PUBKY = `pubky${MOCK_LOCK_AUTHOR_PUBKY}`;
const LOCK_SERVER_PUBKY = 'pubky7ir1ttte48bcp4zjychjyscicrwi1j34mtt91ptsafdbjmr8g9eo';

/** Runs every queued task and microtask, so an assertion that nothing happened is not one tick early. */
const drainTasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Holds every guarded-resource upload open until the test settles it by path, and counts the in-flight peak. */
const deferUploads = () => {
  const pending = new Map<string, PromiseWithResolvers<{ resource: TGuardedResource; creator: string }>>();
  let inFlight = 0;
  let peak = 0;
  mocks.registerGuardedResource.mockImplementation(({ path }: { path: string }) => {
    const deferred = Promise.withResolvers<{ resource: TGuardedResource; creator: string }>();
    pending.set(path, deferred);
    peak = Math.max(peak, ++inFlight);
    return deferred.promise;
  });
  return {
    pending,
    maxInFlight: () => peak,
    settle: (path: string) => {
      inFlight--;
      pending.get(path)!.resolve({ resource: descriptor(path), creator: CREATOR_PUBKY });
    },
    fail: (path: string, error: Error) => {
      inFlight--;
      pending.get(path)!.reject(error);
    },
  };
};

const imageMessage = (kind: keyof typeof messages.ImageUpload, { maxSize }: { maxSize: string }) =>
  messages.ImageUpload[kind].replace('{maxSize}', maxSize);

describe('LocksApplication (content)', () => {
  beforeAll(() => {
    const sdkEntry = import.meta.resolve('@synonymdev/locks-sdk');
    initSync({ module: readFileSync(new URL('./locks_sdk_wasm_bg.wasm', sdkEntry)) });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.strip.mockImplementation(async (f) => f);
    mocks.getLockSession.mockReturnValue({
      lockServer: () => LOCK_SERVER_PUBKY,
      creator: { createContentLock: mocks.creatorCreateContentLock },
    });
    let minted = 0;
    mocks.randomUUID.mockImplementation(() => `id-${++minted}`);
    vi.stubGlobal('crypto', { ...globalThis.crypto, randomUUID: mocks.randomUUID });
    mocks.registerGuardedResource.mockImplementation(({ path }: { path: string }) => ({
      resource: descriptor(path),
      creator: CREATOR_PUBKY,
    }));
    mocks.creatorCreateContentLock.mockReset().mockResolvedValue({
      lock_id: 'LOCK1',
      content_lock_path: '/pub/app.locks/LOCK1.json',
      content_lock: { creator: CREATOR_PUBKY },
    });
    mocks.readContentLock.mockReset().mockResolvedValue(mockLockFile({ creator: CREATOR_PUBKY }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('deleteLockContent', () => {
    const lockUrl = `pubky://${MOCK_LOCK_AUTHOR_PUBKY}/pub/app.locks/LOCK1.json`;

    it('deletes the lock by the id parsed from the URL, then drops the cached original', async () => {
      mocks.deleteContentLock.mockResolvedValue(undefined);

      await expect(LocksApplication.deleteLockContent({ lockUrl })).resolves.toBeUndefined();

      expect(mocks.deleteContentLock).toHaveBeenCalledWith('LOCK1');
      expect(mocks.cacheDelete).toHaveBeenCalledWith('LOCK1');
      expect(mocks.deleteContentLock.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.cacheDelete.mock.invocationCallOrder[0],
      );
    });

    it.each([
      'not-a-url',
      'pubky://not-a-pubky/pub/app.locks/LOCK1.json',
      `pubky://${MOCK_LOCK_AUTHOR_PUBKY}/pub/app.locks/`,
    ])('skips %s so the announcement stays deletable, without calling the Lock Server', async (badUrl) => {
      await expect(LocksApplication.deleteLockContent({ lockUrl: badUrl })).resolves.toBeUndefined();

      expect(mocks.deleteContentLock).not.toHaveBeenCalled();
      expect(mocks.cacheDelete).not.toHaveBeenCalled();
    });

    it('skips the cache delete when the viewer logged out while the Lock Server call was in flight (#2797)', async () => {
      let current = true;
      mocks.deleteContentLock.mockImplementationOnce(async () => {
        current = false;
      });

      await LocksApplication.deleteLockContent({ lockUrl, isCurrent: () => current });

      expect(mocks.deleteContentLock).toHaveBeenCalledWith('LOCK1');
      expect(mocks.cacheDelete).not.toHaveBeenCalled();
    });

    it('keeps the cached original when the Lock Server refuses', async () => {
      const refused = Err.server(ServerErrorCode.INTERNAL_ERROR, 'refused', {
        service: ErrorService.Locks,
        operation: 'test',
      });
      mocks.deleteContentLock.mockRejectedValueOnce(refused);

      await expect(LocksApplication.deleteLockContent({ lockUrl })).rejects.toBe(refused);

      expect(mocks.cacheDelete).not.toHaveBeenCalled();
    });

    it('resolves when only the cache delete fails: the server already accepted the deletion', async () => {
      mocks.deleteContentLock.mockResolvedValue(undefined);
      mocks.cacheDelete.mockRejectedValueOnce(new Error('IndexedDB closed'));

      await expect(LocksApplication.deleteLockContent({ lockUrl })).resolves.toBeUndefined();
    });
  });

  it('uploads the attachments first, then the post built from their paths', async () => {
    const result = await LocksApplication.createLockContent({
      attachments: [picked('image/png'), picked('video/mp4')],
      post: lockedPost,
      lockConfig: paymentConfig,
    });

    // Attachments upload first (id-1, id-2); the post is uploaded last (id-3).
    expect(mocks.registerGuardedResource.mock.calls.map(([params]) => params.path)).toEqual(['id-1', 'id-2', 'id-3']);
    // The primary is a v1 post over the attachment paths, on the account the bytes landed on
    // (never the pubky.app account), declared octet-stream for the homeserver.
    expect(mocks.registerGuardedResource.mock.calls[2][0].contentType).toBe('application/octet-stream');
    expect(uploadedPrimary()).toEqual({
      content: 'my secret',
      kind: 'short',
      attachments: [
        `pubky://${MOCK_LOCK_AUTHOR_PUBKY}${descriptor('id-1').path}`,
        `pubky://${MOCK_LOCK_AUTHOR_PUBKY}${descriptor('id-2').path}`,
      ],
    });

    expect(mocks.creatorCreateContentLock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        primary_resource: descriptor('id-3'),
        secondary_resources: {
          [descriptor('id-1').path]: resourceMetadata,
          [descriptor('id-2').path]: resourceMetadata,
        },
      }),
    );
    expect(result).toEqual({
      lock_id: 'LOCK1',
      content_lock_path: '/pub/app.locks/LOCK1.json',
      creator: CREATOR_PUBKY,
    });
  });

  it('uploads at most three attachments at once, keeps their order, and uploads the post only after all of them (#2316)', async () => {
    const uploads = deferUploads();

    const publish = LocksApplication.createLockContent({
      attachments: [picked('image/png'), picked('video/mp4'), picked('image/jpeg'), picked('image/webp')],
      post: lockedPost,
      lockConfig: paymentConfig,
    });
    await vi.waitFor(() => expect(uploads.pending.size).toBe(3));
    await drainTasks();

    // Three are in flight together; the fourth waits for a free slot, and there is no post yet.
    expect([...uploads.pending.keys()]).toEqual(['id-1', 'id-2', 'id-3']);

    // A slot freed out of order goes to the next attachment, and only to it.
    uploads.settle('id-3');
    await vi.waitFor(() => expect(uploads.pending.has('id-4')).toBe(true));
    await drainTasks();
    expect(uploads.pending.size).toBe(4);

    // Everything but `id-2` done: the post still waits for it.
    uploads.settle('id-4');
    uploads.settle('id-1');
    await drainTasks();
    expect(uploads.pending.has('id-5')).toBe(false);
    uploads.settle('id-2');

    await vi.waitFor(() => expect(uploads.pending.has('id-5')).toBe(true));
    // The post references the attachments in the creator's order, not the order they finished in.
    expect(uploadedPrimary()?.attachments).toEqual(
      ['id-1', 'id-2', 'id-3', 'id-4'].map((id) => `pubky://${MOCK_LOCK_AUTHOR_PUBKY}${descriptor(id).path}`),
    );
    expect(mocks.creatorCreateContentLock).not.toHaveBeenCalled();
    uploads.settle('id-5');

    await publish;
    expect(uploads.maxInFlight()).toBe(3);
    expect(mocks.creatorCreateContentLock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ primary_resource: descriptor('id-5') }),
    );
  });

  it('starts no further attachment after one fails, and rejects once the in-flight ones settle', async () => {
    const uploads = deferUploads();
    let settled = false;

    const publish = LocksApplication.createLockContent({
      attachments: [picked('image/png'), picked('video/mp4'), picked('image/jpeg'), picked('image/webp')],
      post: lockedPost,
      lockConfig: paymentConfig,
    }).finally(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(uploads.pending.size).toBe(3));

    uploads.fail('id-1', new Error('upload failed'));
    await drainTasks();
    // The free slot is not refilled, and the error waits for the two uploads still running, so a
    // retry right after it does not overlap this attempt.
    expect(uploads.pending.has('id-4')).toBe(false);
    expect(settled).toBe(false);

    uploads.settle('id-2');
    uploads.settle('id-3');
    await expect(publish).rejects.toThrow('upload failed');
    // The three attachments only: no post was built or uploaded
    expect(mocks.registerGuardedResource).toHaveBeenCalledTimes(3);
    expect(mocks.creatorCreateContentLock).not.toHaveBeenCalled();
  });

  it('gives identical files distinct paths, so neither overwrites the other', async () => {
    await LocksApplication.createLockContent({
      attachments: [picked('image/png'), picked('image/png')],
      post: lockedPost,
      lockConfig: paymentConfig,
    });

    const paths = mocks.registerGuardedResource.mock.calls.map(([params]) => params.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('builds the post with no attachments when there are none', async () => {
    await LocksApplication.createLockContent({ post: lockedPost, lockConfig: paymentConfig });

    expect(mocks.registerGuardedResource).toHaveBeenCalledTimes(1);
    expect(uploadedPrimary()).toEqual({ content: 'my secret', kind: 'short', attachments: null });
    expect(mocks.creatorCreateContentLock).toHaveBeenCalledOnce();
    // The SDK omits secondary_resources when there are no attachments.
    expect(mocks.creatorCreateContentLock.mock.calls[0][0]).not.toHaveProperty('secondary_resources');
  });

  it.each(['BTC', 'USD'] as const)('sends a %s payment criterion for the lock owner', async (asset) => {
    await LocksApplication.createLockContent({ post: lockedPost, lockConfig: { amount: '1234', asset } });

    expect(mocks.creatorCreateContentLock).toHaveBeenCalledOnce();
    const [params] = mocks.creatorCreateContentLock.mock.calls[0];
    expect(params.criteria).toEqual([
      {
        criterion_id: 'criterion-1',
        verifier_type: 'paykit-payment',
        // The recipient comes from the upload response, not the pubky.app account.
        params: { recipient_pubky: CREATOR_PUBKY, amount: '1234', asset, payment_in: 24 },
      },
    ]);
    // v1 wants that single criterion referenced exactly once.
    expect(params.lock_logic).toEqual({ type: 'all', criteria: ['criterion-1'] });
    expect(params.access_policy).toEqual({ requested_credential_ttl_seconds: 900 });
    expect(params.lock_server).toEqual({ override: LOCK_SERVER_PUBKY });
  });

  it('does not upload the post or create the lock when an attachment upload fails', async () => {
    mocks.registerGuardedResource.mockRejectedValueOnce(new Error('upload failed'));

    await expect(
      LocksApplication.createLockContent({
        attachments: [picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      }),
    ).rejects.toThrow('upload failed');

    expect(mocks.registerGuardedResource).toHaveBeenCalledTimes(1);
    expect(mocks.creatorCreateContentLock).not.toHaveBeenCalled();
  });

  describe('clean-up after a failed publish (#2039)', () => {
    const deletedPaths = () => mocks.deleteGuardedResource.mock.calls.map(([path]) => path);

    it('deletes no upload when the publish succeeds', async () => {
      await LocksApplication.createLockContent({
        attachments: [picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      });

      expect(mocks.deleteGuardedResource).not.toHaveBeenCalled();
    });

    it('deletes the attachments that finished, including the ones in flight when another failed', async () => {
      const uploads = deferUploads();
      const publish = LocksApplication.createLockContent({
        attachments: [picked('image/png'), picked('video/mp4'), picked('image/jpeg'), picked('image/webp')],
        post: lockedPost,
        lockConfig: paymentConfig,
      });
      await vi.waitFor(() => expect(uploads.pending.size).toBe(3));

      uploads.fail('id-2', new Error('upload failed'));
      uploads.settle('id-1');
      uploads.settle('id-3');

      await expect(publish).rejects.toThrow('upload failed');
      // `id-2` never landed, so it is not deleted.
      expect(deletedPaths()).toEqual(['id-1', 'id-3']);
    });

    it('deletes the attachments when the post cannot be built from them', async () => {
      const refused = new Error('no owner');
      vi.spyOn(GuardedPostBuilder, 'toPrimary').mockImplementationOnce(() => {
        throw refused;
      });

      await expect(
        LocksApplication.createLockContent({
          attachments: [picked('image/png'), picked('video/mp4')],
          post: lockedPost,
          lockConfig: paymentConfig,
        }),
      ).rejects.toBe(refused);

      expect(deletedPaths()).toEqual(['id-1', 'id-2']);
    });

    it('deletes the attachments and the post when the Lock Server rejects the lock', async () => {
      mocks.creatorCreateContentLock.mockRejectedValue(new Error('Lock Server request failed with HTTP 413'));

      await expect(
        LocksApplication.createLockContent({
          attachments: [picked('image/png'), picked('video/mp4')],
          post: lockedPost,
          lockConfig: paymentConfig,
        }),
      ).rejects.toThrow('HTTP 413');

      expect(deletedPaths()).toEqual(['id-1', 'id-2', 'id-3']);
    });

    it('deletes only the attachments when the post upload fails', async () => {
      const uploadAttachment = mocks.registerGuardedResource.getMockImplementation()!;
      mocks.registerGuardedResource.mockImplementation((params: { path: string }) =>
        params.path === 'id-3' ? Promise.reject(new Error('post upload failed')) : uploadAttachment(params),
      );

      await expect(
        LocksApplication.createLockContent({
          attachments: [picked('image/png'), picked('video/mp4')],
          post: lockedPost,
          lockConfig: paymentConfig,
        }),
      ).rejects.toThrow('post upload failed');

      expect(deletedPaths()).toEqual(['id-1', 'id-2']);
    });

    // The lock references these files now; removing them is the lock deletion's job, not this clean-up's.
    it('deletes nothing once the lock exists, even if a later step throws', async () => {
      vi.spyOn(GuardedContentParser, 'parsePost').mockImplementationOnce(() => {
        throw new Error('parse failed');
      });

      await expect(
        LocksApplication.createLockContent({
          attachments: [picked('image/png')],
          post: lockedPost,
          lockConfig: paymentConfig,
        }),
      ).rejects.toThrow('parse failed');

      expect(mocks.deleteGuardedResource).not.toHaveBeenCalled();
    });

    it('skips the clean-up when the Lock Server rejects the session, since every delete would fail too', async () => {
      mocks.creatorCreateContentLock.mockRejectedValue(new Error('Lock Server request failed with HTTP 401'));

      const error = await LocksApplication.createLockContent({
        attachments: [picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      }).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ category: ErrorCategory.Auth, service: ErrorService.Locks });
      expect(mocks.deleteGuardedResource).not.toHaveBeenCalled();
    });

    it('surfaces the publish error, not a failed delete', async () => {
      const rejected = new Error('Lock Server request failed with HTTP 413');
      mocks.creatorCreateContentLock.mockRejectedValue(rejected);
      mocks.deleteGuardedResource.mockRejectedValueOnce(new Error('delete failed'));

      const error = await LocksApplication.createLockContent({
        attachments: [picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      }).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ message: rejected.message });
      // The first delete failing does not stop the next one.
      expect(deletedPaths()).toEqual(['id-1', 'id-2']);
    });
  });

  // The announcement card reads lock.json itself; a read here could cache a lock that a failed
  // announcement has just deleted (#2039).
  it('caches the published post without reading the lock file or the guarded original', async () => {
    const creator = `pubky${MOCK_LOCK_AUTHOR_PUBKY}`;
    mocks.creatorCreateContentLock.mockResolvedValue({
      lock_id: 'LOCK1',
      content_lock_path: '/pub/locks.app/LOCK1.json',
      content_lock: { creator },
    });

    await LocksApplication.createLockContent({ post: lockedPost, lockConfig: paymentConfig });

    expect(mocks.readContentLock).not.toHaveBeenCalled();
    expect(mocks.cacheDescriptor).not.toHaveBeenCalled();
    expect(mocks.cachePost).toHaveBeenCalledWith({
      lockId: 'LOCK1',
      creator,
      post: { content: 'my secret', kind: 'short', attachments: null },
    });
    expect(mocks.getBytes).not.toHaveBeenCalled();
  });

  describe('locked file clean-up (#2685)', () => {
    const decodeBytes = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
    const uploaded = () =>
      mocks.registerGuardedResource.mock.calls.map(([params]) => ({
        contentType: params.contentType,
        body: decodeBytes(params.bytes),
      }));

    it('uploads each file as the clean-up returned it, with its own type and bytes', async () => {
      const photo = picked('image/jpeg', 'raw-with-gps');
      const doc = picked('application/pdf', 'pdf');
      const cleaned = new File(['clean'], 'a1b2c3.webp', { type: 'image/webp' });
      mocks.strip.mockImplementation(async (f) => (f === photo ? cleaned : f));

      await LocksApplication.createLockContent({
        attachments: [photo, doc],
        post: lockedPost,
        lockConfig: paymentConfig,
      });

      expect(mocks.strip.mock.calls.map(([f]) => f)).toEqual([photo, doc]);
      // Two attachments, then the post.
      expect(uploaded().slice(0, 2)).toEqual([
        { contentType: 'image/webp', body: 'clean' },
        { contentType: 'application/pdf', body: 'pdf' },
      ]);
    });

    // A cleaned SVG matches no homeserver byte check, so its path extension sets its type (#2683).
    it('uploads an SVG under a path that ends in .svg', async () => {
      await LocksApplication.createLockContent({
        attachments: [picked('image/svg+xml', '<svg />'), picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      });

      expect(mocks.registerGuardedResource.mock.calls.map(([params]) => params.path)).toEqual([
        'id-1.svg',
        'id-2',
        'id-3',
      ]);
    });

    it('uploads an SVG without its scripts, through the real clean-up', async () => {
      const actual = await vi.importActual<typeof import('@/libs/image/stripImageMetadata')>(
        '@/libs/image/stripImageMetadata',
      );
      mocks.strip.mockImplementation(actual.stripImageMetadata);
      const svg = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<svg xmlns="http://www.w3.org/2000/svg" onload="steal()">',
        '<script>steal()</script>',
        '<foreignObject><iframe src="https://evil.example"></iframe></foreignObject>',
        '<a href="javascript:steal()"><circle cx="8" cy="8" r="4" onclick="steal()"/></a>',
        '</svg>',
      ].join('');

      await LocksApplication.createLockContent({
        attachments: [picked('image/svg+xml', svg)],
        post: lockedPost,
        lockConfig: paymentConfig,
      });

      const [{ path }] = mocks.registerGuardedResource.mock.calls[0];
      const [{ contentType, body }] = uploaded();
      expect(path).toMatch(/\.svg$/);
      expect(contentType).toBe('image/svg+xml');
      expect(body).toMatch(/^<svg/);
      expect(body).toContain('<circle');
      expect(body).not.toMatch(/steal|evil|script|foreignObject|iframe/);
    });

    it('cleans one file at a time, never two at once', async () => {
      let active = 0;
      let peak = 0;
      mocks.strip.mockImplementation(async (f) => {
        peak = Math.max(peak, ++active);
        await new Promise((resolve) => setTimeout(resolve, 0));
        active--;
        return f;
      });

      await LocksApplication.createLockContent({
        attachments: [picked('image/png'), picked('image/png'), picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      });

      expect(mocks.strip).toHaveBeenCalledTimes(3);
      expect(peak).toBe(1);
    });

    it('wraps a size-limit failure as a local validation error carrying the kind, before any upload', async () => {
      const cause = new Error('IMAGE_UPLOAD_SIZE_LIMIT:gif');
      mocks.strip.mockRejectedValue(cause);

      const error = await LocksApplication.createLockContent({
        attachments: [picked('image/gif')],
        post: lockedPost,
        lockConfig: paymentConfig,
      }).catch((caught: unknown) => caught);

      expect(error).toMatchObject({
        category: ErrorCategory.Validation,
        code: ValidationErrorCode.INVALID_INPUT,
        service: ErrorService.Local,
        context: { [IMAGE_UPLOAD_SIZE_LIMIT_KIND_CONTEXT_KEY]: 'gif' },
        cause,
      });
      expect(getImageUploadSizeLimitToastMessage(error, imageMessage)).toContain('This GIF exceeds');
      expect(mocks.registerGuardedResource).not.toHaveBeenCalled();
      expect(mocks.creatorCreateContentLock).not.toHaveBeenCalled();
    });

    it('wraps any other clean-up failure as a local validation error, not a Lock Server one', async () => {
      mocks.strip.mockRejectedValue(new Error('decode failed'));

      const error = await LocksApplication.createLockContent({
        attachments: [picked('image/png')],
        post: lockedPost,
        lockConfig: paymentConfig,
      }).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ category: ErrorCategory.Validation, service: ErrorService.Local });
      expect(getImageUploadSizeLimitToastMessage(error, imageMessage)).toBeNull();
      expect(mocks.registerGuardedResource).not.toHaveBeenCalled();
    });

    it('uploads nothing when a later file fails the clean-up', async () => {
      mocks.strip.mockImplementationOnce(async (f) => f).mockRejectedValueOnce(new Error('decode failed'));

      await expect(
        LocksApplication.createLockContent({
          attachments: [picked('image/png'), picked('image/png')],
          post: lockedPost,
          lockConfig: paymentConfig,
        }),
      ).rejects.toMatchObject({ category: ErrorCategory.Validation });

      expect(mocks.registerGuardedResource).not.toHaveBeenCalled();
    });
  });
});
const VALID_LOCK_HOST = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
const VALID_LOCK_URL = `pubky://${VALID_LOCK_HOST}/pub/app.locks/lock1.json`;
// Cached rows are served only when their creator is the lock URL host.
const VALID_LOCK_CREATOR = `pubky${VALID_LOCK_HOST}`;

const lockFile: LockFile = {
  version: 1,
  creator: 'pubkybob',
  primary_resource: { path: '/priv/app.locks/content/x', hash: 'h', content_type: 'application/octet-stream', size: 1 },
  secondary_resources: {},
  criteria: [{ criterion_id: 'c1', verifier_type: 'paykit-payment', params: { amount: '1000', asset: 'BTC' } }],
  lock_logic: { type: 'all', criteria: ['c1'] },
  access_policy: { requested_credential_ttl_seconds: 900 },
  lock_server: { override: 'pubkyserver' },
};

describe('LocksApplication.fetchLockFile', () => {
  beforeEach(() => vi.clearAllMocks());

  it('throws a validation error for a malformed lock url (the single failure origin)', async () => {
    await expect(LocksApplication.fetchLockFile({ lockUrl: 'https://example.com/lock.json' })).rejects.toThrow();
    expect(mocks.readContentLock).not.toHaveBeenCalled();
  });

  it('reads the public lock.json through the SDK for a valid lock url', async () => {
    mocks.readContentLock.mockResolvedValue(lockFile);

    const result = await LocksApplication.fetchLockFile({ lockUrl: VALID_LOCK_URL });

    expect(mocks.readContentLock).toHaveBeenCalledWith(VALID_LOCK_URL);
    expect(result).toEqual(lockFile);
    expect(mocks.cacheDescriptor).toHaveBeenCalledWith({ lockId: 'lock1', descriptor: lockFile });
  });

  it('does not change the cache when the lock file read fails', async () => {
    mocks.readContentLock.mockRejectedValue(new Error('offline'));
    await expect(LocksApplication.fetchLockFile({ lockUrl: VALID_LOCK_URL })).rejects.toThrow('offline');
    expect(mocks.cacheDescriptor).not.toHaveBeenCalled();
  });

  it('returns a valid lock file even when caching fails', async () => {
    mocks.readContentLock.mockResolvedValue(lockFile);
    mocks.cacheDescriptor.mockRejectedValueOnce(new Error('cache unavailable'));

    await expect(LocksApplication.fetchLockFile({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(lockFile);
  });
});

describe('LocksApplication.getOrFetchLockFile', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses the local descriptor without a network read', async () => {
    mocks.cacheGet.mockResolvedValueOnce({ id: 'lock1', creator: VALID_LOCK_CREATOR, descriptor: lockFile });

    await expect(LocksApplication.getOrFetchLockFile({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(lockFile);
    expect(mocks.readContentLock).not.toHaveBeenCalled();
  });

  it('fetches on a cache miss or local read failure', async () => {
    mocks.readContentLock.mockResolvedValue(lockFile);

    await expect(LocksApplication.getOrFetchLockFile({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(lockFile);
    mocks.cacheGet.mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    await expect(LocksApplication.getOrFetchLockFile({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(lockFile);

    expect(mocks.readContentLock).toHaveBeenCalledTimes(2);
  });
});

describe('LocksApplication cached post ownership', () => {
  beforeEach(() => vi.clearAllMocks());

  it('never serves the creator original as a reader unlock', async () => {
    const post = { content: 'private original', kind: 'short', attachments: null };
    mocks.cacheGet.mockResolvedValueOnce({ id: 'lock1', creator: VALID_LOCK_CREATOR, post });
    await expect(LocksApplication.getUnlockedPost({ lockUrl: VALID_LOCK_URL })).resolves.toBeNull();

    mocks.cacheGet.mockResolvedValueOnce({ id: 'lock1', creator: VALID_LOCK_CREATOR, post });
    await expect(LocksApplication.getOwnPost({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(post);
  });

  it('serves a completed reader unlock, including a marker timestamp of zero', async () => {
    const post = { content: 'paid', kind: 'short', attachments: null };
    mocks.cacheGet.mockResolvedValue({ id: 'lock1', creator: VALID_LOCK_CREATOR, post, unlockedAt: 0 });
    await expect(LocksApplication.getUnlockedPost({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(post);
  });

  it('serves a row written from a replica marker before its descriptor arrived (no creator yet)', async () => {
    const post = { content: 'paid', kind: 'short', attachments: null };
    mocks.cacheGet.mockResolvedValue({ id: 'lock1', creator: '', post, unlockedAt: 1 });
    await expect(LocksApplication.getUnlockedPost({ lockUrl: VALID_LOCK_URL })).resolves.toEqual(post);
  });

  it('ignores a cached lock file or own post whose creator is not the lock URL host', async () => {
    const post = { content: 'paid', kind: 'short', attachments: null };
    const descriptor = { ...lockFile, creator: VALID_LOCK_CREATOR };
    const row = { id: 'lock1', creator: VALID_LOCK_CREATOR, descriptor, post, unlockedAt: 1 };
    const otherHostUrl = `pubky://${MOCK_LOCK_AUTHOR_PUBKY}/pub/app.locks/lock1.json`;
    mocks.cacheGet.mockResolvedValue(row);

    await expect(LocksApplication.getLockFile({ lockUrl: otherHostUrl })).resolves.toBeNull();
    await expect(LocksApplication.getOwnPost({ lockUrl: otherHostUrl })).resolves.toBeNull();
    // The reader's copy is theirs whatever the URL host says; the network read does the same.
    await expect(LocksApplication.getUnlockedPost({ lockUrl: otherHostUrl })).resolves.toEqual(post);
  });
});

describe('LocksApplication (payment unlock)', () => {
  const lockFile = asOpaque<LockFile>({
    creator: 'pubkybob',
    criteria: [
      { criterion_id: 'criterion-1', verifier_type: 'paykit-payment', params: { amount: '1000', asset: 'BTC' } },
    ],
  });
  const lockUrl = 'pubky://pubkybob/pub/app.locks/LOCK1.json';
  const purchaseRoot = 'pubky://reader1/priv/app.pubky/v1/locks/purchases/LOCK1/';
  const legacyPurchaseUrl = 'pubky://reader1/priv/social/purchases/LOCK1.json';
  const purchaseBytes = (raw: string) => ({ bytes: new TextEncoder().encode(raw), contentType: 'application/json' });
  // Listing-based ids must look like `BundleId.generate()` output or the parser skips them.
  const BUNDLE_A = 'A'.repeat(26);
  const BUNDLE_B = 'B'.repeat(26);
  const purchaseFile = (bundleId: string) => `${purchaseRoot}${bundleId}.json`;
  const socialPurchaseFile = (bundleId: string) => `pubky://reader1/priv/social/purchases/LOCK1/${bundleId}.json`;
  const task = mockVerificationTask;
  /** Answers each id's lookup from the map; an id outside it reads as "never received". */
  const lookups = (byId: Record<string, ReturnType<typeof task> | null>) =>
    mocks.lookupVerificationTask.mockImplementation(async (_creator: string, id: string) => byId[id] ?? null);
  const lookedUp = () => mocks.lookupVerificationTask.mock.calls.map(([, id]) => id);
  const withPrimary = () =>
    asOpaque<LockFile>({
      creator: 'pubkybob',
      secondary_resources: {},
      primary_resource: {
        path: '/priv/app.locks/content/a.json',
        hash: 'h',
        content_type: 'application/json',
        size: 1,
      },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAll.mockResolvedValue([]);
    mocks.getBytesIfExists.mockResolvedValue(null);
    mocks.lookupVerificationTask.mockResolvedValue(null);
  });

  describe('fetchResolvedPurchase', () => {
    const params = { lockFile, lockUrl, readerPubky: 'reader1' };

    it('returns null, without a lookup, when nothing is saved for the lock', async () => {
      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toBeNull();
      expect(mocks.listAll).toHaveBeenCalledWith({ baseDirectory: purchaseRoot });
      expect(mocks.socialGetBytesIfExists).toHaveBeenCalledWith(legacyPurchaseUrl);
      expect(mocks.lookupVerificationTask).not.toHaveBeenCalled();
    });

    // Builds before #2827 saved one file per lock; those purchases must stay reachable.
    it('reads the legacy single-file layout', async () => {
      mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes('{"bundle_id":"saved-1"}'));
      lookups({ 'saved-1': task('pending') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'reusable',
        bundleId: 'saved-1',
        task: task('pending'),
      });
    });

    it('counts a legacy id that is also saved per bundle once', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes(`{"bundle_id":"${BUNDLE_A}"}`));
      lookups({ [BUNDLE_A]: task('pending') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({ bundleId: BUNDLE_A });
      expect(lookedUp()).toEqual([BUNDLE_A]);
    });

    // Not "the social root only when the new one is empty": the paid id may be the one only it has.
    it('ranks the ids under both roots together', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_B)]);
      mocks.socialListAll.mockResolvedValue([`pubky://reader1/priv/social/purchases/LOCK1/${BUNDLE_A}.json`]);
      lookups({ [BUNDLE_A]: task('completed'), [BUNDLE_B]: task('pending') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({ bundleId: BUNDLE_A });
      expect(mocks.socialListAll).toHaveBeenCalledWith({
        baseDirectory: 'pubky://reader1/priv/social/purchases/LOCK1/',
      });
    });

    // Two devices each minted an id (#2827): the one that was paid wins, whatever its order.
    it('prefers a completed id over one still paying', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [BUNDLE_A]: task('pending'), [BUNDLE_B]: task('completed') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'reusable',
        bundleId: BUNDLE_B,
        task: task('completed'),
      });
      expect(lookedUp()).toEqual([BUNDLE_A, BUNDLE_B]);
    });

    // Same rank → lowest id, so both devices continue the same payment on their next open.
    it('breaks a tie on the lowest id', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_B), purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: task('in_progress'), [BUNDLE_B]: task('pending') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({ bundleId: BUNDLE_A });
    });

    it('prefers an id the server never received over one that nobody can have paid', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [BUNDLE_A]: task('failed', { knownUnpaid: true }) });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'reusable',
        bundleId: BUNDLE_B,
        task: null,
      });
    });

    // Submitting the unreceived one is a new payment beside one that the reader may have made.
    it.each([BUNDLE_A, BUNDLE_B])('prefers an ended id that may be paid over one never received: %s', async (ended) => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [ended]: task('expired') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'terminal',
        bundleId: ended,
        status: 'expired',
        readerNotPayable: false,
        knownUnpaid: false,
      });
    });

    // A reported `failed` makes Try again check the wallet first; a reported `expired` skips the check.
    it('reports terminal as failed over expired when every saved id ended', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [BUNDLE_A]: task('expired'), [BUNDLE_B]: task('failed') });

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'terminal',
        bundleId: BUNDLE_B,
        status: 'failed',
        readerNotPayable: false,
        knownUnpaid: false,
      });
    });

    // One of them may be the id that the reader paid, whichever ended last.
    it.each([
      ['every saved id is known unpaid', true, true, true],
      ['another saved id may be paid', true, false, false],
      ['none is known unpaid', false, false, false],
    ])('reports an ended purchase as known unpaid only when %s', async (_label, a, b, knownUnpaid) => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      for (const [first, second] of [
        [a, b],
        [b, a],
      ]) {
        lookups({
          [BUNDLE_A]: task('expired', { knownUnpaid: first }),
          [BUNDLE_B]: task('expired', { knownUnpaid: second }),
        });
        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({
          kind: 'terminal',
          knownUnpaid,
        });
      }
    });

    describe('readerNotPayable on an ended purchase', () => {
      const OLDER = '2026-10-08T09:52:51.22186Z';
      const NEWER = '2026-10-08T14:07:15.417445Z';
      const notPayable = (completedAt: string) =>
        task('failed', { readerNotPayable: true, knownUnpaid: true, completedAt });

      it('reports the only saved id', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
        lookups({ [BUNDLE_A]: notPayable(OLDER) });

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
          kind: 'terminal',
          bundleId: BUNDLE_A,
          status: 'failed',
          readerNotPayable: true,
          knownUnpaid: true,
        });
      });

      // A reader who fixed their wallet and then failed for another reason must not go back to the wallet screen.
      // Ids are not time-ordered, so each pair runs both ways round.
      it.each([
        ['a later generic failure', notPayable(OLDER), task('failed', { completedAt: NEWER }), false],
        ['a later rejection in Bitkit', notPayable(OLDER), task('expired', { completedAt: NEWER }), false],
        ['an earlier generic failure', notPayable(NEWER), task('failed', { completedAt: OLDER }), true],
        ['an earlier rejection in Bitkit', notPayable(NEWER), task('expired', { completedAt: OLDER }), true],
        ['a time that cannot be parsed', notPayable(OLDER), task('failed', { completedAt: 'soon' }), true],
      ])('lets the attempt that ended last decide, against %s', async (_label, wallet, other, readerNotPayable) => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);

        for (const [a, b] of [
          [wallet, other],
          [other, wallet],
        ]) {
          lookups({ [BUNDLE_A]: a, [BUNDLE_B]: b });
          await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({
            kind: 'terminal',
            status: 'failed',
            readerNotPayable,
          });
        }
      });

      it('leaves the rank in charge of the id', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
        lookups({ [BUNDLE_A]: task('failed', { completedAt: OLDER }), [BUNDLE_B]: notPayable(NEWER) });

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toMatchObject({
          bundleId: BUNDLE_A,
          readerNotPayable: true,
        });
      });
    });

    // Fail closed: something was purchased and its handle is gone — minting a fresh id could pay twice.
    it.each([
      ['an unreadable legacy file', () => mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes('garbage'))],
      [
        'a file under the lock root whose name is not a bundle id',
        () => mocks.listAll.mockResolvedValue([`${purchaseRoot}notes.json`, purchaseFile(BUNDLE_A)]),
      ],
    ])('throws on %s instead of pretending there is none', async (_label, arrange) => {
      arrange();

      await expect(LocksApplication.fetchResolvedPurchase(params)).rejects.toMatchObject({
        code: ValidationErrorCode.INVALID_INPUT,
        operation: 'fetchResolvedPurchase',
      });
      expect(mocks.lookupVerificationTask).not.toHaveBeenCalled();
    });

    // An id whose state is unknown must not be ranked: a fresh one minted beside it could pay twice.
    it.each([
      ['the listing', () => mocks.listAll.mockRejectedValue(new Error('offline'))],
      ['one lookup beside an unreceived id', () => lookups({}).mockRejectedValueOnce(new Error('HTTP 503'))],
      [
        'one lookup beside a running id',
        () => lookups({ [BUNDLE_B]: task('pending') }).mockRejectedValueOnce(new Error('HTTP 503')),
      ],
      [
        'one lookup beside an ended id',
        () => lookups({ [BUNDLE_B]: task('expired') }).mockRejectedValueOnce(new Error('HTTP 503')),
      ],
    ])('rethrows when %s fails', async (_step, fail) => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      fail();

      await expect(LocksApplication.fetchResolvedPurchase(params)).rejects.toThrow();
    });

    // The Lock Server refuses a viewer's lookup for the region as it refuses their submission (HTTP 451).
    describe("when the Lock Server refuses the lookup for the reader's region", () => {
      const blocked = { regionBlocked: true };

      it('reports region-blocked for a saved id, not a failed check', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
        mocks.lookupVerificationTask.mockResolvedValue(blocked);

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({ kind: 'region-blocked' });
      });

      it('reports region-blocked when every saved id is refused', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
        mocks.lookupVerificationTask.mockResolvedValue(blocked);

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({ kind: 'region-blocked' });
        expect(lookedUp()).toEqual([BUNDLE_A, BUNDLE_B]);
      });

      it('reports region-blocked over another lookup that merely failed', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
        mocks.lookupVerificationTask.mockResolvedValueOnce(blocked).mockRejectedValueOnce(new Error('HTTP 503'));

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({ kind: 'region-blocked' });
      });

      it('does not rank a refused id: a completed one still wins', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
        mocks.lookupVerificationTask.mockResolvedValueOnce(blocked).mockResolvedValueOnce(task('completed'));

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
          kind: 'reusable',
          bundleId: BUNDLE_B,
          task: task('completed'),
        });
      });

      it('does not treat a refused id as one the server never received', async () => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
        mocks.lookupVerificationTask.mockResolvedValueOnce(blocked).mockResolvedValueOnce(task('pending'));

        await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({ kind: 'region-blocked' });
      });
    });

    // Nothing outranks `completed`, so a paid id still unlocks while another id's lookup is down.
    it('returns a completed id even when another lookup fails', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [BUNDLE_B]: task('completed') }).mockRejectedValueOnce(new Error('HTTP 503'));

      await expect(LocksApplication.fetchResolvedPurchase(params)).resolves.toEqual({
        kind: 'reusable',
        bundleId: BUNDLE_B,
        task: task('completed'),
      });
    });

    it('never writes or deletes', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes('{"bundle_id":"saved-1"}'));
      lookups({ [BUNDLE_A]: task('failed'), 'saved-1': task('expired') });

      await LocksApplication.fetchResolvedPurchase(params);
      expect(mocks.putBlob).not.toHaveBeenCalled();
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });
  });

  describe('startPayment', () => {
    const params = { lockFile, lockUrl, readerPubky: 'reader1', isRetry: false, saysNotPaid: false };
    /** Try again, I completed the steps, Check again. */
    const retryParams = { ...params, isRetry: true };
    /** I haven't paid, try again. */
    const notPaidParams = { ...retryParams, saysNotPaid: true };

    beforeEach(() => {
      mocks.generateBundleId.mockResolvedValue('fresh-1');
      mocks.putBlob.mockResolvedValue(undefined);
      mocks.submitProof.mockResolvedValue({ status: 'pending' });
    });

    it('mints a bundle id, saves it under both roots BEFORE submitting, and returns it with the status', async () => {
      await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: 'fresh-1', status: 'pending' });

      // The bytes matter, not just the URL: a file written with the wrong id is money nobody can
      // reach again. The social root goes first: a build before #3206 reads only that one.
      const writes = mocks.putBlob.mock.calls.map(([call]) => call as { url: string; blob: Uint8Array });
      expect(writes.map(({ url }) => url)).toEqual([socialPurchaseFile('fresh-1'), purchaseFile('fresh-1')]);
      for (const { blob } of writes) expect(GuardedContentParser.parsePurchaseFile(blob)).toBe('fresh-1');
      expect(mocks.putBlob.mock.invocationCallOrder[1]).toBeLessThan(mocks.submitProof.mock.invocationCallOrder[0]);
      expect(mocks.submitProof).toHaveBeenCalledWith({
        version: 1,
        bundle_id: 'fresh-1',
        pubky_lock_resource: 'pubkybob/pub/app.locks/LOCK1.json',
        reader_public_key: 'pubkyreader1',
        proofs: [{ criterion_id: 'criterion-1', verifier_type: 'paykit-payment', payload: {} }],
      });
    });

    // The Lock Server's 451 (paid unlocks not offered in the reader's region) is an answer, not a failure.
    it('returns regionBlocked with the saved bundle id when the Lock Server refuses the region', async () => {
      mocks.submitProof.mockResolvedValue({ regionBlocked: true });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({
        bundleId: 'fresh-1',
        regionBlocked: true,
      });
      // The id stays saved: from a supported region the same unlock replays it and creates one payment.
      expect(mocks.putBlob).toHaveBeenCalledTimes(2);
    });

    // Second attempt after a 451: the id saved by the first attempt is now looked up, and the Lock Server
    // refuses that lookup too. Nothing may be minted, written or submitted, and nothing may throw.
    it('returns regionBlocked without minting, writing or submitting when the saved id lookup is refused', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      mocks.lookupVerificationTask.mockResolvedValue({ regionBlocked: true });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({ regionBlocked: true });
      await expect(LocksApplication.startPayment(retryParams)).resolves.toEqual({ regionBlocked: true });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });

    it('submits a saved id with no task again after a region refusal, and mints nothing new', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: null });
      mocks.submitProof.mockResolvedValueOnce({ regionBlocked: true }).mockResolvedValueOnce({ status: 'pending' });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: BUNDLE_A, regionBlocked: true });
      await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: BUNDLE_A, status: 'pending' });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
    });

    // Another tab (or an earlier press) already saved an id: submit with THAT one. Minting again
    // would orphan its purchase and pay a second time.
    it('reuses a saved bundle id that is still paying, without minting or writing', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: task('pending') });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: BUNDLE_A, status: 'pending' });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
      expect(mocks.submitProof).toHaveBeenCalledWith(expect.objectContaining({ bundle_id: BUNDLE_A }));
    });

    // Only ended ids are passed over: another device may have saved a live one beside them.
    it('reuses the live id next to an ended one', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      lookups({ [BUNDLE_A]: task('failed'), [BUNDLE_B]: task('pending') });

      await expect(LocksApplication.startPayment(params)).resolves.toMatchObject({ bundleId: BUNDLE_B });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
    });

    // An automatic start queued behind another submission can find its id ended (rejected in
    // Bitkit): only the reader's Try again may send a new payment request.
    it('returns the ended status without minting or submitting when the start is automatic', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: task('expired') });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({
        bundleId: BUNDLE_A,
        status: 'expired',
        readerNotPayable: false,
        knownUnpaid: false,
      });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });

    it('passes on a not-payable reader when an automatic start finds the ended id', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: task('failed', { readerNotPayable: true, knownUnpaid: true }) });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({
        bundleId: BUNDLE_A,
        status: 'failed',
        readerNotPayable: true,
        knownUnpaid: true,
      });
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });

    it('passes on a not-payable reader from the submission', async () => {
      mocks.submitProof.mockResolvedValue({ status: 'failed', readerNotPayable: true, knownUnpaid: true });

      await expect(LocksApplication.startPayment(params)).resolves.toEqual({
        bundleId: 'fresh-1',
        status: 'failed',
        readerNotPayable: true,
        knownUnpaid: true,
      });
    });

    // The reader may have fixed the wallet, and the ended id stays failed either way.
    it('mints a fresh id past a not-payable one when the reader asks', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      lookups({ [BUNDLE_A]: task('failed', { readerNotPayable: true, knownUnpaid: true }) });

      await expect(LocksApplication.startPayment(retryParams)).resolves.toMatchObject({
        bundleId: 'fresh-1',
        status: 'pending',
      });
      expect(mocks.submitProof).toHaveBeenCalledWith(expect.objectContaining({ bundle_id: 'fresh-1' }));
    });

    // failed/expired cannot be retried — a fresh id gets its own file; the ended one stays as the
    // only handle to its invoice.
    it('mints a fresh id beside the ended ones instead of overwriting them on Try again', async () => {
      mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A)]);
      mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes('{"bundle_id":"dead-1"}'));
      lookups({
        [BUNDLE_A]: task('expired', { knownUnpaid: true }),
        'dead-1': task('failed', { knownUnpaid: true }),
      });

      await expect(LocksApplication.startPayment(retryParams)).resolves.toEqual({
        bundleId: 'fresh-1',
        status: 'pending',
      });
      expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
      expect(mocks.putBlob.mock.calls.map(([{ url }]) => url)).toEqual([
        socialPurchaseFile('fresh-1'),
        purchaseFile('fresh-1'),
      ]);
      expect(mocks.putBlob.mock.invocationCallOrder[1]).toBeLessThan(mocks.submitProof.mock.invocationCallOrder[0]);
      expect(mocks.submitProof).toHaveBeenCalledWith(expect.objectContaining({ bundle_id: 'fresh-1' }));
    });

    describe('while a saved purchase ended and may have been paid', () => {
      const DECLINED = task('expired', { knownUnpaid: true });
      const BUNDLE_C = 'C'.repeat(26);

      beforeEach(() => {
        mocks.listAll.mockResolvedValue([purchaseFile(BUNDLE_A), purchaseFile(BUNDLE_B)]);
      });

      // Try again can come from a tab that never saw that purchase end, or from a later one that was declined.
      it.each([
        ['an automatic start', 'an id the server never received', params, null],
        ['Try again', 'an id the server never received', retryParams, null],
        ['an automatic start', 'a declined one', params, DECLINED],
        ['Try again', 'a declined one', retryParams, DECLINED],
      ])('submits and saves nothing on %s beside %s', async (_press, _label, startParams, other) => {
        for (const [paid, beside] of [
          [BUNDLE_A, BUNDLE_B],
          [BUNDLE_B, BUNDLE_A],
        ]) {
          lookups({ [paid]: task('expired'), [beside]: other });
          await expect(LocksApplication.startPayment(startParams)).resolves.toMatchObject({
            status: 'expired',
            knownUnpaid: false,
          });
        }
        expect(mocks.generateBundleId).not.toHaveBeenCalled();
        expect(mocks.putBlob).not.toHaveBeenCalled();
        expect(mocks.submitProof).not.toHaveBeenCalled();
      });

      it('submits the id the server never received, and no new one, when the reader says they have not paid', async () => {
        lookups({ [BUNDLE_A]: task('expired'), [BUNDLE_B]: null });

        await expect(LocksApplication.startPayment(notPaidParams)).resolves.toMatchObject({ bundleId: BUNDLE_B });
        expect(mocks.submitProof).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ bundle_id: BUNDLE_B }));
        expect(mocks.generateBundleId).not.toHaveBeenCalled();
        expect(mocks.putBlob).not.toHaveBeenCalled();
      });

      it('mints one id when the reader says they have not paid and every saved one ended', async () => {
        lookups({ [BUNDLE_A]: task('expired'), [BUNDLE_B]: DECLINED });

        await expect(LocksApplication.startPayment(notPaidParams)).resolves.toMatchObject({ bundleId: 'fresh-1' });
        expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
        expect(mocks.submitProof).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ bundle_id: 'fresh-1' }));
      });

      it.each([
        ['an automatic start', params],
        ['Try again', retryParams],
        ["I haven't paid", notPaidParams],
      ])('still continues a running or completed purchase on %s', async (_press, startParams) => {
        mocks.listAll.mockResolvedValue([BUNDLE_A, BUNDLE_B, BUNDLE_C].map(purchaseFile));
        for (const status of ['pending', 'completed'] as const) {
          lookups({ [BUNDLE_A]: task('expired'), [BUNDLE_B]: null, [BUNDLE_C]: task(status) });
          await expect(LocksApplication.startPayment(startParams)).resolves.toMatchObject({ bundleId: BUNDLE_C });
        }
        expect(mocks.generateBundleId).not.toHaveBeenCalled();
      });
    });

    /** Installs a fake `navigator.locks` and hands back the restore. */
    const stubLockManager = (request: unknown) => {
      const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
      Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
      return () => {
        if (original) Object.defineProperty(navigator, 'locks', original);
        else Reflect.deleteProperty(navigator, 'locks');
      };
    };

    it('serializes the read-mint-write-submit section for the same reader and lock', async () => {
      const saved: string[] = [];
      mocks.generateBundleId.mockResolvedValue(BUNDLE_A);
      mocks.listAll.mockImplementation(async () => saved.filter((url) => !url.includes('/priv/social/')));
      mocks.socialListAll.mockImplementation(async () => saved.filter((url) => url.includes('/priv/social/')));
      mocks.putBlob.mockImplementation(async ({ url }: { url: string }) => {
        saved.push(url);
      });

      let tail = Promise.resolve();
      const request = vi.fn((name: string, callback: () => Promise<unknown>) => {
        const result = tail.then(callback);
        tail = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      });
      const restore = stubLockManager(request);

      try {
        const [first, second] = await Promise.all([
          LocksApplication.startPayment(params),
          LocksApplication.startPayment(params),
        ]);

        expect(request).toHaveBeenCalledTimes(2);
        expect(request).toHaveBeenNthCalledWith(1, 'locks-pay:reader1:LOCK1', expect.any(Function));
        expect(mocks.generateBundleId).toHaveBeenCalledTimes(1);
        expect(mocks.putBlob).toHaveBeenCalledTimes(2);
        expect(mocks.submitProof.mock.calls.map(([bundle]) => bundle.bundle_id)).toEqual([BUNDLE_A, BUNDLE_A]);
        expect(first.bundleId).toBe(second.bundleId);
      } finally {
        restore();
      }
    });

    // Callers treat every rejection as already reported by an Err factory; `request` has none behind it.
    it('turns a Web Locks failure into a reported AppError', async () => {
      const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      const restore = stubLockManager(vi.fn().mockRejectedValue(new DOMException('detached', 'InvalidStateError')));

      try {
        await expect(LocksApplication.startPayment(params)).rejects.toMatchObject({
          operation: 'LocksApplication.startPayment',
        });
        expect(errorSpy).toHaveBeenCalled();
        expect(mocks.submitProof).not.toHaveBeenCalled();
      } finally {
        restore();
        errorSpy.mockRestore();
      }
    });

    // The wrapper must not turn a reported failure into a second report with a new operation name.
    it('rethrows a failure from inside the lock unchanged', async () => {
      const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});
      const submitFailure = Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'paykit down', {
        service: ErrorService.Locks,
        operation: 'LocksService.submitProof',
      });
      // The factory reported it on construction; only a SECOND report would be the bug.
      errorSpy.mockClear();
      mocks.submitProof.mockRejectedValue(submitFailure);
      const restore = stubLockManager(vi.fn((_name: string, callback: () => Promise<unknown>) => callback()));

      try {
        await expect(LocksApplication.startPayment(params)).rejects.toBe(submitFailure);
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        restore();
        errorSpy.mockRestore();
      }
    });

    it('does not submit when saving the fresh id fails', async () => {
      mocks.putBlob.mockRejectedValue(new Error('offline'));

      await expect(LocksApplication.startPayment(params)).rejects.toThrow();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });

    describe('when the homeserver refuses the purchase-file PUT', () => {
      const homeserverError = (body: string, status = 409) =>
        httpStatusCodeToError(
          status,
          `Request failed: Server responded with an error: ${status} - ${body}`,
          ErrorService.Homeserver,
          'putBlob',
          purchaseFile(BUNDLE_A),
        );

      beforeEach(() => {
        installHomeserverWriteRetryDependenciesForTests({ sleep: async () => {}, random: () => 0 });
        mocks.generateBundleId.mockResolvedValue(BUNDLE_A);
      });

      afterEach(() => {
        installHomeserverWriteRetryDependenciesForTests(null);
      });

      // The conflict says the purchases changed after they were read; here the late write landed.
      it('re-reads the purchases after the publish conflict and reuses the id that landed', async () => {
        const saved: string[] = [];
        mocks.socialListAll.mockImplementation(async () => [...saved]);
        mocks.putBlob.mockImplementationOnce(async ({ url }: { url: string }) => {
          saved.push(url);
          throw homeserverError(HOMESERVER_PUBLISH_CONFLICT_MESSAGE);
        });

        await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: BUNDLE_A, status: 'pending' });
        expect(mocks.listAll).toHaveBeenCalledTimes(2);
        expect(mocks.generateBundleId).toHaveBeenCalledOnce();
        expect(mocks.putBlob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ fence: expect.anything() }));
        expect(mocks.submitProof).toHaveBeenCalledWith(expect.objectContaining({ bundle_id: BUNDLE_A }));
      });

      // A failed second PUT leaves the id under the social root, which every build reads until #3207.
      it('reuses the id from the social root when the PUT under the new root fails', async () => {
        const socialSaved: string[] = [];
        mocks.socialListAll.mockImplementation(async () => [...socialSaved]);
        mocks.putBlob
          .mockImplementationOnce(async ({ url }: { url: string }) => {
            socialSaved.push(url);
          })
          .mockRejectedValueOnce(homeserverError('Service Unavailable', 503));

        await expect(LocksApplication.startPayment(params)).resolves.toEqual({ bundleId: BUNDLE_A, status: 'pending' });
        expect(socialSaved).toEqual([socialPurchaseFile(BUNDLE_A)]);
        expect(mocks.generateBundleId).toHaveBeenCalledOnce();
        expect(mocks.putBlob).toHaveBeenCalledTimes(2);
        expect(mocks.submitProof).toHaveBeenCalledWith(expect.objectContaining({ bundle_id: BUNDLE_A }));
      });

      it('does not re-read or submit after a path collision', async () => {
        mocks.putBlob.mockRejectedValueOnce(homeserverError('File/folder path collision'));

        await expect(LocksApplication.startPayment(params)).rejects.toMatchObject({ context: { statusCode: 409 } });
        expect(mocks.listAll).toHaveBeenCalledOnce();
        expect(mocks.submitProof).not.toHaveBeenCalled();
      });
    });

    // Fail closed: a saved file that cannot be read means a purchase exists and its id is lost.
    it('does not mint a replacement for an unreadable saved id', async () => {
      mocks.socialGetBytesIfExists.mockResolvedValue(purchaseBytes('garbage'));

      await expect(LocksApplication.startPayment(params)).rejects.toMatchObject({
        code: ValidationErrorCode.INVALID_INPUT,
        operation: 'fetchResolvedPurchase',
      });
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });

    // A URL with no lock id must fail before any read or write: there is no file path to save an id under.
    it.each([
      ['fetchResolvedPurchase', (lockUrl: string) => LocksApplication.fetchResolvedPurchase({ ...params, lockUrl })],
      ['startPayment', (lockUrl: string) => LocksApplication.startPayment({ ...params, lockUrl })],
    ])('%s rejects a lock URL without a lock id before touching the homeserver', async (_name, call) => {
      await expect(call('pubky://pubkybob/pub/app.locks/')).rejects.toMatchObject({
        code: ValidationErrorCode.INVALID_INPUT,
      });
      expect(mocks.listAll).not.toHaveBeenCalled();
      expect(mocks.getBytesIfExists).not.toHaveBeenCalled();
      expect(mocks.generateBundleId).not.toHaveBeenCalled();
      expect(mocks.putBlob).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });
  });

  describe('fetchPaykitConnectionState', () => {
    it('reads the link state for the lock creator and bundle', async () => {
      mocks.lookupPaykitConnectionState.mockResolvedValue('handshake');

      await expect(LocksApplication.fetchPaykitConnectionState({ lockFile, bundleId: 'saved-1' })).resolves.toBe(
        'handshake',
      );

      expect(mocks.lookupPaykitConnectionState).toHaveBeenCalledWith('pubkybob', 'saved-1', undefined);
      // Read-only: it must not touch the purchase file or submit anything.
      expect(mocks.getBytesIfExists).not.toHaveBeenCalled();
      expect(mocks.submitProof).not.toHaveBeenCalled();
    });
  });

  describe('fetchPurchasedLockIds', () => {
    // A build before #3206 can still save an id under the social root, and so can a failed second PUT in
    // `startPayment`: without it, a paid lock loses the recovery of content it never received.
    it('lists the reader purchases with one listing per root, in both layouts', async () => {
      mocks.listAll.mockResolvedValue([`pubky://reader1/priv/app.pubky/v1/locks/purchases/lock3/${BUNDLE_B}.json`]);
      mocks.socialListAll.mockResolvedValue([
        'pubky://reader1/priv/social/purchases/lock1.json',
        `pubky://reader1/priv/social/purchases/lock2/${BUNDLE_A}.json`,
      ]);

      await expect(LocksApplication.fetchPurchasedLockIds({ readerPubky: 'reader1' })).resolves.toEqual([
        'lock3',
        'lock1',
        'lock2',
      ]);
      expect(mocks.listAll).toHaveBeenCalledWith({
        baseDirectory: 'pubky://reader1/priv/app.pubky/v1/locks/purchases/',
      });
      expect(mocks.socialListAll).toHaveBeenCalledWith({ baseDirectory: 'pubky://reader1/priv/social/purchases/' });
    });
  });

  describe('fetchPaidContent', () => {
    // A fresh credential on every call is what makes an expired one a non-event: nothing is stored
    // to invalidate, so calling again IS the recovery.
    it('mints a credential and reads the guarded content with it', async () => {
      mocks.issueAccessCredential.mockResolvedValue({ credential: 'cred-abc', expires_at: 'e' });
      mocks.proxyReadGuardedResource.mockResolvedValue(
        new TextEncoder().encode('{"content":"paid","kind":"short","attachments":null}'),
      );

      const content = await LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });

      expect(mocks.issueAccessCredential).toHaveBeenCalledWith('pubkybob', 'bundle-1');
      expect(mocks.proxyReadGuardedResource).toHaveBeenCalledWith('cred-abc', 'a.json');
      expect(content.post.content).toBe('paid');
    });

    // Replication belongs to the caller, which owns the single path that writes a replica.
    it('does not write the replica itself', async () => {
      mocks.issueAccessCredential.mockResolvedValue({ credential: 'cred-abc', expires_at: 'e' });
      mocks.proxyReadGuardedResource.mockResolvedValue(
        new TextEncoder().encode('{"content":"paid","kind":"short","attachments":null}'),
      );

      await LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
      expect(mocks.putBlob).not.toHaveBeenCalled();
    });

    // #3047: purchase recovery and the pay dialog can ask for the same completed purchase at once.
    describe('single flight per purchase', () => {
      const withAttachment = () =>
        asOpaque<LockFile>({
          ...withPrimary(),
          secondary_resources: {
            '/priv/app.locks/content/b.png': { hash: 'h', content_type: 'image/png', size: 1 },
          },
        });
      const postWithAttachment = new TextEncoder().encode(
        '{"content":"paid","kind":"image","attachments":["pubky://pubkybob/priv/app.locks/content/b.png"]}',
      );
      const readsOf = (path: string) =>
        mocks.proxyReadGuardedResource.mock.calls.filter(([, readPath]) => readPath === path).length;

      it('shares one credential and one download between concurrent callers', async () => {
        const credential = Promise.withResolvers<{ credential: string; expires_at: string }>();
        mocks.issueAccessCredential.mockReturnValue(credential.promise);
        mocks.proxyReadGuardedResource.mockImplementation(async (_credential: string, path: string) =>
          path === 'a.json' ? postWithAttachment : new Uint8Array([1]),
        );
        const lockFile = withAttachment();

        const first = LocksApplication.fetchPaidContent({ lockFile, bundleId: 'bundle-1' });
        const second = LocksApplication.fetchPaidContent({ lockFile, bundleId: 'bundle-1' });
        credential.resolve({ credential: 'cred-abc', expires_at: 'e' });
        const [a, b] = await Promise.all([first, second]);

        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(1);
        expect(readsOf('a.json')).toBe(1);
        expect(readsOf('b.png')).toBe(1);
        expect(b).toBe(a);
        expect(a.attachments).toHaveLength(1);
      });

      it('gives every waiting caller the same failure, then starts fresh on the next call', async () => {
        const credential = Promise.withResolvers<{ credential: string; expires_at: string }>();
        mocks.issueAccessCredential.mockReturnValueOnce(credential.promise);
        const failure = new Error('lock server down');

        const first = LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        const second = LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        credential.reject(failure);
        await expect(first).rejects.toBe(failure);
        await expect(second).rejects.toBe(failure);
        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(1);

        mocks.issueAccessCredential.mockResolvedValue({ credential: 'cred-2', expires_at: 'e' });
        mocks.proxyReadGuardedResource.mockResolvedValue(
          new TextEncoder().encode('{"content":"paid","kind":"short","attachments":null}'),
        );
        await expect(
          LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' }),
        ).resolves.toMatchObject({ post: { content: 'paid' } });
        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(2);
        expect(mocks.proxyReadGuardedResource).toHaveBeenLastCalledWith('cred-2', 'a.json');
      });

      it('starts a new download after a successful one settles', async () => {
        mocks.issueAccessCredential.mockResolvedValue({ credential: 'cred-abc', expires_at: 'e' });
        mocks.proxyReadGuardedResource.mockResolvedValue(
          new TextEncoder().encode('{"content":"paid","kind":"short","attachments":null}'),
        );
        await LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        await LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(2);
      });

      // A deliberate retry (Check again) must not join the request it is retrying: with no Lock Server
      // time limit yet (#3026), a hung credential or guarded read would otherwise park the reader for good.
      it('starts a fresh request when asked, and later callers join the fresh one', async () => {
        const stuck = Promise.withResolvers<{ credential: string; expires_at: string }>();
        const second = Promise.withResolvers<{ credential: string; expires_at: string }>();
        mocks.issueAccessCredential.mockReturnValueOnce(stuck.promise).mockReturnValueOnce(second.promise);
        mocks.proxyReadGuardedResource.mockResolvedValue(
          new TextEncoder().encode('{"content":"paid","kind":"short","attachments":null}'),
        );

        const first = LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        const retry = LocksApplication.fetchPaidContent(
          { lockFile: withPrimary(), bundleId: 'bundle-1' },
          { fresh: true },
        );
        expect(retry).not.toBe(first);
        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(2);

        // The replaced request settling late must not evict the fresh one.
        stuck.reject(new Error('hung read finally gave up'));
        await expect(first).rejects.toThrow('hung read finally gave up');
        const later = LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' });
        expect(later).toBe(retry);
        expect(mocks.issueAccessCredential).toHaveBeenCalledTimes(2);

        second.resolve({ credential: 'cred-2', expires_at: 'e' });
        await expect(later).resolves.toMatchObject({ post: { content: 'paid' } });
        expect(mocks.proxyReadGuardedResource.mock.calls).toEqual([['cred-2', 'a.json']]);
      });

      it('never shares a request between different bundle ids or creators', async () => {
        const held = Promise.withResolvers<{ credential: string; expires_at: string }>();
        mocks.issueAccessCredential.mockReturnValue(held.promise);
        const runs = [
          LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-1' }),
          LocksApplication.fetchPaidContent({ lockFile: withPrimary(), bundleId: 'bundle-2' }),
          LocksApplication.fetchPaidContent({
            lockFile: asOpaque<LockFile>({ ...withPrimary(), creator: 'pubkycarol' }),
            bundleId: 'bundle-1',
          }),
        ];
        expect(mocks.issueAccessCredential.mock.calls).toEqual([
          ['pubkybob', 'bundle-1'],
          ['pubkybob', 'bundle-2'],
          ['pubkycarol', 'bundle-1'],
        ]);
        held.reject(new Error('settle'));
        await Promise.allSettled(runs);
      });
    });
  });

  describe('fetchPaymentStatus', () => {
    it('passes the null through when the submission never reached the server', async () => {
      mocks.lookupVerificationTask.mockResolvedValue(null);
      await expect(LocksApplication.fetchPaymentStatus({ lockFile, bundleId: 'bundle-1' })).resolves.toBeNull();
      expect(mocks.lookupVerificationTask).toHaveBeenCalledWith('pubkybob', 'bundle-1', undefined);
    });

    it('returns the task the server holds', async () => {
      const task = mockVerificationTask('pending', {
        walletSetupNeeded: true,
        admissionDeadlineAt: '2026-10-08T12:10:00Z',
      });
      mocks.lookupVerificationTask.mockResolvedValue(task);
      await expect(LocksApplication.fetchPaymentStatus({ lockFile, bundleId: 'bundle-1' })).resolves.toEqual(task);
    });

    // Mid-wait a refused lookup is no news, like a failed one: the wait goes on rather than throwing.
    it('reads a lookup the Lock Server refused for the region as no news', async () => {
      mocks.lookupVerificationTask.mockResolvedValue({ regionBlocked: true });

      await expect(LocksApplication.fetchPaymentStatus({ lockFile, bundleId: 'bundle-1' })).resolves.toBeNull();
    });

    // Only a 404 means "no task"; an outage shown as null would pass for a submission that never landed.
    it('rethrows a non-404 lookup failure', async () => {
      mocks.lookupVerificationTask.mockRejectedValue(
        Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'down', { service: ErrorService.Locks, operation: 'test' }),
      );

      await expect(LocksApplication.fetchPaymentStatus({ lockFile, bundleId: 'bundle-1' })).rejects.toMatchObject({
        code: ServerErrorCode.SERVICE_UNAVAILABLE,
      });
    });
  });
});

describe('LocksApplication.fetchUnlockedContent', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the primary resource with the derived path and parses the post (no attachments)', async () => {
    const post = { content: 'secret body', kind: 'short', attachments: null };
    mocks.proxyReadGuardedResource.mockResolvedValue(new TextEncoder().encode(JSON.stringify(post)));
    const lockFile = asOpaque<LockFile>({ primary_resource: { path: '/priv/app.locks/content/a.json' } });

    const result = await LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred-abc' });

    expect(mocks.proxyReadGuardedResource).toHaveBeenCalledWith('cred-abc', 'a.json');
    expect(result).toEqual({ post, attachments: [] });
  });

  it('proxy-reads each attachment with its content type from the lock file', async () => {
    const post = { content: 'body', kind: 'image', attachments: ['pubky://ownerb/priv/app.locks/content/img1'] };
    mocks.proxyReadGuardedResource
      .mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(post))) // primary
      .mockResolvedValueOnce(new Uint8Array([9, 9])); // attachment
    const lockFile = asOpaque<LockFile>({
      primary_resource: { path: '/priv/app.locks/content/p.json' },
      secondary_resources: { '/priv/app.locks/content/img1': { content_type: 'image/png', hash: 'h', size: 2 } },
    });

    const result = await LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred' });

    expect(mocks.proxyReadGuardedResource).toHaveBeenNthCalledWith(1, 'cred', 'p.json');
    expect(mocks.proxyReadGuardedResource).toHaveBeenNthCalledWith(2, 'cred', 'img1');
    expect(result?.attachments).toEqual([
      { id: 'img1', contentType: 'image/png', bytes: new Uint8Array([9, 9]), slot: 0 },
    ]);
  });

  it('keeps the slot of the attachments that survive a dropped one', async () => {
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    const post = {
      content: 'body',
      kind: 'long',
      attachments: [
        'pubky://ownerb/priv/app.locks/content/cover',
        'pubky://ownerb/priv/app.locks/content/missing',
        'pubky://ownerb/priv/app.locks/content/inline',
      ],
    };
    mocks.proxyReadGuardedResource
      .mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(post)))
      .mockResolvedValue(new Uint8Array([1]));
    const lockFile = asOpaque<LockFile>({
      primary_resource: { path: '/priv/app.locks/content/p.json' },
      secondary_resources: {
        '/priv/app.locks/content/cover': { content_type: 'image/png', hash: 'h', size: 1 },
        '/priv/app.locks/content/inline': { content_type: 'image/png', hash: 'h', size: 1 },
      },
    });

    const result = await LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred' });

    expect(result.attachments.map(({ id, slot }) => ({ id, slot }))).toEqual([
      { id: 'cover', slot: 0 },
      { id: 'inline', slot: 2 },
    ]);
    errorSpy.mockRestore();
  });

  it('reports and drops an attachment (no read) when the lock file has no descriptor for it', async () => {
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    const post = { content: 'body', kind: 'image', attachments: ['pubky://ownerb/priv/app.locks/content/missing'] };
    mocks.proxyReadGuardedResource.mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(post)));
    const lockFile = asOpaque<LockFile>({
      primary_resource: { path: '/priv/app.locks/content/p.json' },
      secondary_resources: {},
    });

    const result = await LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred' });

    expect(result?.attachments).toEqual([]);
    expect(mocks.proxyReadGuardedResource).toHaveBeenCalledTimes(1); // primary only, attachment dropped
    expect(errorSpy).toHaveBeenCalled(); // permanent data error reported to Sentry via the Err factory
    errorSpy.mockRestore();
  });

  it('rejects the whole fetch when an attachment proxy-read fails', async () => {
    const errorSpy = vi.spyOn(Logger, 'error').mockImplementation(() => {});
    const post = { content: 'body', kind: 'image', attachments: ['pubky://ownerb/priv/app.locks/content/img1'] };
    mocks.proxyReadGuardedResource
      .mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(post))) // primary
      .mockRejectedValueOnce(
        Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'proxy read failed', {
          service: ErrorService.Locks,
          operation: 'LocksService.proxyReadGuardedResource',
        }),
      );
    const lockFile = asOpaque<LockFile>({
      primary_resource: { path: '/priv/app.locks/content/p.json' },
      secondary_resources: { '/priv/app.locks/content/img1': { content_type: 'image/png', hash: 'h', size: 2 } },
    });

    // A partial resolve would get replicated and marked complete (`post.json`), freezing the missing
    // attachment out of the copy forever; the retry path only exists if this read failure surfaces.
    await expect(LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred' })).rejects.toThrow();
    // Successfully read bytes are discarded with the rejection — nothing lands on the reader HS.
    expect(mocks.putBlob).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('throws and does not read when the lock file has no readable primary resource', async () => {
    const lockFile = asOpaque<LockFile>({ primary_resource: undefined });

    await expect(LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred-abc' })).rejects.toThrow();
    expect(mocks.proxyReadGuardedResource).not.toHaveBeenCalled();
  });

  it('throws when the unlocked primary resource is not a parseable post', async () => {
    mocks.proxyReadGuardedResource.mockResolvedValue(new TextEncoder().encode('not a post'));
    const lockFile = asOpaque<LockFile>({ primary_resource: { path: '/priv/app.locks/content/a.json' } });

    // A silent null here would be indistinguishable from "no content" at the caller; must surface.
    await expect(LocksApplication.fetchUnlockedContent({ lockFile, credential: 'cred' })).rejects.toThrow();
  });
});

describe('LocksApplication.replicateUnlockedContent', () => {
  const READER = 'pubkyreader123';
  const LOCK_URL = 'pubky://pubkycreator123/pub/app.locks/LOCK1.json';
  const ANNOUNCEMENT_URI = 'pubky://pubkycreator123/pub/pubky.app/posts/POST1';
  const content: TUnlockedContent = {
    post: { content: 'secret body', kind: 'image', attachments: ['pubky://b/priv/app.locks/content/img1'] },
    attachments: [
      { id: 'img1', contentType: 'image/png', bytes: new Uint8Array([1]), slot: 0 },
      { id: 'img2', contentType: 'image/png', bytes: new Uint8Array([2]), slot: 1 },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.putBlob.mockResolvedValue(undefined);
  });

  it('uploads every attachment before post.json, so the marker only lands once they are stored', async () => {
    await LocksApplication.replicateUnlockedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      content,
      announcementUri: ANNOUNCEMENT_URI,
    });

    const urls = mocks.putBlob.mock.calls.map(([params]) => params.url);
    expect(urls).toEqual([
      `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img1`,
      `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img2`,
      `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/post.json`,
    ]);
    expect(mocks.cachePost).toHaveBeenCalledWith(
      expect.objectContaining({
        lockId: 'LOCK1',
        post: expect.any(Object),
        unlockedAt: expect.any(Number),
      }),
    );
  });

  it('keeps a completed replication successful when the local cache write fails', async () => {
    mocks.cachePost.mockRejectedValueOnce(new Error('cache unavailable'));

    await expect(
      LocksApplication.replicateUnlockedContent({
        lockUrl: LOCK_URL,
        readerPubky: READER,
        content,
        announcementUri: ANNOUNCEMENT_URI,
      }),
    ).resolves.toBeUndefined();
    expect(mocks.putBlob).toHaveBeenCalledTimes(3);
  });

  it('repoints attachments in post.json at the reader copy with inline content types', async () => {
    await LocksApplication.replicateUnlockedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      content,
      announcementUri: ANNOUNCEMENT_URI,
    });

    const postCall = mocks.putBlob.mock.calls.at(-1)?.[0];
    expect(JSON.parse(new TextDecoder().decode(postCall.blob))).toEqual({
      content: 'secret body',
      kind: 'image',
      attachments: [
        { url: `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img1`, content_type: 'image/png', slot: 0 },
        { url: `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img2`, content_type: 'image/png', slot: 1 },
      ],
      announcement: ANNOUNCEMENT_URI,
    });
  });

  it('throws without uploading when the lock URL carries no lock id', async () => {
    await expect(
      LocksApplication.replicateUnlockedContent({
        lockUrl: 'pubky://creator/pub/app.locks/',
        readerPubky: READER,
        content,
        announcementUri: ANNOUNCEMENT_URI,
      }),
    ).rejects.toThrow();
    expect(mocks.putBlob).not.toHaveBeenCalled();
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });
});

describe('LocksApplication.fetchReplicatedAttachments', () => {
  const post = (contentTypes: string[]) =>
    asOpaque<ReplicatedPost>({
      content: 'body',
      kind: 'image',
      attachments: contentTypes.map((content_type, index) => ({
        url: `pubky://reader/priv/app.pubky/v1/locks/unlocked/LOCK1/file${index}`,
        content_type,
      })),
    });

  beforeEach(() => vi.clearAllMocks());

  it('does not read from the homeserver when the cached post has no attachments', async () => {
    const result = await LocksApplication.fetchReplicatedAttachments({
      post: { content: 'body', kind: 'short', attachments: null },
    });

    expect(result).toEqual([]);
    expect(mocks.getBytes).not.toHaveBeenCalled();
  });

  it('drops an attachment the replica no longer has and keeps the rest renderable', async () => {
    mocks.getBytes
      .mockResolvedValueOnce(new Uint8Array([1]))
      .mockRejectedValueOnce(
        Err.client(ClientErrorCode.NOT_FOUND, 'gone', { service: ErrorService.Homeserver, operation: 'getBytes' }),
      )
      .mockResolvedValueOnce(new Uint8Array([3]));

    const result = await LocksApplication.fetchReplicatedAttachments({
      post: post(['image/png', 'image/png', 'image/png']),
    });

    expect(result.map((attachment) => attachment.id)).toEqual(['file0', 'file2']);
  });

  it('rejects on a transient failure, so an outage is not shown as missing media', async () => {
    mocks.getBytes.mockRejectedValueOnce(
      Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'homeserver down', {
        service: ErrorService.Homeserver,
        operation: 'getBytes',
      }),
    );

    await expect(LocksApplication.fetchReplicatedAttachments({ post: post(['image/png']) })).rejects.toThrow();
  });

  describe('preview', () => {
    const article = (body: string) => ({
      ...post(['image/png', 'image/png', 'image/png']),
      kind: 'long' as const,
      content: JSON.stringify({ title: 'Title', body }),
    });

    it('reads only the cover of an article', async () => {
      mocks.getBytes.mockResolvedValueOnce(new Uint8Array([1]));

      const result = await LocksApplication.fetchReplicatedAttachments({
        post: article('![a](attachment:1)\n\n![b](attachment:2)'),
        preview: true,
      });

      expect(mocks.getBytes).toHaveBeenCalledOnce();
      expect(mocks.getBytes).toHaveBeenCalledWith('pubky://reader/priv/app.pubky/v1/locks/unlocked/LOCK1/file0');
      expect(result.map((attachment) => attachment.slot)).toEqual([0]);
    });

    it('reads nothing when the body uses slot 0 inline, as the article then has no cover', async () => {
      const result = await LocksApplication.fetchReplicatedAttachments({
        post: article('![a](attachment:0)'),
        preview: true,
      });

      expect(result).toEqual([]);
      expect(mocks.getBytes).not.toHaveBeenCalled();
    });

    it('reads every attachment of a post that is not an article', async () => {
      mocks.getBytes.mockResolvedValue(new Uint8Array([1]));

      const result = await LocksApplication.fetchReplicatedAttachments({
        post: post(['image/png', 'image/png']),
        preview: true,
      });

      expect(result).toHaveLength(2);
    });
  });
});

describe('LocksApplication.fetchReplicatedContent', () => {
  const READER = 'pubkyreader123';
  const LOCK_URL = `pubky://${MOCK_LOCK_AUTHOR_PUBKY}/pub/app.locks/LOCK1.json`;
  const marker = (value: unknown, modifiedAt = 1) => ({
    bytes: new TextEncoder().encode(JSON.stringify(value)),
    modifiedAt,
  });

  beforeEach(() => vi.clearAllMocks());

  it('reads the replica without the creator lock file (access survives the creator going away)', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce(marker({ content: 'secret', kind: 'short', attachments: null }));

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result?.post.content).toBe('secret');
    expect(mocks.readContentLock).not.toHaveBeenCalled();
    expect(mocks.cacheGet).not.toHaveBeenCalled();
  });

  it('reads only the cover of an article for a preview', async () => {
    const file = (name: string) => `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/${name}`;
    mocks.getBytesIfExists.mockResolvedValueOnce(
      marker({
        content: JSON.stringify({ title: 'Title', body: '![b](attachment:1)' }),
        kind: 'long',
        attachments: [
          { url: file('cover'), content_type: 'image/png' },
          { url: file('body'), content_type: 'image/png' },
        ],
      }),
    );
    mocks.getBytes.mockResolvedValueOnce(new Uint8Array([1]));

    const result = await LocksApplication.fetchReplicatedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      preview: true,
    });

    expect(mocks.getBytes).toHaveBeenCalledOnce();
    expect(mocks.getBytes).toHaveBeenCalledWith(file('cover'));
    expect(result?.attachments.map((attachment) => attachment.slot)).toEqual([0]);
  });

  it('returns null (not unlocked) when the post.json marker is absent (404 → null, no error)', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce(null);

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result).toBeNull();
    expect(mocks.getBytesIfExists).toHaveBeenCalledWith(
      `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/post.json`,
    );
    // Not copied yet: a replica of a build before #3206 may exist only under the social root.
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledWith(`pubky://${READER}/priv/social/unlocked/LOCK1/post.json`);
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('reads a replica that exists only under the social root while the copy is not done', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce(null);
    mocks.socialGetBytesIfExists.mockResolvedValueOnce(
      marker({ content: 'old copy', kind: 'short', attachments: null }),
    );

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result?.post.content).toBe('old copy');
  });

  it('does not read the social root when the new root has the marker', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce(marker({ content: 'new copy', kind: 'short', attachments: null }));

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result?.post.content).toBe('new copy');
    expect(mocks.socialGetBytesIfExists).not.toHaveBeenCalled();
  });

  it('does not read the social root once the copy is done', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce(null);

    const result = await LocksApplication.fetchReplicatedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      socialFilesCopied: true,
    });

    expect(result).toBeNull();
    expect(mocks.socialGetBytesIfExists).not.toHaveBeenCalled();
  });

  it('loads the replicated post and its attachments from the reader priv (no lock file needed)', async () => {
    const attachmentUrl = `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img1`;
    mocks.getBytesIfExists.mockResolvedValueOnce(
      marker({ content: 'secret', kind: 'image', attachments: [{ url: attachmentUrl, content_type: 'image/png' }] }),
    );
    mocks.getBytes.mockResolvedValueOnce(new Uint8Array([7, 7]));

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result?.post).toEqual({ content: 'secret', kind: 'image', attachments: [attachmentUrl] });
    // A marker from before slots were recorded: the position in the list is the slot.
    expect(result?.attachments).toEqual([
      { id: 'img1', contentType: 'image/png', bytes: new Uint8Array([7, 7]), slot: 0 },
    ]);
    expect(mocks.getBytes).toHaveBeenCalledWith(attachmentUrl);
    expect(mocks.cachePost).toHaveBeenCalledWith(expect.objectContaining({ lockId: 'LOCK1', unlockedAt: 1 }));
  });

  it('reads each attachment back at the slot the marker recorded for it', async () => {
    const url = (id: string) => `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/${id}`;
    mocks.getBytesIfExists.mockResolvedValueOnce(
      marker({
        content: 'secret',
        kind: 'long',
        attachments: [
          { url: url('cover'), content_type: 'image/png', slot: 0 },
          { url: url('inline'), content_type: 'image/png', slot: 2 },
        ],
      }),
    );
    mocks.getBytes.mockResolvedValue(new Uint8Array([7]));

    const result = await LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER });

    expect(result?.attachments.map(({ id, slot }) => ({ id, slot }))).toEqual([
      { id: 'cover', slot: 0 },
      { id: 'inline', slot: 2 },
    ]);
  });

  it('throws when the marker exists but is not a parseable post (data corruption, not "not unlocked")', async () => {
    mocks.getBytesIfExists.mockResolvedValueOnce({ bytes: new TextEncoder().encode('not json'), modifiedAt: 1 });

    await expect(LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER })).rejects.toThrow();
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('leaves the cache unchanged when a replicated attachment read fails', async () => {
    const attachmentUrl = `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/img1`;
    mocks.getBytesIfExists.mockResolvedValueOnce(
      marker({ content: 'secret', kind: 'image', attachments: [{ url: attachmentUrl, content_type: 'image/png' }] }),
    );
    mocks.getBytes.mockRejectedValueOnce(new Error('offline'));

    await expect(LocksApplication.fetchReplicatedContent({ lockUrl: LOCK_URL, readerPubky: READER })).rejects.toThrow();
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });
});

describe('LocksApplication.fetchUnlockedList', () => {
  const READER = 'pubkyreader123';
  const markerUrl = (lockId: string) => `pubky://${READER}/priv/app.pubky/v1/locks/unlocked/${lockId}/post.json`;
  const socialMarkerUrl = (lockId: string) => `pubky://${READER}/priv/social/unlocked/${lockId}/post.json`;
  const marker = (content: string, modifiedAt: number | null, announcement?: string) => ({
    bytes: new TextEncoder().encode(JSON.stringify({ content, kind: 'short', attachments: null, announcement })),
    modifiedAt,
  });

  beforeEach(() => vi.clearAllMocks());

  it('drops only the corrupt marker and returns the healthy items newest first', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('LOCK1'), markerUrl('LOCK2'), markerUrl('LOCK3')]);
    mocks.getBytesIfExists
      .mockResolvedValueOnce(marker('a', 1))
      .mockResolvedValueOnce({ bytes: new TextEncoder().encode('not json'), modifiedAt: 2 }) // LOCK2 corrupt
      .mockResolvedValueOnce(marker('c', 3)); // LOCK3

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => item.lockId)).toEqual(['LOCK3', 'LOCK1']);
  });

  it('sorts by the homeserver write time', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('OLD'), markerUrl('NEW')]);
    mocks.getBytesIfExists.mockResolvedValueOnce(marker('old', 100)).mockResolvedValueOnce(marker('new', 900));

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => [item.lockId, item.unlockedAt])).toEqual([
      ['NEW', 900],
      ['OLD', 100],
    ]);
    expect(mocks.cachePost).toHaveBeenCalledTimes(2);
    expect(mocks.cachePost).toHaveBeenCalledWith(expect.objectContaining({ lockId: 'OLD', unlockedAt: 100 }));
  });

  it('returns the homeserver list when the local cache write fails', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('LOCK1')]);
    mocks.getBytesIfExists.mockResolvedValueOnce(marker('content', 5));
    mocks.cachePost.mockRejectedValueOnce(new Error('IndexedDB unavailable'));

    await expect(LocksApplication.fetchUnlockedList({ readerPubky: READER })).resolves.toMatchObject([
      { lockId: 'LOCK1', unlockedAt: 5 },
    ]);
  });

  it('exposes the announcement post as a composite id', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('LOCK1')]);
    mocks.getBytesIfExists.mockResolvedValueOnce(marker('a', 1, 'pubky://author1/pub/pubky.app/posts/POST1'));

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result[0].announcementPostId).toBe('author1:POST1');
  });

  it('lists a marker with no announcement, or an unparseable one, without a post id', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('OLD'), markerUrl('BROKEN')]);
    mocks.getBytesIfExists.mockResolvedValueOnce(marker('a', 2)).mockResolvedValueOnce(marker('b', 1, 'not a uri'));

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => item.announcementPostId)).toEqual([undefined, undefined]);
  });

  it('sorts a marker with no Last-Modified header oldest instead of dropping it', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('NOHEADER'), markerUrl('DATED')]);
    mocks.getBytesIfExists.mockResolvedValueOnce(marker('a', null)).mockResolvedValueOnce(marker('b', 5));

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => item.lockId)).toEqual(['DATED', 'NOHEADER']);
  });

  it('adds the replicas only the social root has until the copy is done, the new root winning', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('BOTH'), markerUrl('NEW')]);
    mocks.socialListAll.mockResolvedValueOnce([socialMarkerUrl('BOTH'), socialMarkerUrl('OLD')]);
    mocks.getBytesIfExists.mockImplementation(async (url: string) =>
      url === markerUrl('BOTH') ? marker('both, new copy', 3) : marker('new', 2),
    );
    mocks.socialGetBytesIfExists.mockResolvedValue(marker('old', 1));

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => [item.lockId, item.post.content])).toEqual([
      ['BOTH', 'both, new copy'],
      ['NEW', 'new'],
      ['OLD', 'old'],
    ]);
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledOnce();
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledWith(socialMarkerUrl('OLD'));
  });

  it('sorts a copied marker by the unlock time it carries, not its write time', async () => {
    mocks.listAll.mockResolvedValueOnce([markerUrl('COPIED'), markerUrl('FRESH')]);
    mocks.getBytesIfExists.mockImplementation(async (url: string) =>
      url === markerUrl('COPIED')
        ? {
            bytes: new TextEncoder().encode(JSON.stringify({ content: 'c', kind: 'short', unlocked_at: 100 })),
            modifiedAt: 9000,
          }
        : marker('f', 500),
    );

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER });

    expect(result.map((item) => [item.lockId, item.unlockedAt])).toEqual([
      ['FRESH', 500],
      ['COPIED', 100],
    ]);
  });

  it('lists only the new root once the copy is done', async () => {
    mocks.listAll.mockResolvedValueOnce([]);

    await expect(LocksApplication.fetchUnlockedList({ readerPubky: READER, socialFilesCopied: true })).resolves.toEqual(
      [],
    );
    expect(mocks.socialListAll).not.toHaveBeenCalled();
  });
});

describe('LocksApplication.copySocialReaderFiles', () => {
  const BUNDLE_A = 'A'.repeat(26);
  const BUNDLE_B = 'B'.repeat(26);
  const NEW = '/priv/app.pubky/v1/locks/';
  const SOCIAL = '/priv/social/';
  const bytes = (value: unknown, modifiedAt: number | null = 1) => ({
    bytes: new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)),
    modifiedAt,
  });
  const reader = 'copy-reader';
  const url = (root: string, tail: string) => `pubky://${reader}${root}${tail}`;
  const written = () => mocks.putBlob.mock.calls.map(([params]) => params.url);
  /** What each social root lists; the new roots list `newRoots`. */
  const roots = (
    social: { unlocked?: string[]; purchases?: string[] },
    newRoots: { unlocked?: string[]; purchases?: string[] } = {},
  ) => {
    const pick =
      (lists: typeof social) =>
      async ({ baseDirectory }: { baseDirectory: string }) =>
        (baseDirectory.endsWith('/purchases/') ? lists.purchases : lists.unlocked) ?? [];
    mocks.socialListAll.mockImplementation(pick(social));
    mocks.listAll.mockImplementation(pick(newRoots));
  };
  const writtenJson = (target: string) =>
    JSON.parse(new TextDecoder().decode(mocks.putBlob.mock.calls.find(([params]) => params.url === target)?.[0].blob));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAll.mockResolvedValue([]);
    mocks.getBytesIfExists.mockResolvedValue(null);
    mocks.putBlob.mockResolvedValue(undefined);
  });

  it('copies each missing purchase file, the legacy one in the per-bundle layout', async () => {
    roots(
      {
        purchases: [
          url(SOCIAL, `purchases/LOCK1/${BUNDLE_A}.json`),
          url(SOCIAL, `purchases/LOCK2/${BUNDLE_A}.json`),
          url(SOCIAL, 'purchases/LOCK3.json'),
        ],
      },
      { purchases: [url(NEW, `purchases/LOCK2/${BUNDLE_A}.json`)] },
    );
    mocks.socialGetBytesIfExists.mockResolvedValue(bytes({ bundle_id: BUNDLE_B }));

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(written()).toEqual([
      url(NEW, `purchases/LOCK1/${BUNDLE_A}.json`),
      url(NEW, `purchases/LOCK3/${BUNDLE_B}.json`),
    ]);
    expect(writtenJson(url(NEW, `purchases/LOCK3/${BUNDLE_B}.json`))).toEqual({ bundle_id: BUNDLE_B });
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledWith(url(SOCIAL, 'purchases/LOCK3.json'));
  });

  it.each([
    ['a legacy file it cannot read', 'purchases/LOCK1.json', bytes('garbage')],
    ['a legacy id that is not a bundle id', 'purchases/LOCK1.json', bytes({ bundle_id: 'saved-1' })],
    ['a name in neither layout', 'purchases/LOCK1/extra.json', null],
  ])('leaves %s where it is, for the payment read that keeps reading the social root', async (_label, tail, legacy) => {
    roots({ purchases: [url(SOCIAL, tail)] });
    mocks.socialGetBytesIfExists.mockResolvedValue(legacy);

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(mocks.putBlob).not.toHaveBeenCalled();
  });

  it('copies a replica: attachments first, then the marker pointing at them with the original unlock time', async () => {
    roots({ unlocked: [url(SOCIAL, 'unlocked/LOCK1/img1'), url(SOCIAL, 'unlocked/LOCK1/post.json')] });
    const image = new Uint8Array([1, 2, 3]);
    mocks.socialGetBytesIfExists.mockImplementation(async (target: string) =>
      target.endsWith('post.json')
        ? bytes(
            {
              content: 'secret',
              kind: 'image',
              attachments: [{ url: url(SOCIAL, 'unlocked/LOCK1/img1'), content_type: 'image/png', slot: 0 }],
              announcement: 'pubky://author/pub/social/v1/posts/P1',
            },
            1700,
          )
        : { bytes: image, modifiedAt: 1 },
    );

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/img1'), url(NEW, 'unlocked/LOCK1/post.json')]);
    expect(mocks.putBlob.mock.calls[0][0].blob).toEqual(image);
    expect(writtenJson(url(NEW, 'unlocked/LOCK1/post.json'))).toEqual({
      content: 'secret',
      kind: 'image',
      attachments: [{ url: url(NEW, 'unlocked/LOCK1/img1'), content_type: 'image/png', slot: 0 }],
      announcement: 'pubky://author/pub/social/v1/posts/P1',
      unlocked_at: 1700,
    });
    // The cached row pointed at the social copies, which #3207 deletes.
    expect(mocks.cachePost).toHaveBeenCalledExactlyOnceWith({
      lockId: 'LOCK1',
      post: writtenJson(url(NEW, 'unlocked/LOCK1/post.json')),
      unlockedAt: 1700,
    });
  });

  const oneReplica = (modifiedAt: number | null) => {
    roots({ unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] });
    mocks.socialGetBytesIfExists.mockResolvedValue(
      bytes({ content: 'old', kind: 'short', attachments: null }, modifiedAt),
    );
  };

  it('copies a marker with no write time as the oldest, as the source sorted', async () => {
    oneReplica(null);

    await LocksApplication.copySocialReaderFiles({ readerPubky: reader });

    expect(writtenJson(url(NEW, 'unlocked/LOCK1/post.json')).unlocked_at).toBe(0);
  });

  it('writes nothing once the account it started for is gone, and reports it not done', async () => {
    oneReplica(1700);

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => false })).resolves.toBe(
      false,
    );

    expect(mocks.putBlob).not.toHaveBeenCalled();
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('stops between files when the account changes midway, without the cache row, and reports it not done', async () => {
    roots({ unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json'), url(SOCIAL, 'unlocked/LOCK2/post.json')] });
    mocks.socialGetBytesIfExists.mockResolvedValue(bytes({ content: 'old', kind: 'short', attachments: null }));
    let checks = 0;
    // Current for the first replica's loop and marker checks only.
    const isCurrent = () => (checks += 1) <= 2;

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent })).resolves.toBe(false);

    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('copies again a replica the new root holds only part of, after a run that stopped midway', async () => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/img1'), url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/img1')] },
    );
    mocks.socialGetBytesIfExists.mockImplementation(async (target: string) =>
      target.endsWith('post.json')
        ? bytes({
            content: 'secret',
            kind: 'image',
            attachments: [{ url: url(SOCIAL, 'unlocked/LOCK1/img1'), content_type: 'image/png' }],
          })
        : { bytes: new Uint8Array([1]), modifiedAt: 1 },
    );

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    // The attachment the stopped run already copied is neither read nor written again.
    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
    expect(mocks.socialGetBytesIfExists).not.toHaveBeenCalledWith(url(SOCIAL, 'unlocked/LOCK1/img1'));
    expect(writtenJson(url(NEW, 'unlocked/LOCK1/post.json')).attachments).toEqual([
      { url: url(NEW, 'unlocked/LOCK1/img1'), content_type: 'image/png' },
    ]);
  });

  it('skips a replica the new root already has, a corrupt one, and a partial one', async () => {
    roots(
      {
        unlocked: [
          url(SOCIAL, 'unlocked/DONE/post.json'),
          url(SOCIAL, 'unlocked/CORRUPT/post.json'),
          url(SOCIAL, 'unlocked/PARTIAL/img1'),
        ],
      },
      { unlocked: [url(NEW, 'unlocked/DONE/post.json')] },
    );
    mocks.socialGetBytesIfExists.mockResolvedValue(bytes('not json'));

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(mocks.putBlob).not.toHaveBeenCalled();
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledOnce();
    expect(mocks.socialGetBytesIfExists).toHaveBeenCalledWith(url(SOCIAL, 'unlocked/CORRUPT/post.json'));
  });

  it('replaces a cached row still on the social copies when another browser copied the replica', async () => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/post.json')] },
    );
    const attachment = (root: string) => [{ url: url(root, 'unlocked/LOCK1/img1'), content_type: 'image/png' }];
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: { content: 'secret', kind: 'image', attachments: attachment(SOCIAL) },
      unlockedAt: 1700,
    });
    mocks.getBytesIfExists.mockResolvedValue(
      bytes({ content: 'secret', kind: 'image', attachments: attachment(NEW), unlocked_at: 1700 }),
    );

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(mocks.putBlob).not.toHaveBeenCalled();
    expect(mocks.cachePost).toHaveBeenCalledExactlyOnceWith({
      lockId: 'LOCK1',
      post: expect.objectContaining({ attachments: attachment(NEW) }),
      unlockedAt: 1700,
    });
  });

  it('does not replace the cached row once the account it started for is gone', async () => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/post.json')] },
    );
    const attachment = (root: string) => [{ url: url(root, 'unlocked/LOCK1/img1'), content_type: 'image/png' }];
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: { content: 'x', kind: 'image', attachments: attachment(SOCIAL) },
    });
    mocks.getBytesIfExists.mockResolvedValue(bytes({ content: 'x', kind: 'image', attachments: attachment(NEW) }));
    // Current for the replica loop only: the account is gone by the time the row would be written.
    let checks = 0;
    const isCurrent = () => (checks += 1) === 1;

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent })).resolves.toBe(false);

    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('reports the run not done when the new marker of a cached row cannot be read', async () => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/post.json')] },
    );
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: {
        content: 'x',
        kind: 'image',
        attachments: [{ url: url(SOCIAL, 'unlocked/LOCK1/img1'), content_type: 'image/png' }],
      },
    });
    mocks.getBytesIfExists.mockRejectedValue(new Error('offline'));

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(false);

    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('stops between the attachments of one replica, before the marker', async () => {
    roots({
      unlocked: [
        url(SOCIAL, 'unlocked/LOCK1/img1'),
        url(SOCIAL, 'unlocked/LOCK1/img2'),
        url(SOCIAL, 'unlocked/LOCK1/post.json'),
      ],
    });
    mocks.socialGetBytesIfExists.mockImplementation(async (target: string) =>
      target.endsWith('post.json')
        ? bytes({
            content: 'secret',
            kind: 'image',
            attachments: [
              { url: url(SOCIAL, 'unlocked/LOCK1/img1'), content_type: 'image/png' },
              { url: url(SOCIAL, 'unlocked/LOCK1/img2'), content_type: 'image/png' },
            ],
          })
        : { bytes: new Uint8Array([1]), modifiedAt: 1 },
    );
    // Current for the replica loop and the first attachment only.
    let checks = 0;
    const isCurrent = () => (checks += 1) <= 2;

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent })).resolves.toBe(false);

    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/img1')]);
  });

  it.each([
    ['read', () => mocks.cacheGet.mockRejectedValue(new Error('IndexedDB unavailable'))],
    ['write', () => mocks.cachePost.mockRejectedValue(new Error('aborted'))],
  ])('reports the run not done when the cache %s fails while replacing a row', async (_label, fail) => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/post.json')] },
    );
    const attachment = (root: string) => [{ url: url(root, 'unlocked/LOCK1/img1'), content_type: 'image/png' }];
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: { content: 'x', kind: 'image', attachments: attachment(SOCIAL) },
    });
    mocks.getBytesIfExists.mockResolvedValue(bytes({ content: 'x', kind: 'image', attachments: attachment(NEW) }));
    fail();

    // Not recorded, so the next page load replaces the row: a recorded run would never look at it again.
    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(false);
  });

  it('replaces a cached row on the social copies when another browser writes the marker during the copy', async () => {
    roots({ unlocked: [url(SOCIAL, 'unlocked/LOCK1/img1'), url(SOCIAL, 'unlocked/LOCK1/post.json')] });
    const attachment = (root: string) => [{ url: url(root, 'unlocked/LOCK1/img1'), content_type: 'image/png' }];
    mocks.socialGetBytesIfExists.mockImplementation(async (target: string) =>
      target.endsWith('post.json')
        ? bytes({ content: 'secret', kind: 'image', attachments: attachment(SOCIAL) })
        : { bytes: new Uint8Array([1]), modifiedAt: 1 },
    );
    // The listing saw no marker at the new root; the other browser's marker is there by the time this run checks.
    const winner = { content: 'secret', kind: 'image', attachments: attachment(NEW), unlocked_at: 1700 };
    mocks.getBytesIfExists.mockResolvedValue(bytes(winner));
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: { content: 'secret', kind: 'image', attachments: attachment(SOCIAL) },
      unlockedAt: 1700,
    });

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/img1')]);
    expect(mocks.cachePost).toHaveBeenCalledExactlyOnceWith({
      lockId: 'LOCK1',
      post: expect.objectContaining({ attachments: attachment(NEW) }),
      unlockedAt: 1700,
    });
  });

  it('reports the run not done when the cache write fails after a replica is copied', async () => {
    oneReplica(1700);
    mocks.cachePost.mockRejectedValue(new Error('aborted'));

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(false);

    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
  });

  it('reads nothing more for a cached row already on the new copies', async () => {
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] },
      { unlocked: [url(NEW, 'unlocked/LOCK1/post.json')] },
    );
    mocks.cacheGet.mockResolvedValue({
      id: 'LOCK1',
      post: {
        content: 'secret',
        kind: 'image',
        attachments: [{ url: url(NEW, 'unlocked/LOCK1/img1'), content_type: 'image/png' }],
      },
    });

    await LocksApplication.copySocialReaderFiles({ readerPubky: reader });

    expect(mocks.getBytesIfExists).not.toHaveBeenCalled();
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('settles once every copy run of the page has ended', async () => {
    let release = () => {};
    mocks.socialListAll.mockReturnValueOnce(new Promise((resolve) => (release = () => resolve([]))));
    const run = LocksApplication.copySocialReaderFiles({ readerPubky: reader });
    let settled = false;
    const settle = LocksApplication.settleSocialCopyRuns().then(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);
    release();
    await settle;
    await expect(run).resolves.toBe(true);
  });

  it('does not write the marker over one a fresh unlock wrote during the copy', async () => {
    roots({ unlocked: [url(SOCIAL, 'unlocked/LOCK1/post.json')] });
    mocks.socialGetBytesIfExists.mockResolvedValue(bytes({ content: 'old', kind: 'short', attachments: null }));
    mocks.getBytesIfExists.mockResolvedValue(bytes({ content: 'fresh', kind: 'short', attachments: null }));

    await LocksApplication.copySocialReaderFiles({ readerPubky: reader });

    expect(mocks.putBlob).not.toHaveBeenCalled();
  });

  it('copies the rest when one file fails, reports it not done, and the next page load copies that one', async () => {
    const replica = (lockId: string) => ({
      content: lockId,
      kind: 'image',
      attachments: [{ url: url(SOCIAL, `unlocked/${lockId}/img1`), content_type: 'image/png' }],
    });
    roots({ unlocked: [url(SOCIAL, 'unlocked/FULL/post.json'), url(SOCIAL, 'unlocked/OK/post.json')] });
    mocks.socialGetBytesIfExists.mockImplementation(async (target: string) =>
      target.endsWith('post.json') ? bytes(replica(target.includes('/FULL/') ? 'FULL' : 'OK')) : bytes('image'),
    );
    // A full quota (507) is not retried: the first attachment fails for good on this run.
    mocks.putBlob.mockRejectedValueOnce(new Error('507 Insufficient Storage'));

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(false);

    expect(written()).toEqual([
      url(NEW, 'unlocked/FULL/img1'),
      url(NEW, 'unlocked/OK/img1'),
      url(NEW, 'unlocked/OK/post.json'),
    ]);

    // The next page load finds OK complete at the new root and FULL still to do.
    LocksApplication.resetSocialCopyStateForTests();
    mocks.putBlob.mockClear();
    roots(
      { unlocked: [url(SOCIAL, 'unlocked/FULL/post.json'), url(SOCIAL, 'unlocked/OK/post.json')] },
      { unlocked: [url(NEW, 'unlocked/OK/img1'), url(NEW, 'unlocked/OK/post.json')] },
    );
    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(written()).toEqual([url(NEW, 'unlocked/FULL/img1'), url(NEW, 'unlocked/FULL/post.json')]);
  });

  it('reports it done for an account whose social roots are empty, without listing the new roots', async () => {
    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(true);

    expect(mocks.socialListAll).toHaveBeenCalledTimes(2);
    expect(mocks.listAll).not.toHaveBeenCalled();
    expect(mocks.putBlob).not.toHaveBeenCalled();
  });

  it('reports it not done for an empty account once the account it started for is gone', async () => {
    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => false })).resolves.toBe(
      false,
    );
  });

  it('joins a run still going instead of copying the same files again', async () => {
    oneReplica(1700);

    const first = LocksApplication.copySocialReaderFiles({ readerPubky: reader });
    const second = LocksApplication.copySocialReaderFiles({ readerPubky: reader });
    await Promise.all([first, second]);

    expect(second).toBe(first);
    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
  });

  it('runs once per page load: a later call after a failed run lists nothing again', async () => {
    mocks.socialListAll.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(Logger, 'warn').mockImplementation(() => {});

    const first = LocksApplication.copySocialReaderFiles({ readerPubky: reader });
    await first;
    const second = LocksApplication.copySocialReaderFiles({ readerPubky: reader });
    await second;

    expect(second).toBe(first);
    expect(mocks.socialListAll).toHaveBeenCalledTimes(2);
    expect(mocks.putBlob).not.toHaveBeenCalled();
  });

  it.each([
    ['a raw failure', () => new Error('bug'), 1],
    [
      'not one already reported',
      () =>
        Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'down', {
          service: ErrorService.Homeserver,
          operation: 'test',
        }),
      0,
    ],
  ])('never rejects, reports it not done, and logs %s', async (_label, failure, warnings) => {
    mocks.socialListAll.mockRejectedValueOnce(failure());
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => {});

    await expect(LocksApplication.copySocialReaderFiles({ readerPubky: reader })).resolves.toBe(false);

    expect(warn).toHaveBeenCalledTimes(warnings);
  });

  it('starts a new run after a finished one once the session of that run has ended', async () => {
    mocks.socialListAll.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(Logger, 'warn').mockImplementation(() => {});
    let current = true;
    const first = LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => current });
    await first;
    current = false;
    oneReplica(1700);

    const second = LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => true });

    expect(second).not.toBe(first);
    await expect(second).resolves.toBe(true);
    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
  });

  it('starts a new run when the session of the run still going has ended', async () => {
    oneReplica(1700);
    let current = true;

    const first = LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => current });
    current = false;
    const second = LocksApplication.copySocialReaderFiles({ readerPubky: reader, isCurrent: () => true });

    expect(second).not.toBe(first);
    await expect(Promise.all([first, second])).resolves.toEqual([false, true]);
    expect(written()).toEqual([url(NEW, 'unlocked/LOCK1/post.json')]);
  });
});

describe('LocksApplication cache writes after logout (#2797)', () => {
  const READER = 'pubkyreader123';
  const LOCK_URL = `pubky://${MOCK_LOCK_AUTHOR_PUBKY}/pub/app.locks/LOCK1.json`;
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  const markerOf = (content: string, modifiedAt = 1) => ({
    bytes: encode({ content, kind: 'short', attachments: null }),
    modifiedAt,
  });

  /** A viewer scope that logs out while the network read is in flight. */
  const logoutDuring = () => {
    let current = true;
    return { isCurrent: () => current, logout: () => (current = false) };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.putBlob.mockResolvedValue(undefined);
  });

  it('replicateUnlockedContent still finishes the replica but skips the cache write', async () => {
    const scope = logoutDuring();
    mocks.putBlob.mockImplementation(async () => scope.logout());

    await LocksApplication.replicateUnlockedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      content: { post: { content: 'secret', kind: 'short', attachments: null }, attachments: [] },
      announcementUri: 'pubky://author/pub/pubky.app/posts/POST1',
      isCurrent: scope.isCurrent,
    });

    expect(mocks.putBlob).toHaveBeenCalledTimes(1);
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('fetchUnlockedList returns the list but does not cache it', async () => {
    const scope = logoutDuring();
    mocks.listAll.mockResolvedValueOnce([`pubky://${READER}/priv/app.pubky/v1/locks/unlocked/LOCK1/post.json`]);
    mocks.getBytesIfExists.mockImplementationOnce(async () => {
      scope.logout();
      return markerOf('secret');
    });

    const result = await LocksApplication.fetchUnlockedList({ readerPubky: READER, isCurrent: scope.isCurrent });

    expect(result.map((item) => item.lockId)).toEqual(['LOCK1']);
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('fetchReplicatedContent returns the content but does not cache it', async () => {
    const scope = logoutDuring();
    mocks.getBytesIfExists.mockImplementationOnce(async () => {
      scope.logout();
      return markerOf('secret');
    });

    const result = await LocksApplication.fetchReplicatedContent({
      lockUrl: LOCK_URL,
      readerPubky: READER,
      isCurrent: scope.isCurrent,
    });

    expect(result?.post.content).toBe('secret');
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it("fetchOwnContent returns the creator's original but does not cache it", async () => {
    const scope = logoutDuring();
    mocks.getBytes.mockImplementationOnce(async () => {
      scope.logout();
      return encode({ content: 'mine', kind: 'short', attachments: null });
    });

    const result = await LocksApplication.fetchOwnContent({
      lockUrl: VALID_LOCK_URL,
      lockFile: asOpaque<LockFile>({
        creator: 'pubkyowner',
        primary_resource: { path: '/priv/app.locks/content/post', hash: 'h', content_type: 'x', size: 1 },
      }),
      isCurrent: scope.isCurrent,
    });

    expect(result.post.content).toBe('mine');
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('fetchLockFile returns the descriptor but does not cache it', async () => {
    const scope = logoutDuring();
    mocks.readContentLock.mockImplementationOnce(async () => {
      scope.logout();
      return lockFile;
    });

    await expect(
      LocksApplication.fetchLockFile({ lockUrl: VALID_LOCK_URL, isCurrent: scope.isCurrent }),
    ).resolves.toEqual(lockFile);
    expect(mocks.cacheDescriptor).not.toHaveBeenCalled();
  });

  it('still caches when the viewer is unchanged', async () => {
    mocks.readContentLock.mockResolvedValueOnce(lockFile);
    await LocksApplication.fetchLockFile({ lockUrl: VALID_LOCK_URL, isCurrent: () => true });
    expect(mocks.cacheDescriptor).toHaveBeenCalledWith({ lockId: 'lock1', descriptor: lockFile });
  });
});

describe('LocksApplication.getUnlockedList', () => {
  it("exposes a cached marker's announcement post as a composite id", async () => {
    mocks.cacheUnlockedList.mockResolvedValueOnce([
      {
        lockId: 'LOCK1',
        unlockedAt: 1,
        post: {
          content: 'a',
          kind: 'short',
          attachments: null,
          announcement: 'pubky://author1/pub/pubky.app/posts/POST1',
        },
      },
    ]);

    const result = await LocksApplication.getUnlockedList();

    expect(result[0].announcementPostId).toBe('author1:POST1');
  });
});

describe('LocksApplication.fetchOwnContent', () => {
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  const ownLockFile = asOpaque<LockFile>({
    creator: 'pubkyowner', // stripPubkyPrefix → 'owner' is the read host (see the test below)
    primary_resource: {
      path: '/priv/app.locks/content/post',
      hash: 'h',
      content_type: 'application/octet-stream',
      size: 1,
    },
    secondary_resources: { '/priv/app.locks/content/img1': { content_type: 'image/png', hash: 'h', size: 2 } },
  });

  beforeEach(() => vi.clearAllMocks());

  it('reads the guarded original directly from the owner homeserver (no credential/proxy)', async () => {
    // `stripPubkyPrefix('pubkyowner')` → 'owner', the host for the primary read.
    const attachmentUri = 'pubky://owner/priv/app.locks/content/img1';
    mocks.getBytes
      .mockResolvedValueOnce(encode({ content: 'my secret', kind: 'image', attachments: [attachmentUri] }))
      .mockResolvedValueOnce(new Uint8Array([5, 5]));

    const result = await LocksApplication.fetchOwnContent({ lockUrl: VALID_LOCK_URL, lockFile: ownLockFile });

    expect(mocks.getBytes).toHaveBeenNthCalledWith(1, 'pubky://owner/priv/app.locks/content/post');
    expect(mocks.getBytes).toHaveBeenNthCalledWith(2, attachmentUri);
    expect(result?.post).toEqual({ content: 'my secret', kind: 'image', attachments: [attachmentUri] });
    expect(result?.attachments).toEqual([
      { id: 'img1', contentType: 'image/png', bytes: new Uint8Array([5, 5]), slot: 0 },
    ]);
    expect(mocks.proxyReadGuardedResource).not.toHaveBeenCalled();
    expect(mocks.cachePost).toHaveBeenCalledWith(
      expect.objectContaining({ lockId: 'lock1', post: expect.any(Object) }),
    );
    expect(mocks.cachePost.mock.calls[0]?.[0]).not.toHaveProperty('unlockedAt');
  });

  it('reads only the cover of an article for a preview', async () => {
    const cover = 'pubky://owner/priv/app.locks/content/img1';
    const lockFile = asOpaque<LockFile>({
      ...ownLockFile,
      secondary_resources: {
        '/priv/app.locks/content/img1': { content_type: 'image/png', hash: 'h', size: 2 },
        '/priv/app.locks/content/img2': { content_type: 'image/png', hash: 'h', size: 2 },
      },
    });
    mocks.getBytes
      .mockResolvedValueOnce(
        encode({
          content: JSON.stringify({ title: 'Title', body: '![a](attachment:1)' }),
          kind: 'long',
          attachments: [cover, 'pubky://owner/priv/app.locks/content/img2'],
        }),
      )
      .mockResolvedValueOnce(new Uint8Array([5]));

    const result = await LocksApplication.fetchOwnContent({ lockUrl: VALID_LOCK_URL, lockFile, preview: true });

    expect(mocks.getBytes).toHaveBeenCalledTimes(2);
    expect(mocks.getBytes).toHaveBeenLastCalledWith(cover);
    expect(result.attachments.map((attachment) => attachment.slot)).toEqual([0]);
  });

  it('reads no attachment for a preview of an article whose slot 0 is inline', async () => {
    mocks.getBytes.mockResolvedValueOnce(
      encode({
        content: JSON.stringify({ title: 'Title', body: '![a](attachment:0)' }),
        kind: 'long',
        attachments: ['pubky://owner/priv/app.locks/content/img1'],
      }),
    );

    const result = await LocksApplication.fetchOwnContent({
      lockUrl: VALID_LOCK_URL,
      lockFile: ownLockFile,
      preview: true,
    });

    expect(mocks.getBytes).toHaveBeenCalledOnce();
    expect(result.attachments).toEqual([]);
  });

  it('returns a mismatched original without caching it when secondary resources are absent', async () => {
    const attachmentUri = 'pubky://owner/priv/locks.app/content/img1';
    mocks.getBytes.mockResolvedValueOnce(encode({ content: 'my secret', kind: 'image', attachments: [attachmentUri] }));

    const result = await LocksApplication.fetchOwnContent({
      lockUrl: VALID_LOCK_URL,
      lockFile: { ...ownLockFile, secondary_resources: undefined },
    });

    expect(result.post.attachments).toEqual([attachmentUri]);
    expect(result.attachments).toEqual([]);
    expect(mocks.cachePost).not.toHaveBeenCalled();
  });

  it('throws (data error, reported) when the lock file has no primary resource', async () => {
    await expect(
      LocksApplication.fetchOwnContent({
        lockUrl: VALID_LOCK_URL,
        lockFile: asOpaque<LockFile>({ creator: 'pubkyowner', primary_resource: undefined, secondary_resources: {} }),
      }),
    ).rejects.toThrow();
    expect(mocks.getBytes).not.toHaveBeenCalled();
  });

  it('throws (data error) when the guarded original is not a parseable post', async () => {
    mocks.getBytes.mockResolvedValueOnce(new TextEncoder().encode('not json'));

    await expect(
      LocksApplication.fetchOwnContent({ lockUrl: VALID_LOCK_URL, lockFile: ownLockFile }),
    ).rejects.toThrow();
  });

  it('rejects the whole fetch when an attachment direct read fails', async () => {
    const attachmentUri = 'pubky://owner/priv/app.locks/content/img1';
    mocks.getBytes
      .mockResolvedValueOnce(encode({ content: 'my secret', kind: 'image', attachments: [attachmentUri] }))
      .mockRejectedValueOnce(new Error('network down'));

    await expect(
      LocksApplication.fetchOwnContent({ lockUrl: VALID_LOCK_URL, lockFile: ownLockFile }),
    ).rejects.toThrow();
  });
});
