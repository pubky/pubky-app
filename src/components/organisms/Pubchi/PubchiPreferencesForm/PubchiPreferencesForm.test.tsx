import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { useAuthStore } from '@/stores/auth/auth.store';
import { authInitialState } from '@/stores/auth/auth.types';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiPreferencesForm } from './PubchiPreferencesForm';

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
  proactive: { enabled: false, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
  follower_history_opt_in: false,
  brain: {
    adapter: 'vercel-ai',
    execution: 'synonym-hosted',
    provider_id: 'moonshot',
    model_id: 'kimi-k3.1-pro',
    endpoint: null,
    send_public_graph_context: true,
    send_public_web_context: false,
  },
};

vi.mock('@/controllers/pubchi/pubchi', () => ({ PubchiController: { commitUpdatePubchiConfig: vi.fn() } }));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: vi.fn() }));

describe('PubchiPreferencesForm', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ ...authInitialState, currentUserPubky: OWNER, generation: 'first' });
    usePubchiStore.getState().clear();
    usePubchiStore.getState().setConfig(config, OWNER);
    vi.mocked(PubchiController.commitUpdatePubchiConfig).mockResolvedValue(config);
  });

  it('saves the display name and nothing else', async () => {
    const user = userEvent.setup();
    render(<PubchiPreferencesForm />);
    const save = screen.getByRole('button', { name: 'Save preferences' });
    expect(save).toBeDisabled();

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Scout II');
    await user.click(save);

    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledExactlyOnceWith({ display_name: 'Scout II' });
    expect(save).toBeDisabled();
  });

  it('explains an empty name instead of saving it', async () => {
    const user = userEvent.setup();
    render(<PubchiPreferencesForm />);
    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(PubchiController.commitUpdatePubchiConfig).not.toHaveBeenCalled();
  });

  it('locks every control and says why while the session may not save', async () => {
    const user = userEvent.setup();
    render(<PubchiPreferencesForm lockedReason="Approve access in Pubky Ring first." />);

    expect(screen.getByText('Approve access in Pubky Ring first.')).toBeInTheDocument();
    const controls = [
      screen.getByLabelText('Name'),
      ...screen.getAllByRole('combobox'),
      ...screen.getAllByRole('radio'),
      ...screen.getAllByRole('switch'),
      screen.getByRole('button', { name: 'Save preferences' }),
    ];
    expect(controls).toHaveLength(11);
    for (const control of controls) expect(control).toBeDisabled();
    // The saved values stay readable.
    expect(screen.getByLabelText('Name')).toHaveValue('Scout');
    await user.type(screen.getByLabelText('Name'), ' II{Enter}');
    expect(PubchiController.commitUpdatePubchiConfig).not.toHaveBeenCalled();
  });

  it('keeps an unfinished edit through the lock and saves it afterwards', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PubchiPreferencesForm />);
    await user.type(screen.getByLabelText('Name'), ' II');
    rerender(<PubchiPreferencesForm lockedReason="Approve access in Pubky Ring first." />);
    expect(screen.getByRole('button', { name: 'Save preferences' })).toBeDisabled();

    rerender(<PubchiPreferencesForm />);
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(PubchiController.commitUpdatePubchiConfig).toHaveBeenCalledExactlyOnceWith({ display_name: 'Scout II' });
  });

  it('leaves out what has no effect: interests, excluded topics, follower history and the daily limit', () => {
    render(<PubchiPreferencesForm />);
    for (const text of [/interest/i, /excluded/i, /pottery/, /golf/, /follower/i, /maximum/i]) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
  });

  it('offers every hour of the clock once and shows the saved ones', async () => {
    Element.prototype.hasPointerCapture = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    usePubchiStore.getState().setConfig({ ...config, ext: { quiet_hours_local: { start: 23, end: 6 } } }, OWNER);
    render(<PubchiPreferencesForm />);
    const start = screen.getByRole('combobox', { name: 'Quiet hours start' });
    expect(start).toHaveTextContent('11:00 PM');
    expect(screen.getByRole('combobox', { name: 'Quiet hours end' })).toHaveTextContent('6:00 AM');

    await user.click(start);
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toHaveLength(24);
    expect(options.slice(0, 3)).toEqual(['12:00 AM', '1:00 AM', '2:00 AM']);
    expect(new Set(options).size).toBe(24);
  });
});
