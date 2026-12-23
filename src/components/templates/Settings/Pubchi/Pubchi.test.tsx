import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiLoadState } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { PUBCHI_SETTINGS_SURFACE, PubchiSettings, toBrainConfig } from './Pubchi';

const hookOptions = vi.hoisted(() => vi.fn());
const dialogState = vi.hoisted(() => ({
  approvalResult: undefined as boolean | undefined,
}));

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('@/organisms/RingApprovalDialog/RingApprovalDialog', () => ({
  RingApprovalDialog: ({ open, onApproved }: { open: boolean; onApproved: (session: never) => Promise<boolean> }) =>
    open ? (
      <button
        type="button"
        data-testid="ring-approval-dialog"
        onClick={() => {
          void onApproved({} as never).then((result) => {
            dialogState.approvalResult = result;
          });
        }}
      />
    ) : null,
}));

const hookState = vi.hoisted(() => ({
  form: { control: {} },
  backupForm: { control: {} },
  submit: vi.fn(),
  confirmBackup: vi.fn(),
  openBackup: vi.fn(),
  closeBackup: vi.fn(),
  remove: vi.fn(),
  revokeDevice: vi.fn(),
  revokeAllDevices: vi.fn(),
  finishRevoking: vi.fn(),
  reapprove: vi.fn(),
  needsReapproval: false,
  binding: undefined,
  pubchi: undefined as
    | {
        bot: string;
        displayName: string;
        createdAt: number;
        verified: boolean;
        backupConfirmedAt: number | null;
      }
    | undefined,
  creating: false,
  backupOpen: false,
  backupPositions: [],
  backupController: { words: () => [] },
  devices: [] as Array<{
    schema: 'pubchi-device-delegation';
    version: 1;
    owner: string;
    signer: string;
    bot: string;
    purposes: Array<'ask' | 'who-tagged-me' | 'build-feed'>;
    created_at: number;
    expires_at: number;
    signature: string;
  }>,
  pendingRevocations: [] as string[],
  deviceListingHadFailures: false,
  browserReady: true,
  setUpBrowser: vi.fn(),
  currentSigner: undefined as string | undefined,
  loading: false,
  saveConfig: vi.fn(),
  loadState: 'ready' as PubchiLoadState,
  contextState: 'ready' as PubchiLoadState,
  enabled: true,
  context: null,
  contextEditable: true,
  config: null as {
    display_name: string;
    tier: 'read-only' | 'assisted' | 'autonomous';
    brain: Pick<PubchiConfigV1['brain'], 'execution'> & Partial<PubchiConfigV1['brain']>;
  } | null,
}));

vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: (...args: unknown[]) => {
    hookOptions(...args);
    return hookState;
  },
}));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: () => true,
}));

vi.mock('@/molecules/ControlledInputField/ControlledInputField', () => ({
  ControlledInputField: ({ label, placeholder }: { label: string; placeholder?: string }) => (
    <input aria-label={label} placeholder={placeholder} />
  ),
}));

const PUBCHI = {
  bot: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  displayName: 'Pubchi',
  createdAt: 1,
  verified: true,
  backupConfirmedAt: null,
};

