import { useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enrollPubchiFormDefaults,
  type PubchiLoadState,
  type PubchiSyncStatus,
} from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { PUBCHI_SETTINGS_SURFACE, PubchiSettings } from '@/templates/Settings/Pubchi/Pubchi';
import { matchVrtElementScreenshot, renderForVRT } from '@/test-utils/vrt';
import { VRT_FROZEN_NOW_MS } from '@/test-utils/vrt.clock';
import { VRT_VIEWPORT_DESKTOP, VRT_VIEWPORT_MOBILE } from '@/test-utils/vrt.viewports';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const BOT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const THIS_SIGNER = 'ybndrfg8ejkmcpqxot1uwisza345h769ybndrfg8ejkmcpqxot1u';
const OTHER_SIGNER = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';

const enrollment = {
  backupForm: { control: {} },
  submit: vi.fn(),
  remove: vi.fn(),
  setUpBrowser: vi.fn(),
  finishRevoking: vi.fn(),
  revokeDevice: vi.fn(),
  revokeAllDevices: vi.fn(),
  reapprove: vi.fn(),
  needsReapproval: false,
  binding: undefined as
    | {
        schema: 'pubchi-owner-binding';
        version: 1;
        owner: string;
        bot: string;
        status: 'active';
        created_at: number;
        updated_at: number;
      }
    | undefined,
  pubchi: undefined as
    | {
        bot: string;
        displayName: string;
        createdAt: number;
        backupConfirmedAt: number | null;
        verified: boolean;
      }
    | undefined,
  config: null as {
    display_name: string;
    tier: 'read-only' | 'assisted' | 'autonomous';
    brain: {
      execution: 'synonym-hosted';
      provider_id: 'moonshot';
      model_id: string;
      endpoint: null;
      adapter: 'vercel-ai';
      send_public_graph_context: boolean;
      send_public_web_context: boolean;
    };
  } | null,
  saveConfig: vi.fn(),
  saveContext: vi.fn(),
  context: null,
  contextEditable: true,
  contextState: 'ready' as PubchiLoadState,
  creating: false,
  backupOpen: false,
  backupPositions: [],
  backupController: { words: () => [] },
  pendingRevocations: [] as string[],
  deviceListingHadFailures: false,
  browserReady: true,
  devices: [] as Array<{
    owner: string;
    signer: string;
    bot: string;
    purposes: Array<'ask' | 'who-tagged-me' | 'build-feed'>;
    created_at: number;
    expires_at: number;
    schema: 'pubchi-device-delegation';
    signature: string;
    version: 1;
  }>,
  currentSigner: THIS_SIGNER as string | undefined,
  loading: false,
  loadState: 'ready' as PubchiLoadState,
  retryLoad: vi.fn(),
  syncStatus: 'idle' as PubchiSyncStatus,
  retrySync: vi.fn(),
  enabled: true,
};

vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => {
    const form = useForm({ defaultValues: enrollPubchiFormDefaults });
    return { ...enrollment, form };
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: () => true,
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    commitUpdatePubchiConfig: vi.fn().mockResolvedValue(null),
  },
}));

function bindWithDevices() {
  enrollment.needsReapproval = false;
  enrollment.binding = {
    schema: 'pubchi-owner-binding',
    version: 1,
    owner: OWNER,
    bot: BOT,
    status: 'active',
    created_at: Math.floor(VRT_FROZEN_NOW_MS / 1000) - 86_400,
    updated_at: Math.floor(VRT_FROZEN_NOW_MS / 1000),
  };
  enrollment.devices = [
    {
      owner: OWNER,
      signer: THIS_SIGNER,
      bot: BOT,
      purposes: ['ask', 'who-tagged-me', 'build-feed'],
      created_at: Math.floor(VRT_FROZEN_NOW_MS / 1000) - 86_400,
      expires_at: Math.floor(VRT_FROZEN_NOW_MS / 1000) + 30 * 86_400,
      schema: 'pubchi-device-delegation',
      signature: 'a'.repeat(128),
      version: 1,
    },
    {
      owner: OWNER,
      signer: OTHER_SIGNER,
      bot: BOT,
      purposes: ['ask'],
      created_at: Math.floor(VRT_FROZEN_NOW_MS / 1000) - 2 * 86_400,
      expires_at: Math.floor(VRT_FROZEN_NOW_MS / 1000) + 20 * 86_400,
      schema: 'pubchi-device-delegation',
      signature: 'b'.repeat(128),
      version: 1,
    },
  ];
  enrollment.currentSigner = THIS_SIGNER;
}

function botWithPanels() {
  enrollment.binding = undefined;
  enrollment.pubchi = {
    bot: BOT,
    displayName: 'Pubchi',
    createdAt: Math.floor(VRT_FROZEN_NOW_MS / 1000) - 86_400,
    backupConfirmedAt: Math.floor(VRT_FROZEN_NOW_MS / 1000),
    verified: true,
  };
  enrollment.config = {
    display_name: 'Pubchi',
    tier: 'assisted',
    brain: {
      adapter: 'vercel-ai',
      execution: 'synonym-hosted',
      provider_id: 'moonshot',
      model_id: 'kimi-k3.1-pro',
      endpoint: null,
      send_public_graph_context: true,
      send_public_web_context: true,
    },
  };
  enrollment.devices = [];
}

