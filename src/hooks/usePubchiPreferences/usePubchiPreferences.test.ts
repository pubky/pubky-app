import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { usePubchiPreferences } from './usePubchiPreferences';

const OWNER = 'a'.repeat(52);
const config: PubchiConfigV1 = {
  schema: 'pubchi-config',
  version: 1,
  owner: OWNER,
  bot: 'b'.repeat(52),
  updated_at: 1,
  display_name: 'Scout',
  tier: 'assisted',
  language: 'en',
  summary: { length: 'short', include_sources: true, include_disagreement: true },
  interests: { topics: [{ label: 'pottery', weight: 3 }], excluded_topics: ['golf'] },
  proactive: { enabled: false, max_suggestions_per_day: 4, quiet_hours_utc: { start: 22, end: 7 } },
  follower_history_opt_in: true,
  brain: {
    adapter: 'vercel-ai',
    execution: 'synonym-hosted',
    provider_id: 'moonshot',
    model_id: 'kimi-k3',
    endpoint: null,
    send_public_graph_context: true,
    send_public_web_context: false,
  },
};
vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: { commitUpdatePubchiConfig: vi.fn() },
}));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));

type Hook = { current: ReturnType<typeof usePubchiPreferences> };

function edit(
  hook: Hook,
  field: 'language' | 'include_disagreement' | 'proactive_enabled' | 'quiet_hours_start',
  value: string | boolean | number,
) {
  act(() => hook.current.form.setValue(field, value as never, { shouldDirty: true }));
}

describe('usePubchiPreferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ ...authInitialState, currentUserPubky: OWNER, generation: 'first' });
    usePubchiStore.getState().clear();
    usePubchiStore.getState().setConfig(config, OWNER);
    vi.mocked(PubchiController.commitUpdatePubchiConfig).mockResolvedValue(config);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('sends only the edited preference', async () => {
    const { result } = renderHook(() => usePubchiPreferences());
    expect(result.current.canSave).toBe(false);
    edit(result, 'language', 'es');
    expect(result.current.canSave).toBe(true);

    await act(async () => {
      await expect(result.current.submit()).resolves.toBe(true);
    });

    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledExactlyOnceWith({ language: 'es' });
    expect(result.current.canSave).toBe(false);
    expect(result.current.form.getValues('language')).toBe('es');
  });

  it('sends only the edited fields of a group, because another device can have changed the rest', async () => {
    const { result } = renderHook(() => usePubchiPreferences());
    edit(result, 'proactive_enabled', true);
    edit(result, 'include_disagreement', false);

    await act(async () => {
      await result.current.submit();
    });

    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledExactlyOnceWith({
      summary: { include_disagreement: false },
      proactive: { enabled: true },
    });
  });

  it('saves quiet hours as hours on the clock, and nothing that tells the time zone', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    const { result } = renderHook(() => usePubchiPreferences());
    // A config from before: 3 and 12 are UTC hours, 22 and 7 in New York in December.
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 12), toFake: ['Date'] });
    const proactive = { ...config.proactive, quiet_hours_utc: { start: 3, end: 12 } };
    act(() => usePubchiStore.getState().setConfig({ ...config, proactive }, OWNER));
    expect(result.current.form.getValues()).toMatchObject({ quiet_hours_start: 22, quiet_hours_end: 7 });
    edit(result, 'quiet_hours_start', 21);

    await act(async () => {
      await result.current.submit();
    });

    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledExactlyOnceWith({
      proactive: { quiet_hours_utc: { start: 22, end: 7 } },
      ext: { quiet_hours_local: { start: 21, end: 7 } },
    });
  });

  it('shows the daily catch-up as off when the stored limit blocks it, and lifts the limit when it is turned on', async () => {
    const blocked = { ...config, proactive: { ...config.proactive, enabled: true, max_suggestions_per_day: 0 } };
    usePubchiStore.getState().setConfig(blocked, OWNER);
    const { result } = renderHook(() => usePubchiPreferences());
    expect(result.current.form.getValues('proactive_enabled')).toBe(false);
    edit(result, 'proactive_enabled', true);

    await act(async () => {
      await result.current.submit();
    });

    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledWith({
      proactive: { enabled: true, max_suggestions_per_day: 1 },
    });
  });

  it('follows a change from another tab without touching the field being edited', async () => {
    const { result } = renderHook(() => usePubchiPreferences());
    edit(result, 'language', 'es');

    act(() => usePubchiStore.getState().setConfig({ ...config, language: 'de', display_name: 'Renamed' }, OWNER));

    await waitFor(() => expect(result.current.form.getValues('display_name')).toBe('Renamed'));
    expect(result.current.form.getValues('language')).toBe('es');
    expect(result.current.canSave).toBe(true);
  });

  it('keeps the edits after a failed save', async () => {
    vi.mocked(PubchiController.commitUpdatePubchiConfig).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePubchiPreferences());
    edit(result, 'language', 'es');

    await act(async () => {
      await expect(result.current.submit()).resolves.toBe(false);
    });

    expect(result.current.form.getValues('language')).toBe('es');
    expect(result.current.canSave).toBe(true);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it.each(['owner', 'generation', 'unmount', 'response owner'] as const)(
    'discards an obsolete save after %s changes',
    async (change) => {
      let resolveSave!: (value: PubchiConfigV1) => void;
      vi.mocked(PubchiController.commitUpdatePubchiConfig).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      );
      const { result, unmount } = renderHook(() => usePubchiPreferences());
      edit(result, 'language', 'es');
      let saving!: Promise<boolean>;
      act(() => {
        saving = result.current.submit();
      });
      await waitFor(() => expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledOnce());
      if (change === 'unmount') unmount();
      else if (change === 'owner')
        act(() => useAuthStore.setState({ currentUserPubky: 'c'.repeat(52), generation: 'second' }));
      else if (change === 'generation') act(() => useAuthStore.setState({ generation: 'second' }));
      await act(async () => {
        resolveSave(change === 'response owner' ? { ...config, owner: 'c'.repeat(52) } : config);
        await expect(saving).resolves.toBe(false);
      });
      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Preferences saved' }));
    },
  );
});
