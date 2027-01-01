import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@/molecules/Toaster/toast';
import { useCreateInterestsFeed } from './useCreateInterestsFeed';
import { buildInterestsFeedParams } from './useCreateInterestsFeed.utils';

const mocks = vi.hoisted(() => ({
  commitCreate: vi.fn(),
  commitUpdate: vi.fn(),
  getList: vi.fn(),
}));

vi.mock('@/controllers/feed/feed', () => ({
  FeedController: {
    commitCreate: (...args: unknown[]) => mocks.commitCreate(...args),
    commitUpdate: (...args: unknown[]) => mocks.commitUpdate(...args),
    getList: (...args: unknown[]) => mocks.getList(...args),
  },
}));

vi.mock('@/molecules/Toaster/toast');

describe('useCreateInterestsFeed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.commitCreate.mockResolvedValue({ id: 'feed-interests' });
  });

  it('creates the feed from the chosen tags and resolves true', async () => {
    const { result } = renderHook(() => useCreateInterestsFeed());

    let created: boolean | undefined;
    await act(async () => {
      created = await result.current.createInterestsFeed(['bitcoin', 'privacy']);
    });

    expect(created).toBe(true);
    expect(mocks.commitCreate).toHaveBeenCalledTimes(1);
    expect(mocks.commitCreate).toHaveBeenCalledWith(buildInterestsFeedParams(['bitcoin', 'privacy'], 'Interests'));
    expect(toast).not.toHaveBeenCalled();
    expect(result.current.isCreating).toBe(false);
  });

  it('resolves false when the account changed while the write waited, so nothing was created', async () => {
    mocks.commitCreate.mockResolvedValue(null);
    const { result } = renderHook(() => useCreateInterestsFeed());

    let created: boolean | undefined;
    await act(async () => {
      created = await result.current.createInterestsFeed(['bitcoin']);
    });

    expect(created).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });

  it('creates without looking up existing feeds, so a retry after a failed write creates again', async () => {
    // A failed homeserver write rolls the local row back, so the retry starts from a clean
    // slate: no lookup by name, no update of a leftover row, just a plain create.
    mocks.commitCreate
      .mockRejectedValueOnce(new Error('homeserver down'))
      .mockResolvedValueOnce({ id: 'feed-interests-2' });
    const { result } = renderHook(() => useCreateInterestsFeed());

    let first: boolean | undefined;
    let second: boolean | undefined;
    await act(async () => {
      first = await result.current.createInterestsFeed(['bitcoin']);
    });
    await act(async () => {
      second = await result.current.createInterestsFeed(['bitcoin', 'privacy']);
    });

    expect(first).toBe(false);
    expect(second).toBe(true);
    expect(mocks.getList).not.toHaveBeenCalled();
    expect(mocks.commitUpdate).not.toHaveBeenCalled();
    expect(mocks.commitCreate).toHaveBeenCalledTimes(2);
    expect(mocks.commitCreate).toHaveBeenNthCalledWith(1, buildInterestsFeedParams(['bitcoin'], 'Interests'));
    expect(mocks.commitCreate).toHaveBeenNthCalledWith(
      2,
      buildInterestsFeedParams(['bitcoin', 'privacy'], 'Interests'),
    );
  });

  it('does nothing without tags', async () => {
    const { result } = renderHook(() => useCreateInterestsFeed());

    let created: boolean | undefined;
    await act(async () => {
      created = await result.current.createInterestsFeed([]);
    });

    expect(created).toBe(false);
    expect(mocks.commitCreate).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('reports creating while the controller round-trip is in flight', async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mocks.commitCreate.mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
    const { result } = renderHook(() => useCreateInterestsFeed());

    let pending: Promise<boolean> | undefined;
    act(() => {
      pending = result.current.createInterestsFeed(['bitcoin']);
    });

    expect(result.current.isCreating).toBe(true);

    await act(async () => {
      resolveCreate({ id: 'feed-interests' });
      await pending;
    });

    expect(result.current.isCreating).toBe(false);
  });

  it('ignores a second call while one is already in flight', async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mocks.commitCreate.mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
    const { result } = renderHook(() => useCreateInterestsFeed());

    let first: Promise<boolean> | undefined;
    let second: boolean | undefined;
    await act(async () => {
      first = result.current.createInterestsFeed(['bitcoin']);
      second = await result.current.createInterestsFeed(['bitcoin']);
    });

    expect(second).toBe(false);
    expect(mocks.commitCreate).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ id: 'feed-interests' });
      await expect(first).resolves.toBe(true);
    });
  });

  it('toasts and resolves false when the controller fails, without rejecting', async () => {
    mocks.commitCreate.mockRejectedValue(new Error('homeserver down'));
    const { result } = renderHook(() => useCreateInterestsFeed());

    let created: boolean | undefined;
    await act(async () => {
      created = await result.current.createInterestsFeed(['bitcoin']);
    });

    expect(created).toBe(false);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
    expect(result.current.isCreating).toBe(false);
  });
});
