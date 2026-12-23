import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { pubchiValidationError } from '@/libs/pubchi/errors';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { useDraftPostApplication } from './useDraftPostApplication';

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    applyDraftPost: vi.fn(),
    getOrFetchDraftPostStatus: vi.fn(),
    reconcileDraftPost: vi.fn(),
    rejectDraftPost: vi.fn(),
    revertDraftPost: vi.fn(),
  },
}));

vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: vi.fn() }));

describe('useDraftPostApplication', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isPubchiEnabled).mockReturnValue(true);
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockResolvedValue('proposed');
  });

  it('checks an unfinished draft when the card opens', async () => {
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockResolvedValue('applying');
    vi.mocked(PubchiController.reconcileDraftPost).mockResolvedValue('applied');
    const { result } = renderHook(() => useDraftPostApplication('draft'));

    await waitFor(() => expect(result.current.status).toBe('applied'));
    expect(PubchiController.reconcileDraftPost).toHaveBeenCalledExactlyOnceWith('draft');
  });

  it('offers Check again when the state cannot be loaded or checked', async () => {
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockRejectedValue(new Error('database closed'));
    vi.mocked(PubchiController.reconcileDraftPost).mockRejectedValue(new Error('database closed'));
    const { result } = renderHook(() => useDraftPostApplication('draft'));

    await waitFor(() => expect(result.current.status).toBe('reconciliation-pending'));
    await act(async () => result.current.reconcile());
    expect(result.current.status).toBe('reconciliation-pending');
  });

  it('does not overwrite a started approval with a late load', async () => {
    let load!: (status: string) => void;
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockImplementation(
      () => new Promise((resolve) => (load = resolve)),
    );
    let publish!: (status: 'applied') => void;
    vi.mocked(PubchiController.applyDraftPost).mockImplementation(() => new Promise((resolve) => (publish = resolve)));
    const { result } = renderHook(() => useDraftPostApplication('draft'));

    let approval!: Promise<void>;
    await act(async () => {
      approval = result.current.approve();
      load('proposed');
    });
    expect(result.current.status).toBe('applying');
    await act(async () => {
      publish('applied');
      await approval;
    });
    expect(result.current.status).toBe('applied');
  });

  it('says why an approval was refused, until the next action', async () => {
    vi.mocked(PubchiController.applyDraftPost).mockRejectedValue(pubchiValidationError('PROPOSAL_EXPIRED', 'test'));
    const { result } = renderHook(() => useDraftPostApplication('draft'));

    await act(async () => result.current.approve());
    expect(result.current).toMatchObject({ status: 'proposed', error: 'PROPOSAL_EXPIRED' });

    await act(async () => result.current.reject());
    expect(result.current).toMatchObject({ status: 'rejected', error: undefined });
  });

  it('says that a published post is missing tags', async () => {
    vi.mocked(PubchiController.applyDraftPost).mockResolvedValue('applied-without-tags');
    const { result } = renderHook(() => useDraftPostApplication('draft'));

    await act(async () => result.current.approve());

    expect(result.current).toMatchObject({ status: 'applied', error: 'TAGS_NOT_ADDED' });
  });

  it('never leaves a finished approval on "applying"', async () => {
    vi.mocked(PubchiController.applyDraftPost).mockRejectedValue(new Error('gone'));
    vi.mocked(PubchiController.getOrFetchDraftPostStatus)
      .mockResolvedValueOnce('proposed')
      .mockResolvedValue('applying');
    const { result } = renderHook(() => useDraftPostApplication('draft'));
    await act(async () => undefined);

    await act(async () => result.current.approve());

    expect(result.current.status).toBe('reconciliation-pending');
  });

  it.each(['reverted', 'reconciliation-pending'] as const)('shows the real result of an undo: %s', async (status) => {
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockResolvedValue('applied');
    vi.mocked(PubchiController.revertDraftPost).mockResolvedValue(status);
    const { result } = renderHook(() => useDraftPostApplication('draft'));
    await waitFor(() => expect(result.current.status).toBe('applied'));

    await act(async () => result.current.revert());

    expect(result.current.status).toBe(status);
  });

  it('reports an answer without a stored draft instead of ignoring the click', async () => {
    const { result } = renderHook(() => useDraftPostApplication(undefined));

    await act(async () => result.current.approve());

    expect(result.current.error).toBe('SCHEMA_INVALID');
    expect(PubchiController.applyDraftPost).not.toHaveBeenCalled();
  });
});
