import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { nexusHealth } from '@/services/nexus/nexus.health';
import { ReadSourceService } from '@/services/read-source/read-source';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { capabilityTagSuffix, useCapability, useCapabilityTag, withCapabilityTag } from './useCapability';

const settings = vi.hoisted(() => ({ hops: 2 }));
vi.mock('@/organisms/Network/useIndexSettings', () => ({ useIndexSettings: () => settings }));

const ALICE = 'alice-pubky' as Pubky;

function setSources(sources: string) {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = sources;
  resetRuntimeConfigForTests();
}

describe('useCapability', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
    useAuthStore.setState({ ...authInitialState });
    settings.hops = 2;
  });

  it('follows the read source while the app runs: a failover, its end and the user’s switch', async () => {
    useAuthStore.setState({ currentUserPubky: ALICE });
    ReadSourceService.setOwner(ALICE);
    try {
      const { result } = renderHook(() => ({
        rankings: useCapability('rankings'),
        inbox: useCapability('outside.inbox'),
      }));
      expect(result.current).toEqual({ rankings: null, inbox: null });

      // Each switch is heard once the cache let go of the earlier answers.
      await act(async () => {
        nexusHealth.adopt(false);
        ReadSourceService.answerFailover(true);
        await ReadSourceService.settled();
      });
      expect(result.current.rankings).toMatchObject({ class: 'network', tag: 'In your network' });
      expect(result.current.inbox).toMatchObject({ class: 'unavailable' });

      await act(async () => {
        nexusHealth.adopt(true);
        await ReadSourceService.settled();
      });
      expect(result.current).toEqual({ rankings: null, inbox: null });

      await act(async () => {
        ReadSourceService.setUseNexus(false);
        await ReadSourceService.settled();
      });
      expect(result.current.rankings).toMatchObject({ class: 'network' });
    } finally {
      await ReadSourceService.settled();
      nexusHealth.reset();
      ReadSourceService.reset();
      localStorage.clear();
    }
  });

  it('is null with Nexus alone, where every feature is as it always was', () => {
    setSources('nexus');
    useAuthStore.setState({ currentUserPubky: ALICE });

    expect(renderHook(() => useCapability('replies')).result.current).toBeNull();
    expect(renderHook(() => useCapability('outside.inbox')).result.current).toBeNull();
  });

  it('gives a feature over the network its line and the tag', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: ALICE });

    expect(renderHook(() => useCapability('replies')).result.current).toEqual({
      id: 'replies',
      class: 'network',
      line: 'Replies from your network only.',
      tag: 'In your network',
    });
    expect(renderHook(() => useCapabilityTag('rankings')).result.current).toBe('In your network');
  });

  it('reads a feed past the Reach setting as unavailable, with the reason', () => {
    setSources('local');
    useAuthStore.setState({ currentUserPubky: ALICE });
    settings.hops = 1;

    const { result } = renderHook(() => useCapability('feed.wot'));

    expect(result.current).toMatchObject({ id: 'feed.wot', class: 'unavailable', tag: undefined });
    expect(result.current?.line).toContain('Reach');
  });

  it('is null for an unavailable feature while Nexus follows to answer it', () => {
    setSources('local,nexus');
    useAuthStore.setState({ currentUserPubky: ALICE });
    settings.hops = 1;

    expect(renderHook(() => useCapability('feed.wot')).result.current).toBeNull();
    expect(renderHook(() => useCapability('outside.inbox')).result.current).toBeNull();
    // Answers over the network are never sent to Nexus, so they keep their tag
    expect(renderHook(() => useCapabilityTag('counts')).result.current).toBe('In your network');
  });

  it('gives a visitor the sign-in line for anything over a network', () => {
    setSources('local');

    expect(renderHook(() => useCapability('notifications')).result.current).toMatchObject({
      id: 'visitor.network',
      class: 'unavailable',
      line: 'Sign in to see this from your network.',
    });
    expect(renderHook(() => useCapabilityTag('rankings')).result.current).toBeUndefined();
  });
});

describe('capability tag suffix', () => {
  it('reads the tag after a count, and nothing without one', () => {
    expect(capabilityTagSuffix('In your network')).toBe(', in your network');
    expect(capabilityTagSuffix(undefined)).toBe('');
    expect(withCapabilityTag('Repost (3)', 'In your network')).toBe('Repost (3), in your network');
    expect(withCapabilityTag('Repost (3)', undefined)).toBe('Repost (3)');
  });
});