describe('PubchiSettings', () => {
  beforeEach(() => {
    dialogState.approvalResult = undefined;
    hookState.needsReapproval = false;
    hookState.reapprove.mockReset();
    hookState.saveConfig.mockReset().mockResolvedValue(true);
    hookState.revokeDevice.mockReset();
    hookState.finishRevoking.mockReset();
    hookState.devices = [];
    hookState.pendingRevocations = [];
    hookState.currentSigner = undefined;
    hookState.context = null;
    hookState.contextEditable = true;
    hookState.config = null;
    hookState.loadState = 'ready';
    hookState.browserReady = true;
    hookState.creating = false;
    hookState.pubchi = undefined;
    hookState.binding = undefined;
    hookState.remove.mockReset().mockResolvedValue(true);
  });

  it('mounts the production settings surface', () => {
    render(<PubchiSettings />);
    expect(screen.getByTestId(PUBCHI_SETTINGS_SURFACE)).toHaveAttribute('data-surface', PUBCHI_SETTINGS_SURFACE);
    expect(screen.getByRole('heading', { name: 'Pubchi' })).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-create')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Name your Pubchi')).toBeInTheDocument();
    expect(screen.getByTestId('pubchi-not-enrolled')).toHaveTextContent('Create a personal bot');
  });

  it('shows a skeleton until enrollment has resolved', () => {
    hookState.loadState = 'loading';

    render(<PubchiSettings />);

    expect(screen.getByTestId('pubchi-settings-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-create')).not.toBeInTheDocument();
  });

  it('shows the persistent degraded state and disables enrollment until reapproval', () => {
    hookState.needsReapproval = true;

    render(<PubchiSettings />);

    expect(screen.getByTestId('pubchi-degraded-session')).toHaveTextContent(
      'Pubchi needs one more approval in Pubky Ring. It lets this app read and write two Pubchi folders',
    );
    expect(screen.getByTestId('pubchi-create')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve in Pubky Ring' }));
    expect(screen.getByTestId('ring-approval-dialog')).toBeInTheDocument();
  });

  it('uses one approval dialog host for both reapproval triggers', () => {
    hookState.needsReapproval = true;
    hookState.contextEditable = false;
    hookState.pubchi = PUBCHI;
    hookState.config = { display_name: 'Pubchi', tier: 'read-only', brain: { execution: 'synonym-hosted' } };

    render(<PubchiSettings />);

    const triggers = screen.getAllByRole('button', { name: 'Approve in Pubky Ring' });
    expect(triggers).toHaveLength(2);
    for (const trigger of triggers) {
      expect(trigger).toBeEnabled();
      fireEvent.click(trigger);
      expect(screen.getAllByTestId('ring-approval-dialog')).toHaveLength(1);
    }
  });

  it.each([
    ['success', true],
    ['failure', false],
  ] as const)('passes the Ring adoption %s result to the dialog', async (_outcome, result) => {
    hookState.needsReapproval = true;
    hookState.reapprove.mockResolvedValue(result);

    render(<PubchiSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve in Pubky Ring' }));
    fireEvent.click(screen.getByTestId('ring-approval-dialog'));

    await waitFor(() => expect(dialogState.approvalResult).toBe(result));
  });

  it('keeps public web context off when a model is saved for the first time', () => {
    expect(
      toBrainConfig(
        { execution: 'synonym-hosted', provider_id: 'moonshot', model_id: 'kimi-k3.1-pro', endpoint: null },
        undefined,
      ),
    ).toMatchObject({ model_id: 'kimi-k3.1-pro', send_public_graph_context: true, send_public_web_context: false });
  });

  it('restores the old hosted model and context permissions when rolling back a brain change', async () => {
    hookState.pubchi = PUBCHI;
    const oldBrain = {
      adapter: 'vercel-ai',
      execution: 'synonym-hosted',
      provider_id: 'moonshot',
      model_id: 'kimi-k3',
      endpoint: null,
      send_public_graph_context: false,
      send_public_web_context: true,
    } as const;
    hookState.config = { display_name: 'Pubchi', tier: 'read-only', brain: oldBrain };
    const { rerender } = render(<PubchiSettings />);
    const panel = within(screen.getByTestId('pubchi-brain-panel'));
    fireEvent.click(panel.getByLabelText('My own endpoint'));
    fireEvent.change(panel.getByLabelText('Endpoint URL'), { target: { value: 'http://localhost:11434/v1' } });
    fireEvent.change(panel.getByLabelText('Model ID'), { target: { value: 'local-model' } });
    await waitFor(() => expect(panel.getByRole('button', { name: 'Save model' })).toBeEnabled());
    fireEvent.click(panel.getByRole('button', { name: 'Save model' }));

    const localBrain = {
      ...oldBrain,
      execution: 'self-hosted',
      provider_id: 'openai-compatible',
      model_id: 'local-model',
      endpoint: 'http://localhost:11434/v1',
    } as const;
    await waitFor(() => expect(hookState.saveConfig).toHaveBeenLastCalledWith({ brain: localBrain }));
    hookState.config = { ...hookState.config!, brain: localBrain };
    rerender(<PubchiSettings />);
    fireEvent.click(await panel.findByRole('button', { name: 'Use the previous model' }));
    expect(hookState.saveConfig).toHaveBeenLastCalledWith({ brain: oldBrain });
  });

  it('renders remote signers, marks this browser, and revokes another signer', () => {
    const localSigner = 'ybndrfg8ejkmcpqxot1uwisza345h769ybndrfg8ejkmcpqxot1u';
    const remoteSigner = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';
    hookState.currentSigner = localSigner;
    hookState.devices = [localSigner, remoteSigner].map((signer) => ({
      schema: 'pubchi-device-delegation',
      version: 1,
      owner: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
      signer,
      bot: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      purposes: ['ask', 'who-tagged-me', 'build-feed'],
      created_at: Date.UTC(2026, 11, 20, 12) / 1000,
      expires_at: Date.UTC(2026, 11, 27, 12) / 1000,
      signature: 'a'.repeat(128),
    }));

    render(<PubchiSettings />);

    const browsers = screen.getByTestId('pubchi-device-signers');
    expect(browsers).toHaveTextContent(`This browser${localSigner}`);
    expect(browsers).toHaveTextContent('Added 12/20/2026, expires 12/27/2026');
    expect(browsers).toHaveTextContent('Used for: questions, who tagged you, and feeds');
    fireEvent.click(screen.getByRole('button', { name: 'Revoke yyyy...yyyy' }));
    expect(hookState.revokeDevice).toHaveBeenCalledWith(remoteSigner);
  });

  it('reports local revocation while the homeserver DELETE is pending', () => {
    hookState.pendingRevocations = ['yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy'];

    render(<PubchiSettings />);

    expect(screen.getByTestId('pubchi-pending-revocations')).toHaveTextContent(
      'One browser you revoked may still have access. The homeserver has not confirmed it yet.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Finish revoking' }));
    expect(hookState.finishRevoking).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('ring-approval-dialog')).not.toBeInTheDocument();
  });

  it('asks for the approval first when the session cannot finish a revocation', () => {
    hookState.pendingRevocations = ['yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy'];
    hookState.needsReapproval = true;

    render(<PubchiSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Finish revoking' }));
    expect(screen.getByTestId('ring-approval-dialog')).toBeInTheDocument();
    expect(hookState.finishRevoking).not.toHaveBeenCalled();
  });

  it('locks the preferences like the other controls until the approval', () => {
    hookState.pubchi = PUBCHI;
    hookState.config = { display_name: 'Pubchi', tier: 'read-only', brain: { execution: 'synonym-hosted' } };
    hookState.needsReapproval = true;
    const { rerender } = render(<PubchiSettings />);
    const preferences = within(screen.getByTestId('pubchi-preferences'));
    expect(preferences.getByText('Approve access in Pubky Ring first.')).toBeInTheDocument();
    expect(preferences.getByRole('switch', { name: 'Daily catch-up' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Assisted/ })).toBeDisabled();

    hookState.needsReapproval = false;
    rerender(<PubchiSettings />);
    expect(preferences.queryByText('Approve access in Pubky Ring first.')).not.toBeInTheDocument();
    expect(preferences.getByRole('switch', { name: 'Daily catch-up' })).toBeEnabled();
  });

  it('asks the user to stay while the recovery words are not shown yet', () => {
    hookState.creating = true;
    render(<PubchiSettings />);
    expect(screen.getByTestId('pubchi-create-progress')).toHaveTextContent(
      'Stay on this page. The recovery words open here as soon as your Pubchi is ready.',
    );
  });

  it('does not offer to remove the Pubchi that is being created', () => {
    hookState.creating = true;
    hookState.binding = { bot: PUBCHI.bot } as never;
    const { rerender } = render(<PubchiSettings />);
    expect(screen.queryByTestId('pubchi-remove-bot')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-not-enrolled')).not.toBeInTheDocument();

    hookState.creating = false;
    rerender(<PubchiSettings />);
    expect(screen.getByTestId('pubchi-remove-bot')).toBeInTheDocument();
  });

  it.each([
    { name: 'its own Pubchi', state: { pubchi: PUBCHI } },
    { name: 'a shared one from the beta', state: { binding: { bot: PUBCHI.bot } } },
  ])('removes $name, the one the user was asked about', async ({ state }) => {
    Object.assign(hookState, state);
    render(<PubchiSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Pubchi' }));
    fireEvent.click(screen.getByTestId('pubchi-remove-confirm'));

    await waitFor(() => expect(screen.queryByTestId('pubchi-remove-dialog')).not.toBeInTheDocument());
    expect(hookState.remove).toHaveBeenCalledExactlyOnceWith(PUBCHI.bot);
  });

  it('withdraws the question when another tab replaces the Pubchi it was about', async () => {
    hookState.pubchi = PUBCHI;
    const { rerender } = render(<PubchiSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Pubchi' }));
    expect(screen.getByTestId('pubchi-remove-dialog')).toBeInTheDocument();

    hookState.pubchi = { ...PUBCHI, bot: 'e'.repeat(52) };
    rerender(<PubchiSettings />);

    await waitFor(() => expect(screen.queryByTestId('pubchi-remove-dialog')).not.toBeInTheDocument());
    expect(hookState.remove).not.toHaveBeenCalled();

    // A failed reading can hide a Pubchi for a while. The old question must not come back with it.
    hookState.pubchi = PUBCHI;
    rerender(<PubchiSettings />);
    expect(screen.queryByTestId('pubchi-remove-dialog')).not.toBeInTheDocument();
  });

  it('reads the browsers again on focus and can bring the user back without a page load', () => {
    render(<PubchiSettings />);
    const [options] = hookOptions.mock.lastCall as [{ browsers: boolean; returnToSettings: () => void }];
    expect(options.browsers).toBe(true);
    options.returnToSettings();
    expect(push).toHaveBeenCalledExactlyOnceWith('/settings/pubchi');
  });

  it('offers to set up a browser that is not ready, but not while a new Pubchi is being finished', () => {
    hookState.pubchi = PUBCHI;
    hookState.browserReady = false;
    hookState.creating = true;
    const { rerender } = render(<PubchiSettings />);
    expect(screen.queryByTestId('pubchi-browser-not-set-up')).not.toBeInTheDocument();

    hookState.creating = false;
    rerender(<PubchiSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Set up this browser' }));
    expect(hookState.setUpBrowser).toHaveBeenCalledOnce();

    hookState.browserReady = true;
    rerender(<PubchiSettings />);
    expect(screen.queryByTestId('pubchi-browser-not-set-up')).not.toBeInTheDocument();
  });

  it('names the saved model on the card', () => {
    hookState.pubchi = PUBCHI;
    hookState.config = {
      display_name: 'Pubchi',
      tier: 'read-only',
      brain: { execution: 'synonym-hosted', model_id: 'kimi-k3.1-pro' },
    };
    render(<PubchiSettings />);
    expect(within(screen.getByTestId('pubchi-profile-card')).getByText('Kimi K3.1 Pro')).toBeInTheDocument();
  });

  it('scrolls to the section in the address once it exists', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.history.replaceState(null, '', '#tier');
    hookState.pubchi = PUBCHI;
    hookState.loadState = 'loading';
    const { container, rerender } = render(<PubchiSettings />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    hookState.loadState = 'ready';
    rerender(<PubchiSettings />);
    expect(scrollIntoView.mock.contexts).toEqual([container.querySelector('#tier')]);
    for (const anchor of ['rename', 'tier', 'brain', 'preferences', 'devices']) {
      expect(container.querySelector(`#${anchor}`)).toBeInTheDocument();
    }
    window.history.replaceState(null, '', window.location.pathname);
  });
});
