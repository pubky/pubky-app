import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
import { nexusHealth } from '@/services/nexus/nexus.health';
import {
  type FailoverAnswer,
  isFailoverOffered,
  pickReadSources,
  type ReadReason,
  readReason,
  type ReadSourceChoice,
  ReadSourceService,
} from './read-source';

const SOURCES_ENV = 'PUBKY_RUNTIME_INDEXER_SOURCES';
const ALICE = 'alice-pubky' as Pubky;
const BOB = 'bob-pubky' as Pubky;

const BUILDS: Record<string, readonly IndexerSource[]> = {
  nexus: ['nexus'],
  local: ['local'],
  'local,nexus': ['local', 'nexus'],
  'nexus,local': ['nexus', 'local'],
};
const ANSWERS: readonly FailoverAnswer[] = ['unasked', 'accepted', 'declined'];

/** Every input combination: build, Nexus allowed or not, Nexus reachable or not, and the failover answer. */
const COMBINATIONS = Object.keys(BUILDS).flatMap((build) =>
  [true, false].flatMap((useNexus) =>
    [true, false].flatMap((reachable) => ANSWERS.map((failover) => ({ build, useNexus, reachable, failover }))),
  ),
);

/** What each combination reads from, as the build, the user and Nexus's health decide it. */
function expectedSources({ build, useNexus, reachable, failover }: (typeof COMBINATIONS)[number]): string {
  if (build === 'nexus') return 'nexus';
  if (build === 'local') return 'local';
  if (!useNexus) return 'local';
  if (build === 'local,nexus') return 'local,nexus';
  return !reachable && failover === 'accepted' ? 'local' : 'nexus';
}

/** Why each combination reads from what it does. */
function expectedReason({ build, useNexus, reachable, failover }: (typeof COMBINATIONS)[number]): ReadReason {
  if (build === 'nexus') return 'nexus';
  if (build === 'local') return 'build';
  if (!useNexus) return 'choice';
  if (build === 'local,nexus') return 'build';
  return !reachable && failover === 'accepted' ? 'failover' : 'nexus';
}

const inputsOf = ({ build, useNexus, reachable, failover }: (typeof COMBINATIONS)[number]) => ({
  build: BUILDS[build],
  choice: { useNexus, failover } satisfies ReadSourceChoice,
  reachable,
});

