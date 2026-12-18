import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import { nexusHealth } from '@/services/nexus/nexus.health';
import { ReadSourceService } from '@/services/read-source/read-source';
import {
  useFailoverOffered,
  useReadReason,
  useReadsLocalIndex,
  useReadSourceChoice,
  useReadSourceGeneration,
  useReadSources,
} from './useReadSources';

const ALICE = 'alice-pubky' as Pubky;

/** Makes a change and waits for a switch it starts, after which subscribers hear of it. */
const change = (make: () => void) =>
  act(async () => {
    make();
    await ReadSourceService.settled();
  });

describe('useReadSources', () => {
  beforeEach(async () => {
    localStorage.clear();
    ReadSourceService.reset();
    await resetDatabase();
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    nexusHealth.reset();
    ReadSourceService.reset();
    localStorage.clear();
  });

  it('renders again when the read source turns, with the same array while it does not', async () => {
    const { result, rerender } = renderHook(() => ({ sources: useReadSources(), local: useReadsLocalIndex() }));
    const first = result.current.sources;
    expect(first).toEqual(['nexus']);
    expect(result.current.local).toBe(false);

    rerender();
    expect(result.current.sources).toBe(first);

    await change(() => {
      ReadSourceService.setOwner(ALICE);
      ReadSourceService.setUseNexus(false);
    });
    expect(result.current.sources).toEqual(['local']);
    expect(result.current.local).toBe(true);

    await change(() => ReadSourceService.setUseNexus(true));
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

  it('renders again with the offer, the choice and the reason as Nexus turns and the user answers', async () => {
    const { result } = renderHook(() => ({
      offered: useFailoverOffered(),
      choice: useReadSourceChoice(),
      reason: useReadReason(),
    }));
    act(() => ReadSourceService.setOwner(ALICE));
    expect(result.current).toEqual({
      offered: false,
      choice: { useNexus: true, failover: 'unasked' },
      reason: 'nexus',
    });

    act(() => nexusHealth.adopt(false));
    expect(result.current.offered).toBe(true);
    expect(result.current.reason).toBe('nexus');

    await change(() => ReadSourceService.answerFailover(true));
    expect(result.current).toEqual({
      offered: false,
      choice: { useNexus: true, failover: 'accepted' },
      reason: 'failover',
    });

    await change(() => nexusHealth.adopt(true));
    expect(result.current.reason).toBe('nexus');

    await change(() => ReadSourceService.setUseNexus(false));
    expect(result.current.reason).toBe('choice');
  });
});
