import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { pubchiValidationError } from '@/libs/pubchi/errors';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import { useTagSuggestionApplication } from './useTagSuggestionApplication';

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    applyTagSuggestion: vi.fn(),
    getOrFetchTagSuggestionStatuses: vi.fn(),
    reconcileTagSuggestion: vi.fn(),
    revertTagSuggestion: vi.fn(),
  },
}));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: vi.fn(),
}));

describe('useTagSuggestionApplication', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isPubchiEnabled).mockReturnValue(true);
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 0: 'proposed', 1: 'proposed' });
    vi.mocked(PubchiController.reconcileTagSuggestion).mockResolvedValue('applied');
  });

  it('reconciles an applying record once when visibility changes from hidden to visible', async () => {
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 0: 'applying' });
    const { rerender } = renderHook(({ visible }) => useTagSuggestionApplication('record-1', visible), {
      initialProps: { visible: false },
    });

    expect(PubchiController.reconcileTagSuggestion).not.toHaveBeenCalled();

    rerender({ visible: true });

    await waitFor(() => {
      expect(PubchiController.reconcileTagSuggestion).toHaveBeenCalledOnce();
    });
    expect(PubchiController.reconcileTagSuggestion).toHaveBeenCalledWith('record-1', 0);
  });

  it('offers Check again when the state cannot be checked', async () => {
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 0: 'applying' });
    vi.mocked(PubchiController.reconcileTagSuggestion).mockRejectedValue(new Error('database closed'));
    const { result } = renderHook(() => useTagSuggestionApplication('record-1'));

    await waitFor(() => expect(result.current.statuses[0]).toBe('reconciliation-pending'));
    await act(async () => result.current.reconcile(0));
    expect(result.current.statuses[0]).toBe('reconciliation-pending');
  });

  it('keeps the suggestions usable when their state cannot be loaded', async () => {
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockRejectedValueOnce(new Error('database closed'));
    vi.mocked(PubchiController.applyTagSuggestion).mockResolvedValue('applied');
    const { result } = renderHook(() => useTagSuggestionApplication('record-1'));
    await act(async () => undefined);

    await act(async () => result.current.approve(0));

    expect(result.current.statuses).toEqual({ 0: 'applied' });
  });

  it('sends one approval for two clicks', async () => {
    let finish!: (status: 'applied') => void;
    vi.mocked(PubchiController.applyTagSuggestion).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result } = renderHook(() => useTagSuggestionApplication('record-1'));
    await waitFor(() => expect(result.current.statuses[0]).toBe('proposed'));

    await act(async () => {
      const clicks = [result.current.approve(0), result.current.approve(0)];
      finish('applied');
      await Promise.all(clicks);
    });

    expect(PubchiController.applyTagSuggestion).toHaveBeenCalledOnce();
    expect(result.current.statuses).toEqual({ 0: 'applied', 1: 'proposed' });
  });

  it('says why an approval was refused, for that suggestion only, until the next try', async () => {
    vi.mocked(PubchiController.applyTagSuggestion)
      .mockRejectedValueOnce(pubchiValidationError('PUBCHI_READ_ONLY', 'test'))
      .mockResolvedValueOnce('applied');
    const { result } = renderHook(() => useTagSuggestionApplication('record-1'));
    await waitFor(() => expect(result.current.statuses[1]).toBe('proposed'));

    await act(async () => result.current.approve(1));
    expect(result.current.errors).toEqual({ 1: 'PUBCHI_READ_ONLY' });
    expect(result.current.statuses[1]).toBe('proposed');

    await act(async () => result.current.approve(1));
    expect(result.current.errors[1]).toBeUndefined();
    expect(result.current.statuses[1]).toBe('applied');
  });

  it('shows an undo that removed nothing as unconfirmed', async () => {
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 0: 'applied' });
    vi.mocked(PubchiController.revertTagSuggestion).mockResolvedValue('reconciliation-pending');
    const { result } = renderHook(() => useTagSuggestionApplication('record-1'));
    await waitFor(() => expect(result.current.statuses[0]).toBe('applied'));

    await act(async () => result.current.revert(0));

    expect(result.current.statuses[0]).toBe('reconciliation-pending');
  });

  it('starts empty when the card shows another answer', async () => {
    const { result, rerender } = renderHook(({ id }) => useTagSuggestionApplication(id), {
      initialProps: { id: 'record-1' },
    });
    vi.mocked(PubchiController.applyTagSuggestion).mockResolvedValue('applied');
    await act(async () => result.current.approve(0));

    rerender({ id: 'record-2' });

    await waitFor(() => expect(result.current.statuses).toEqual({ 0: 'proposed', 1: 'proposed' }));
  });
});