describe('PubchiSettings — visual regression', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Quiet hours are shown in the time zone of the machine that takes the picture.
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, timeZone: 'UTC' });
    enrollment.needsReapproval = false;
    enrollment.binding = undefined;
    enrollment.pubchi = undefined;
    enrollment.config = null;
    enrollment.devices = [];
    enrollment.currentSigner = THIS_SIGNER;
    enrollment.loading = false;
    enrollment.loadState = 'ready';
    enrollment.syncStatus = 'idle';
    enrollment.enabled = true;
  });
  it('guards the production surface marker', async () => {
    bindWithDevices();
    const screen = await renderForVRT(<PubchiSettings />, { viewport: VRT_VIEWPORT_DESKTOP });
    const surface = screen.getByTestId(PUBCHI_SETTINGS_SURFACE);
    await expect.element(surface).toHaveAttribute('data-surface', PUBCHI_SETTINGS_SURFACE);
    await expect.element(screen.getByTestId('pubchi-device-signers')).toBeVisible();
  });

  it('captures the production settings surface with live device signers', async () => {
    bindWithDevices();
    const screen = await renderForVRT(<PubchiSettings />, { viewport: VRT_VIEWPORT_DESKTOP });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_SETTINGS_SURFACE), 'pubchi-settings-desktop');
  });

  it('captures the no-bot production settings surface', async () => {
    enrollment.binding = undefined;
    enrollment.pubchi = undefined;
    enrollment.config = null;
    enrollment.devices = [];
    enrollment.currentSigner = undefined;
    const screen = await renderForVRT(<PubchiSettings />, { viewport: VRT_VIEWPORT_DESKTOP });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_SETTINGS_SURFACE), 'pubchi-settings-no-bot-desktop');
  });

  it('captures the bot production settings surface with panels', async () => {
    botWithPanels();
    const screen = await renderForVRT(<PubchiSettings />, { viewport: VRT_VIEWPORT_DESKTOP });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_SETTINGS_SURFACE), 'pubchi-settings-bot-panels-desktop');
  });

  for (const [viewportName, viewport] of [
    ['desktop', VRT_VIEWPORT_DESKTOP],
    ['mobile', VRT_VIEWPORT_MOBILE],
  ] as const) {
    it.each(['error', 'rate-limited'] as const)(
      `captures sync %s feedback on the ${viewportName} settings surface`,
      async (syncStatus) => {
        enrollment.binding = undefined;
        enrollment.pubchi = undefined;
        enrollment.config = null;
        enrollment.devices = [];
        enrollment.currentSigner = undefined;
        enrollment.needsReapproval = false;
        enrollment.syncStatus = syncStatus;
        const screen = await renderForVRT(<PubchiSettings />, { viewport });
        await expect.element(screen.getByRole('status')).toBeVisible();
        await matchVrtElementScreenshot(
          screen.getByTestId(PUBCHI_SETTINGS_SURFACE),
          `pubchi-settings-sync-${syncStatus}-${viewportName}`,
        );
      },
    );
  }

  it('fits a phone with every section, a long key and the technical details open', async () => {
    botWithPanels();
    const { pubchi, config } = enrollment;
    bindWithDevices();
    Object.assign(enrollment, { pubchi, config, needsReapproval: true });
    const phone = VRT_VIEWPORT_MOBILE;
    const screen = await renderForVRT(
      <div className="px-4">
        <PubchiSettings />
      </div>,
      { viewport: phone },
    );
    await screen.getByText('Technical details').click();
    await expect.element(screen.getByText(/also need the bot/)).toBeVisible();

    const surface = screen.getByTestId(PUBCHI_SETTINGS_SURFACE).element();
    const limit = surface.getBoundingClientRect().right;
    const tooWide = [...surface.querySelectorAll('*')].filter((node) => node.getBoundingClientRect().right > limit + 1);
    expect(limit).toBeLessThanOrEqual(phone.width);
    expect(tooWide).toEqual([]);
  });

  it('captures Ring re-approval on the production settings surface', async () => {
    botWithPanels();
    bindWithDevices();
    enrollment.needsReapproval = true;
    const screen = await renderForVRT(<PubchiSettings />, { viewport: VRT_VIEWPORT_DESKTOP });
    await expect.element(screen.getByTestId('pubchi-degraded-session')).toBeVisible();
    await expect
      .element(screen.getByTestId('pubchi-degraded-session').getByRole('button', { name: 'Approve in Pubky Ring' }))
      .toBeVisible();
    for (const surface of ['pubchi-profile-card', 'pubchi-tier-panel', 'pubchi-brain-panel', 'pubchi-device-signers']) {
      await expect.element(screen.getByTestId(surface)).toBeInTheDocument();
    }
    await expect.element(screen.getByRole('radio', { name: 'Assisted', exact: true })).toBeDisabled();
    await expect.element(screen.getByRole('radio', { name: 'My own endpoint', exact: true })).toBeDisabled();
    await expect.element(screen.getByRole('button', { name: 'Revoke all', exact: true })).toBeDisabled();
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_SETTINGS_SURFACE), 'pubchi-settings-reapprove-desktop');
  });
});
