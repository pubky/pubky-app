import { describe, expect, it } from 'vitest';
import {
  createOnboardingStorage,
  migrateOnboardingPersistedState,
  ONBOARDING_STORE_VERSION,
  scrubPersistedOnboardingEnvelope,
} from './onboarding.migrations';

const VERSION_0_STATE = {
  signupAttempt: { pubky: 'alicepubky', homeserver: 'homeserver', environment: 'staging', phase: 'created' },
  secretKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  mnemonic: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
  showWelcomeDialog: true,
  inviteCode: 'ABCD-EFGH-IJKL',
  interestTags: ['bitcoin'],
  experienceCompletedByPubky: { alicepubky: true },
  hasHydrated: false,
};

describe('migrateOnboardingPersistedState', () => {
  it('deletes the key, phrase and sign-up attempt a version 0 store kept, and nothing else', () => {
    expect(migrateOnboardingPersistedState(VERSION_0_STATE, 0)).toEqual({
      showWelcomeDialog: true,
      inviteCode: 'ABCD-EFGH-IJKL',
      interestTags: ['bitcoin'],
      experienceCompletedByPubky: { alicepubky: true },
      hasHydrated: false,
    });
  });

  it('does not change the stored value it was given', () => {
    migrateOnboardingPersistedState(VERSION_0_STATE, 0);

    expect(VERSION_0_STATE.secretKey).toBeDefined();
  });

  it('keeps a current-version store as stored', () => {
    const current = { inviteCode: 'ABCD-EFGH-IJKL', interestTags: [] };

    expect(migrateOnboardingPersistedState(current, ONBOARDING_STORE_VERSION)).toEqual(current);
  });

  it('starts from an empty store when the stored value is not an object', () => {
    expect(migrateOnboardingPersistedState(null, 0)).toEqual({});
    expect(migrateOnboardingPersistedState('corrupted', 0)).toEqual({});
  });

  it('strips legacy key fields defensively even on a version 1 object', () => {
    expect(
      migrateOnboardingPersistedState(
        { secretKey: 'leaked', mnemonic: 'words', signupAttempt: { pubky: 'a' }, inviteCode: 'KEEP' },
        ONBOARDING_STORE_VERSION,
      ),
    ).toEqual({ inviteCode: 'KEEP' });
  });
});

describe('scrubPersistedOnboardingEnvelope', () => {
  it('flags and scrubs a version 0 payload written back by an older tab while preserving stored completions verbatim', () => {
    const raw = JSON.stringify({ state: VERSION_0_STATE, version: 0 });
    const result = scrubPersistedOnboardingEnvelope(raw);

    expect(result?.needsScrub).toBe(true);
    expect(result?.experienceCompletedByPubky).toEqual({ alicepubky: true });
    expect(JSON.parse(result!.sanitizedRaw)).toEqual({
      version: ONBOARDING_STORE_VERSION,
      state: {
        showWelcomeDialog: true,
        inviteCode: 'ABCD-EFGH-IJKL',
        interestTags: ['bitcoin'],
        experienceCompletedByPubky: { alicepubky: true },
        hasHydrated: false,
      },
    });
  });

  it('preserves an empty completion map when a warning-release tab clears a deleted profile', () => {
    const raw = JSON.stringify({
      state: { ...VERSION_0_STATE, experienceCompletedByPubky: {} },
      version: 0,
    });
    const result = scrubPersistedOnboardingEnvelope(raw);

    expect(result?.needsScrub).toBe(true);
    expect(result?.experienceCompletedByPubky).toEqual({});
    expect(JSON.parse(result!.sanitizedRaw)).toMatchObject({
      version: ONBOARDING_STORE_VERSION,
      state: { experienceCompletedByPubky: {} },
    });
  });

  it('leaves a clean version 1 envelope untouched and extracts completions', () => {
    const raw = JSON.stringify({
      version: ONBOARDING_STORE_VERSION,
      state: { inviteCode: 'CODE', experienceCompletedByPubky: { alicepubky: true }, hasHydrated: false },
    });
    const result = scrubPersistedOnboardingEnvelope(raw);

    expect(result).toEqual({
      needsScrub: false,
      sanitizedRaw: raw,
      experienceCompletedByPubky: { alicepubky: true },
    });
  });

  it('returns null for malformed JSON', () => {
    expect(scrubPersistedOnboardingEnvelope('{broken')).toBeNull();
  });
});

describe('createOnboardingStorage', () => {
  it('rewrites a legacy v0 entry without key material on read', () => {
    const backing = new Map<string, string>();
    const storage = createOnboardingStorage(() => ({
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => backing.set(key, value),
      removeItem: (key: string) => backing.delete(key),
    }));

    backing.set('onboarding-storage', JSON.stringify({ state: VERSION_0_STATE, version: 0 }));

    const read = storage.getItem('onboarding-storage') as string;
    expect(read).not.toContain(VERSION_0_STATE.secretKey);
    expect(read).not.toContain('mnemonic');
    expect(backing.get('onboarding-storage')).toBe(read);
    expect(JSON.parse(read)).toMatchObject({
      version: ONBOARDING_STORE_VERSION,
      state: { inviteCode: 'ABCD-EFGH-IJKL' },
    });
  });

  it('preserves stored completions on unrelated writes and applies mark/clear deltas without losing other pubkys', () => {
    const backing = new Map<string, string>();
    let intent: Parameters<typeof createOnboardingStorage>[1] extends (() => infer R) | undefined ? R : never = null;
    const storage = createOnboardingStorage(
      () => ({
        getItem: (key: string) => backing.get(key) ?? null,
        setItem: (key: string, value: string) => backing.set(key, value),
        removeItem: (key: string) => backing.delete(key),
      }),
      () => intent,
    );

    backing.set(
      'onboarding-storage',
      JSON.stringify({
        version: ONBOARDING_STORE_VERSION,
        state: { interestTags: [], experienceCompletedByPubky: { alice: true }, hasHydrated: false },
      }),
    );

    // Unrelated write (e.g. interest tag edit) from a stale tab preserves alice's completion.
    intent = 'preserve';
    storage.setItem(
      'onboarding-storage',
      JSON.stringify({
        version: ONBOARDING_STORE_VERSION,
        state: { interestTags: ['bitcoin'], experienceCompletedByPubky: {}, hasHydrated: false },
      }),
    );
    expect(JSON.parse(backing.get('onboarding-storage')!)).toMatchObject({
      state: { interestTags: ['bitcoin'], experienceCompletedByPubky: { alice: true } },
    });

    // Marking bob keeps alice.
    intent = { type: 'mark', pubky: 'bob' };
    storage.setItem(
      'onboarding-storage',
      JSON.stringify({
        version: ONBOARDING_STORE_VERSION,
        state: { interestTags: ['bitcoin'], experienceCompletedByPubky: { bob: true }, hasHydrated: false },
      }),
    );
    expect(JSON.parse(backing.get('onboarding-storage')!)).toMatchObject({
      state: { experienceCompletedByPubky: { alice: true, bob: true } },
    });

    // Clearing alice keeps bob.
    intent = { type: 'clear', pubky: 'alice' };
    storage.setItem(
      'onboarding-storage',
      JSON.stringify({
        version: ONBOARDING_STORE_VERSION,
        state: { interestTags: ['bitcoin'], experienceCompletedByPubky: {}, hasHydrated: false },
      }),
    );
    expect(JSON.parse(backing.get('onboarding-storage')!)).toMatchObject({
      state: { experienceCompletedByPubky: { bob: true } },
    });
  });
});
