import type { LoadedPubchi } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import type { PubchiBrowserState } from './usePubchiEnrollment.types';

export type PubchiSnapshot = {
  pubchi: LoadedPubchi | undefined;
  config: PubchiConfigV1 | null;
  /** `undefined` when the private text could not be read. `null` when nothing is saved. */
  context: PubchiOwnerContextV1 | null | undefined;
  /** Left out when only the documents were read. */
  browser?: PubchiBrowserState;
  deviceSetupFailed: boolean;
};

/**
 * - `setup` also publishes this browser's permission when it is missing, which wakes the other tabs.
 * - `everything` reads the documents, the binding and the browsers.
 * - `documents` reads the bot, its config and the private text.
 */
export type PubchiReadScope = 'setup' | 'everything' | 'documents';

type ReadOptions = {
  scope: PubchiReadScope;
  /** Skips reading the bot right after it was created and verified. */
  created?: LoadedPubchi;
};

const inFlight = new Map<string, { startedAt: number; snapshot: Promise<PubchiSnapshot | undefined> }>();

/**
 * Settings and the panel can be open together, so both take the same load. A load that began before `changedAt`
 * may have read the old data, and is not reused.
 */
export function loadPubchiSnapshot(
  owner: Pubky,
  { scope, changedAt = 0 }: { scope: PubchiReadScope; changedAt?: number },
): Promise<PubchiSnapshot | undefined> {
  const key = `${owner}:${useAuthStore.getState().generation}:${scope}`;
  const running = inFlight.get(key);
  if (running && running.startedAt >= changedAt) return running.snapshot;
  const snapshot = readPubchiSnapshot(owner, { scope }).finally(() => {
    if (inFlight.get(key)?.snapshot === snapshot) inFlight.delete(key);
  });
  inFlight.set(key, { startedAt: Date.now(), snapshot });
  return snapshot;
}

/** Resolves to `undefined` when the account changed before the read finished. */
export async function readPubchiSnapshot(
  owner: Pubky,
  { scope, created }: ReadOptions,
): Promise<PubchiSnapshot | undefined> {
  const isCurrent = () => useAuthStore.getState().currentUserPubky === owner;

  const pubchi = created ?? (await PubchiController.loadPubchi());
  if (!isCurrent()) return undefined;

  let prepared = false;
  let deviceSetupFailed = false;
  if (scope === 'setup') {
    try {
      prepared = await PubchiController.ensureDeviceReady();
    } catch {
      deviceSetupFailed = true;
    }
    if (!isCurrent()) return undefined;
  }

  // Also finishes revocations that were waiting for a session with access.
  const binding = scope === 'documents' ? undefined : await PubchiController.reconcileActiveBinding();
  if (!isCurrent()) return undefined;

  const [browser, config, context] = await Promise.all([
    scope === 'documents' ? undefined : readBrowserState(),
    PubchiController.loadPubchiConfig(),
    PubchiController.loadPubchiContext().catch(() => undefined),
  ]);
  if (!isCurrent()) return undefined;

  return {
    pubchi,
    config,
    context,
    browser: browser && { ...browser, binding, browserReady: prepared || browser.browserReady },
    deviceSetupFailed,
  };
}

export async function readBrowserState(): Promise<Omit<PubchiBrowserState, 'binding'>> {
  const [devices, currentSigner] = await Promise.all([
    PubchiController.listDeviceKeys(),
    PubchiController.getCurrentDeviceSigner(),
  ]);
  const deviceListingHadFailures = PubchiController.hadDeviceListingFailures();
  return {
    devices,
    deviceListingHadFailures,
    pendingRevocations: PubchiController.getPendingRevocations(),
    currentSigner,
    // A list with gaps cannot prove that this browser is missing from it.
    browserReady:
      currentSigner !== undefined &&
      (deviceListingHadFailures || devices.some((device) => device.signer === currentSigner)),
  };
}
