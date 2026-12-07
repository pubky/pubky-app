import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { HotController } from '@/controllers/hot/hot';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import english from '../../../messages/en-US.json';
import spanish from '../../../messages/es.json';
import { useHotTags } from './useHotTags';

it('translates an existing fetch failure without fetching tags again', async () => {
  const fetchTags = vi.spyOn(HotController, 'getOrFetch').mockRejectedValue(new Error('offline'));
  try {
    const { result, rerender } = renderHook(() => useHotTags());
    await waitFor(() => expect(result.current.error).toBe(english.useHotTags.failedToFetchHotTags));
    switchTestTranslationsToSpanish();
    rerender();
    expect(result.current.error).toBe(spanish.useHotTags.failedToFetchHotTags);
    expect(result.current.isLoading).toBe(false);
    expect(fetchTags).toHaveBeenCalledTimes(1);
  } finally {
    fetchTags.mockRestore();
  }
});