function turnNexusUnreachable(): void {
  for (let i = 0; i < 3; i += 1) {
    nexusHealth.observe(
      Promise.reject(
        Err.network(NetworkErrorCode.CONNECTION_FAILED, 'Failed to fetch', {
          service: ErrorService.Nexus,
          operation: 'test',
        }),
      ),
    );
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('pickReadSources', () => {
  it.each(COMBINATIONS)(
    'reads from what $build, Nexus allowed $useNexus, reachable $reachable and failover $failover decide',
    (combination) => {
      expect(pickReadSources(inputsOf(combination)).join(',')).toBe(expectedSources(combination));
    },
  );

  it('picks one read source at a time, except the documented local first build', () => {
    for (const combination of COMBINATIONS) {
      const sources = pickReadSources(inputsOf(combination));
      if (combination.build !== 'local,nexus') expect(sources).toHaveLength(1);
    }
  });

  it('gives the same array for the same pick, so subscribers compare by identity', () => {
    const inputs = inputsOf({ build: 'nexus,local', useNexus: true, reachable: true, failover: 'unasked' });
    expect(pickReadSources(inputs)).toBe(pickReadSources({ ...inputs, choice: { ...inputs.choice } }));
  });
});

describe('readReason', () => {
  it.each(COMBINATIONS)(
    'says why $build, Nexus allowed $useNexus, reachable $reachable and failover $failover reads what it reads',
    (combination) => {
      expect(readReason(inputsOf(combination))).toBe(expectedReason(combination));
    },
  );
});

describe('isFailoverOffered', () => {
  it.each(COMBINATIONS)(
    'offers the failover for $build, Nexus allowed $useNexus, reachable $reachable and failover $failover only when unasked and needed',
    (combination) => {
      const offered =
        combination.build === 'nexus,local' &&
        combination.useNexus &&
        !combination.reachable &&
        combination.failover === 'unasked';
      expect(isFailoverOffered(inputsOf(combination))).toBe(offered);
    },
  );
});

describe('ReadSourceService', () => {
  const useBuild = (sources: string) => {
    process.env[SOURCES_ENV] = sources;
    resetRuntimeConfigForTests();
  };

  beforeEach(() => {
    localStorage.clear();
    ReadSourceService.reset();
    nexusHealth.reset();
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    delete process.env[SOURCES_ENV];
    resetRuntimeConfigForTests();
    ReadSourceService.reset();
    nexusHealth.reset();
    localStorage.clear();
  });

  it('reads from Nexus by default in a build that has both, with the local index doing nothing', () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);

    expect(ReadSourceService.sources()).toEqual(['nexus']);
    expect(ReadSourceService.failoverOffered()).toBe(false);
  });

  it('defaults to a Nexus first build that has the local index too', () => {
    expect(ReadSourceService.sources()).toEqual(['nexus']);
    ReadSourceService.setOwner(ALICE);
    ReadSourceService.setUseNexus(false);
    expect(ReadSourceService.sources()).toEqual(['local']);
  });

  it('keeps the choice per account on this device, across a new session of the service', () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);
    ReadSourceService.setUseNexus(false);
    expect(ReadSourceService.sources()).toEqual(['local']);

    ReadSourceService.setOwner(BOB);
    expect(ReadSourceService.sources()).toEqual(['nexus']);

    ReadSourceService.reset();
    ReadSourceService.setOwner(ALICE);
    expect(ReadSourceService.choice()).toEqual({ useNexus: false, failover: 'unasked' });
    expect(ReadSourceService.sources()).toEqual(['local']);
  });

  it('keeps no choice for a visitor, who has no account to keep it for', () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(null);
    ReadSourceService.setUseNexus(false);
    expect(ReadSourceService.sources()).toEqual(['nexus']);
    expect(Object.keys(localStorage).filter((key) => key.startsWith('pubky-read-source:'))).toEqual([]);

    ReadSourceService.setOwner(ALICE);
    expect(ReadSourceService.choice()).toEqual({ useNexus: true, failover: 'unasked' });
  });

  it('never offers a visitor the failover: nobody can answer it, so a visitor keeps reading Nexus', async () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(null);
    turnNexusUnreachable();
    await settle();

    expect(ReadSourceService.failoverOffered()).toBe(false);
    ReadSourceService.answerFailover(true);
    expect(ReadSourceService.choice().failover).not.toBe('accepted');
    expect(ReadSourceService.sources()).toEqual(['nexus']);
  });

  it('falls back to the default for a stored value that is not a choice', () => {
    useBuild('nexus,local');
    localStorage.setItem(`pubky-read-source:${ALICE}`, '{"useNexus":"no","failover":"maybe"}');
    ReadSourceService.setOwner(ALICE);

    expect(ReadSourceService.choice()).toEqual({ useNexus: true, failover: 'unasked' });
  });

  it('offers the failover when Nexus turns unreachable, and keeps reading Nexus until the user answers', async () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);
    const listener = vi.fn();
    ReadSourceService.subscribe(listener);

    turnNexusUnreachable();
    await settle();

    expect(listener).toHaveBeenCalled();
    expect(ReadSourceService.failoverOffered()).toBe(true);
    expect(ReadSourceService.sources()).toEqual(['nexus']);

    expect(ReadSourceService.reason()).toBe('nexus');

    ReadSourceService.answerFailover(true);
    expect(ReadSourceService.failoverOffered()).toBe(false);
    expect(ReadSourceService.sources()).toEqual(['local']);
    expect(ReadSourceService.reason()).toBe('failover');
  });

  it('remembers a declined failover and keeps reading Nexus while it is unreachable', async () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);
    turnNexusUnreachable();
    await settle();

    ReadSourceService.answerFailover(false);
    ReadSourceService.reset();
    ReadSourceService.setOwner(ALICE);

    expect(ReadSourceService.choice().failover).toBe('declined');
    expect(ReadSourceService.failoverOffered()).toBe(false);
    expect(ReadSourceService.sources()).toEqual(['nexus']);
  });

  it('turns to the local index by itself once the failover was accepted, and back when Nexus answers again', async () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);
    ReadSourceService.answerFailover(true);
    expect(ReadSourceService.sources()).toEqual(['nexus']);

    turnNexusUnreachable();
    await settle();
    expect(ReadSourceService.sources()).toEqual(['local']);

    nexusHealth.reset();
    expect(ReadSourceService.sources()).toEqual(['nexus']);
  });

  it('tells subscribers of a new owner, a choice and another tab’s choice, a switch once it is done', async () => {
    useBuild('nexus,local');
    const listener = vi.fn();
    const stop = ReadSourceService.subscribe(listener);

    ReadSourceService.setOwner(ALICE);
    ReadSourceService.setOwner(ALICE);
    expect(listener).toHaveBeenCalledOnce();

    ReadSourceService.setUseNexus(false);
    expect(listener).toHaveBeenCalledOnce();
    await ReadSourceService.settled();
    expect(listener).toHaveBeenCalledTimes(2);

    localStorage.setItem(`pubky-read-source:${ALICE}`, JSON.stringify({ useNexus: true, failover: 'unasked' }));
    window.dispatchEvent(new StorageEvent('storage', { key: `pubky-read-source:${ALICE}` }));
    await ReadSourceService.settled();
    expect(listener).toHaveBeenCalledTimes(3);
    expect(ReadSourceService.sources()).toEqual(['nexus']);

    stop();
    ReadSourceService.setUseNexus(false);
    await ReadSourceService.settled();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('knows the account’s local index is kept by another writer once its index said so, and tells subscribers', () => {
    useBuild('nexus,local');
    ReadSourceService.setOwner(ALICE);
    const listener = vi.fn();
    const stop = ReadSourceService.subscribe(listener);
    expect(ReadSourceService.keptElsewhere()).toBe(false);

    ReadSourceService.setKeptElsewhere(ALICE, true);
    ReadSourceService.setKeptElsewhere(ALICE, true);
    expect(ReadSourceService.keptElsewhere()).toBe(true);
    expect(listener).toHaveBeenCalledOnce();

    // Another account's index said nothing of Bob's.
    ReadSourceService.setOwner(BOB);
    expect(ReadSourceService.keptElsewhere()).toBe(false);
    ReadSourceService.setOwner(ALICE);
    expect(ReadSourceService.keptElsewhere()).toBe(true);

    ReadSourceService.setKeptElsewhere(ALICE, false);
    expect(ReadSourceService.keptElsewhere()).toBe(false);
    stop();
  });

  it('ignores the choice in a build with one source', () => {
    ReadSourceService.setOwner(ALICE);
    ReadSourceService.setUseNexus(false);

    useBuild('nexus');
    expect(ReadSourceService.sources()).toEqual(['nexus']);
    useBuild('local');
    expect(ReadSourceService.sources()).toEqual(['local']);
  });

  it('keeps the documented local first build: Nexus after the index while the user allows it', () => {
    useBuild('local,nexus');
    ReadSourceService.setOwner(ALICE);
    expect(ReadSourceService.sources()).toEqual(['local', 'nexus']);

    turnNexusUnreachable();
    expect(ReadSourceService.failoverOffered()).toBe(false);

    ReadSourceService.setUseNexus(false);
    expect(ReadSourceService.sources()).toEqual(['local']);
  });
});
