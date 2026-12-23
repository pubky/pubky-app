import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiApplication } from '@/application/pubchi/pubchi';
import type { LoadedPubchi } from '@/application/pubchi/pubchi.types';
import { AuthController } from '@/controllers/auth/auth';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiSuggestionV1 } from '@/libs/pubchi/schemas/suggestion';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiController } from './pubchi';

vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: () => true, isPubchiPanelEnabled: () => true }));

const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const pubchi = asOpaque<LoadedPubchi>({ bot: owner, displayName: 'Pubchi' });
const suggestion = asOpaque<PubchiSuggestionV1>({ suggestion_id: 'what-i-missed-20261222' });
const config = (enabled: boolean) =>
  asOpaque<PubchiConfigV1>({
    proactive: { enabled, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
  });

describe('PubchiController proactive suggestions', () => {
  beforeEach(() => {
    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: owner,
      hasProfile: true,
      generation: crypto.randomUUID(),
    });
    usePubchiStore.getState().clear();
    vi.spyOn(AuthController, 'isCurrentGeneration').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    usePubchiStore.getState().clear();
    useAuthStore.getState().reset();
  });

  it('does nothing for an account without a Pubchi', async () => {
    const run = vi.spyOn(PubchiApplication, 'runAppOpenProactive');

    await expect(PubchiController.runAppOpenProactive()).resolves.toEqual([]);

    expect(run).not.toHaveBeenCalled();
  });

  it('does nothing while the loaded settings have it off, and clears what was shown', async () => {
    usePubchiStore.getState().setPubchi(pubchi, owner);
    usePubchiStore.getState().setConfig(config(false), owner);
    usePubchiStore.getState().setProactiveSuggestions([suggestion], owner);
    const run = vi.spyOn(PubchiApplication, 'runAppOpenProactive');

    await PubchiController.runAppOpenProactive();

    expect(run).not.toHaveBeenCalled();
    expect(usePubchiStore.getState().proactiveSuggestions).toEqual([]);
  });

  it('looks up the saved settings once, then again only after they are turned on', async () => {
    usePubchiStore.getState().setPubchi(pubchi, owner);
    const run = vi.spyOn(PubchiApplication, 'runAppOpenProactive').mockResolvedValue(null);

    await PubchiController.runAppOpenProactive();
    await PubchiController.runAppOpenProactive();
    expect(run).toHaveBeenCalledTimes(1);

    usePubchiStore.getState().setConfig(config(true), owner);
    run.mockResolvedValue([suggestion]);
    await expect(PubchiController.runAppOpenProactive()).resolves.toEqual([suggestion]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(usePubchiStore.getState().proactiveSuggestions).toEqual([suggestion]);
  });

  it.each(['getItem', 'setItem'] as const)('removes a dismissed suggestion also when %s throws', (method) => {
    usePubchiStore.getState().setPubchi(pubchi, owner);
    usePubchiStore.getState().setProactiveSuggestions([suggestion], owner);
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('Refused', 'QuotaExceededError');
    });

    PubchiController.dismissProactiveSuggestion(suggestion.suggestion_id);

    expect(usePubchiStore.getState().proactiveSuggestions).toEqual([]);
  });
});
