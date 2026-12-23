import { act, renderHook, waitFor } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import { AuthController } from '@/controllers/auth/auth';
import { PostController } from '@/controllers/post/post';
import * as pubchiDatabase from '@/database/pubchi/pubchi';
import { useDraftPostApplication } from '@/hooks/useDraftPostApplication/useDraftPostApplication';
import { ClientErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import * as flags from '@/libs/pubchi/flags';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiController } from './pubchi';

const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const postId = '0032W6CBGDBP0';
const prepared = {
  applicationId: 'a'.repeat(64),
  draft: {
    content: 'Pubky keeps public social state on your homeserver.',
    kind: 'short' as const,
    tags: ['pubky-app'],
    rationale: 'Matches the public profile evidence.',
    evidence: [buildUri(owner, 'user')],
  },
};
const compositePostId = `${owner}:${postId}`;

/** `commitCreate` as the App runs it: the post is reported live before the call resolves. */
function publishPost() {
  return vi.spyOn(PostController, 'commitCreate').mockImplementation(async ({ onPostSynced }) => {
    await onPostSynced?.({ compositePostId, tags: [] });
    return compositePostId;
  });
}

function heldPublication() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const create = vi.spyOn(PostController, 'commitCreate').mockImplementation(async ({ onPostSynced }) => {
    await held;
    await onPostSynced?.({ compositePostId, tags: [] });
    return compositePostId;
  });
  return { create, release };
}

function prepareRevert() {
  return vi.spyOn(PubchiApplication, 'prepareDraftPostRevert').mockResolvedValue({
    applicationId: prepared.applicationId,
    compositePostId,
    tags: [],
  });
}

