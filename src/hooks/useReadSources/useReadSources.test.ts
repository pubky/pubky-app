import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import { ReadSourceService } from '@/services/read-source/read-source';
import { useReadSourceGeneration, useReadsLocalIndex, useReadSources } from './useReadSources';

const ALICE = 'alice-pubky' as Pubky;

describe('useReadSources', () => {
  beforeEach(async () => {
    localStorage.clear();
    ReadSourceService.reset();
    await resetDatabase();
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    ReadSourceService.reset();
    localStorage.clear();
  });

  it('renders again when the read source turns, with the same array while it does not', () => {
    const { result, rerender } = renderHook(() => ({ sources: useReadSources(), local: useReadsLocalIndex() }));
    const first = result.current.sources;
    expect(first).toEqual(['nexus']);
    expect(result.current.local).toBe(false);

    rerender();
    expect(result.current.sources).toBe(first);

    act(() => {
      ReadSourceService.setOwner(ALICE);
      ReadSourceService.setUseNexus(false);
    });
    expect(result.current.sources).toEqual(['local']);
    expect(result.current.local).toBe(true);

    act(() => ReadSourceService.setUseNexus(true));
    expect(result.current.sources).toBe(first);
  });

  it('renders again with the generation once a switch let go of the earlier answers', async () => {
    const { result } = renderHook(() => useReadSourceGeneration());
    expect(result.current).toBe(0);

    act(() => ReadSourceService.setOwner(ALICE));
    await act(async () => {
      ReadSourceService.setUseNexus(false);
      await ReadSourceService.settled();
    });

    expect(result.current).toBe(1);
  });
});