describe('PubchiController draft post application', () => {
  beforeEach(() => {
    vi.spyOn(useAuthStore, 'getState').mockReturnValue(
      asOpaque<ReturnType<typeof useAuthStore.getState>>({
        currentUserPubky: owner,
        generation: 'generation-1',
        isLoggingOut: false,
        selectCurrentUserPubky: () => owner,
        selectSession: () => ({ info: { capabilities: ['/pub/social/v1/:rw', '/priv/app.pubchi/v1/:rw'] } }),
      }),
    );
    vi.spyOn(AuthController, 'isCurrentGeneration').mockReturnValue(true);
    vi.spyOn(PostController, 'getOrFetch').mockResolvedValue(null);
    vi.spyOn(PubchiApplication, 'prepareDraftPostApplication').mockResolvedValue(prepared);
    vi.spyOn(PubchiApplication, 'finalizeDraftPostApplication').mockResolvedValue();
    vi.spyOn(PubchiApplication, 'recordDraftPostApplyOutcome').mockResolvedValue();
    vi.spyOn(PubchiApplication, 'markDraftPostReconciliationPending').mockResolvedValue();
    vi.spyOn(PubchiController, 'getOrFetchDraftPostStatus').mockResolvedValue('failed');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('C finalizes a published post as applied under U', async () => {
    const create = publishPost();
    const remove = vi.spyOn(PostController, 'commitDelete');

    await expect(PubchiController.applyDraftPost('record')).resolves.toBe('applied');
    expect(create).toHaveBeenCalledWith({
      authorId: owner,
      content: prepared.draft.content,
      isArticle: false,
      tags: ['pubky-app'],
      onPostSynced: expect.any(Function),
    });
    expect(remove).not.toHaveBeenCalled();
    expect(PubchiApplication.finalizeDraftPostApplication).toHaveBeenCalledWith(
      'record',
      prepared.applicationId,
      'applied',
    );
  });

  it('C wraps kind=long as App article JSON', async () => {
    vi.spyOn(PubchiApplication, 'prepareDraftPostApplication').mockResolvedValue({
      ...prepared,
      draft: { ...prepared.draft, kind: 'long', content: 'Headline\nBody paragraph' },
    });
    const create = publishPost();

    await expect(PubchiController.applyDraftPost('record')).resolves.toBe('applied');
    expect(create).toHaveBeenCalledWith({
      authorId: owner,
      content: JSON.stringify({ title: 'Headline', body: 'Body paragraph' }),
      isArticle: true,
      tags: ['pubky-app'],
      onPostSynced: expect.any(Function),
    });
  });

  it('C refuses a second in-flight apply', async () => {
    const { create, release } = heldPublication();
    const first = PubchiController.applyDraftPost('record');
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());

    await expect(PubchiController.applyDraftPost('record')).rejects.toMatchObject({
      code: ClientErrorCode.CONFLICT,
    });
    expect(create).toHaveBeenCalledTimes(1);
    release();
    await expect(first).resolves.toBe('applied');
  });

  it('keeps an unknown publication outcome pending without adopting or deleting another post', async () => {
    const create = vi.spyOn(PostController, 'commitCreate').mockRejectedValue(new Error('response lost'));
    const remove = vi.spyOn(PostController, 'commitDelete');
    await expect(PubchiController.applyDraftPost('record')).resolves.toBe('reconciliation-pending');
    expect(create).toHaveBeenCalledOnce();
    expect(PubchiApplication.recordDraftPostApplyOutcome).not.toHaveBeenCalled();
    expect(PubchiApplication.finalizeDraftPostApplication).not.toHaveBeenCalled();
    expect(PubchiApplication.markDraftPostReconciliationPending).toHaveBeenCalledWith('record');
    expect(remove).not.toHaveBeenCalled();
  });

  it('C hook coalesces a second approve so commitCreate runs once', async () => {
    const { create, release } = heldPublication();
    const { result } = renderHook(() => useDraftPostApplication('record'));
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = result.current.approve();
      second = result.current.approve();
    });
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    release();
    await act(async () => {
      await first;
      await second;
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('applied');
  });

  it('exposes pending hook status when post publication has no returned identity', async () => {
    vi.spyOn(PostController, 'commitCreate').mockRejectedValue(new Error('post response lost'));
    const { result } = renderHook(() => useDraftPostApplication('record'));
    await act(async () => result.current.approve());
    expect(result.current.status).toBe('reconciliation-pending');
    expect(PubchiApplication.finalizeDraftPostApplication).not.toHaveBeenCalled();
  });

  it('C marks a completed apply reconciliation-pending when receipt finalization fails', async () => {
    publishPost();
    const finalize = vi
      .spyOn(PubchiApplication, 'finalizeDraftPostApplication')
      .mockRejectedValue(new Error('receipt unavailable'));
    const pending = vi.spyOn(PubchiApplication, 'markDraftPostReconciliationPending').mockResolvedValue();

    await expect(PubchiController.applyDraftPost('record')).rejects.toMatchObject({ category: 'network' });

    expect(PubchiApplication.recordDraftPostApplyOutcome).toHaveBeenCalledWith('record', { compositePostId, tags: [] });
    expect(finalize).toHaveBeenCalledWith('record', prepared.applicationId, 'applied');
    expect(finalize).not.toHaveBeenCalledWith('record', prepared.applicationId, 'failed');
    expect(pending).toHaveBeenCalledWith('record');
  });

  it('C moves directly to reconciliation-pending when apply outcome persistence throws', async () => {
    publishPost();
    vi.spyOn(PubchiApplication, 'recordDraftPostApplyOutcome').mockRejectedValue(new Error('outcome unavailable'));
    const pending = vi.spyOn(PubchiApplication, 'markDraftPostReconciliationPending').mockResolvedValue();
    const { result } = renderHook(() => useDraftPostApplication('record'));

    await act(async () => result.current.approve());

    expect(pending).toHaveBeenCalledWith('record');
    expect(result.current.status).toBe('reconciliation-pending');
  });

  it('reject never calls commitCreate', async () => {
    vi.spyOn(PubchiApplication, 'prepareDraftPostReject').mockResolvedValue();
    const create = vi.spyOn(PostController, 'commitCreate');
    const { result } = renderHook(() => useDraftPostApplication('record'));

    await act(async () => result.current.reject());

    expect(create).not.toHaveBeenCalled();
    expect(result.current.status).toBe('rejected');
  });

  it('does not hydrate drafts or open Dexie while Pubchi is disabled', () => {
    vi.spyOn(flags, 'isPubchiEnabled').mockReturnValue(false);
    const getDatabase = vi.spyOn(pubchiDatabase, 'getPubchiDatabase');
    const getStatus = vi.spyOn(PubchiController, 'getOrFetchDraftPostStatus');

    renderHook(() => useDraftPostApplication('record'));

    expect(getStatus).not.toHaveBeenCalled();
    expect(getDatabase).not.toHaveBeenCalled();
  });

  it('reconciles pending applications again when the card becomes visible', async () => {
    vi.spyOn(flags, 'isPubchiEnabled').mockReturnValue(true);
    vi.spyOn(PubchiController, 'getOrFetchDraftPostStatus').mockResolvedValue('reconciliation-pending');
    const reconcile = vi.spyOn(PubchiController, 'reconcileDraftPost').mockResolvedValue('applied');
    const { rerender } = renderHook(({ visible }) => useDraftPostApplication('record', visible), {
      initialProps: { visible: true },
    });

    await waitFor(() => expect(reconcile).toHaveBeenCalledTimes(1));
    rerender({ visible: false });
    rerender({ visible: true });
    await waitFor(() => expect(reconcile).toHaveBeenCalledTimes(2));
  });

  it.each([
    [true, 'reverted'],
    [false, 'reconciliation-pending'],
  ] as const)(
    'D asks the homeserver when this browser does not know the post (gone: %s)',
    async (removed, expected) => {
      prepareRevert();
      vi.spyOn(PubchiApplication, 'isDraftPostRemoved').mockResolvedValue(removed);
      const missing = Err.client(ClientErrorCode.NOT_FOUND, 'Post not found', {
        service: ErrorService.Local,
        operation: 'commitDelete',
      });
      const remove = vi.spyOn(PostController, 'commitDelete').mockRejectedValue(missing);
      const { result } = renderHook(() => useDraftPostApplication('record'));

      await act(async () => result.current.revert());

      expect(result.current.status).toBe(expected);
      expect(remove).toHaveBeenCalledTimes(1);
      const finalize = vi.mocked(PubchiApplication.finalizeDraftPostApplication);
      if (removed) expect(finalize).toHaveBeenCalledExactlyOnceWith('record', prepared.applicationId, 'reverted');
      else expect(finalize).not.toHaveBeenCalled();
    },
  );

  it('D persists reconciliation-pending when delete fails for a reason other than missing', async () => {
    prepareRevert();
    vi.spyOn(PostController, 'commitDelete').mockRejectedValue(new Error('delete failed'));
    const pending = vi.spyOn(PubchiApplication, 'markDraftPostReconciliationPending').mockResolvedValue();

    await expect(PubchiController.revertDraftPost('record')).rejects.toThrow('delete failed');
    expect(PubchiApplication.finalizeDraftPostApplication).not.toHaveBeenCalled();
    expect(pending).toHaveBeenCalledWith('record');
  });

  it('D persists reconciliation-pending and returns a typed retryable error when receipt finalization fails', async () => {
    prepareRevert();
    vi.spyOn(PostController, 'commitDelete').mockResolvedValue();
    vi.spyOn(PubchiApplication, 'finalizeDraftPostApplication').mockRejectedValue(new Error('receipt unavailable'));
    const pending = vi.spyOn(PubchiApplication, 'markDraftPostReconciliationPending').mockResolvedValue();

    await expect(PubchiController.revertDraftPost('record')).rejects.toMatchObject({ category: 'network' });
    expect(pending).toHaveBeenCalledWith('record');
  });
});
