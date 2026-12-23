import type { LoadedPubchi, OpenedPubchi } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import type { PubchiBrowserState } from './usePubchiEnrollment.types';

/**
 * - `failed`: the request did not succeed. What was read before still counts.
 * - `refused`: the session should have access, but the homeserver or the App said no.
 * - `withheld`: the session has no access, so nothing was asked. This is not a failure.
 */
type PubchiContextResult = 'read' | 'failed' | 'refused' | 'withheld';

export type PubchiSnapshot = {
  startedAt: number;
  /** The store's `saveRevision` when the read began. Under another number everything here can be old. */
  saveRevision: number;
  pubchi: LoadedPubchi | undefined;
  config: PubchiConfigV1 | null;
  /** `null` when nothing is saved. Known only when `contextResult` is `read`. */
  context: PubchiOwnerContextV1 | null | undefined;
  contextResult: PubchiContextResult;
  /** Left out when only the documents were read. */
  browser?: PubchiBrowserState;
  deviceSetupFailed: boolean;
};

/** Every read brings the bot, its config and the private text. */
type ReadOptions = {
  /** Also publishes this browser's permission when it is missing, which wakes the other tabs. */
  setup?: boolean;
  /** Also reads the binding and the list of browsers, for a page that shows them. */
  browsers: boolean;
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
  { setup = false, browsers, changedAt = 0 }: Omit<ReadOptions, 'created'> & { changedAt?: number },
): Promise<PubchiSnapshot | undefined> {
  const key = [owner, useAuthStore.getState().generation, setup, browsers].join(':');
  const running = inFlight.get(key);
  if (running && running.startedAt >= changedAt) return running.snapshot;
  const snapshot = readPubchiSnapshot(owner, { setup, browsers }).finally(() => {
    if (inFlight.get(key)?.snapshot === snapshot) inFlight.delete(key);
  });
  inFlight.set(key, { startedAt: Date.now(), snapshot });
  return snapshot;
}

/** Resolves to `undefined` when the account changed before the read finished. */
export async function readPubchiSnapshot(
  owner: Pubky,
  { setup = false, browsers, created }: ReadOptions,
): Promise<PubchiSnapshot | undefined> {
  const isCurrent = () => useAuthStore.getState().currentUserPubky === owner;
  const startedAt = Date.now();
  const { saveRevision } = usePubchiStore.getState();

  const opened = await openPubchi(setup, created);
  if (!isCurrent()) return undefined;
  const { pubchi, ready, setupError } = opened;

  // Also finishes revocations that were waiting for a session with access. Opening any Pubchi page does that.
  const hasRevocations = setup && PubchiController.getPendingRevocations().length > 0;
  const binding = browsers || hasRevocations ? await PubchiController.reconcileActiveBinding() : undefined;
  if (!isCurrent()) return undefined;

  const [browser, config, { context, contextResult }] = await Promise.all([
    browsers ? readBrowserState() : undefined,
    opened.config !== undefined ? opened.config : PubchiController.fetchPubchiConfig(),
    readContext(),
  ]);
  if (!isCurrent()) return undefined;

  return {
    startedAt,
    saveRevision,
    pubchi,
    config,
    context,
    contextResult,
    browser: browser && { ...browser, binding, browserReady: ready || browser.browserReady },
    deviceSetupFailed: setupError !== undefined,
  };
}

async function openPubchi(setup: boolean, created: LoadedPubchi | undefined): Promise<OpenedPubchi> {
  if (!setup) return { pubchi: await PubchiController.fetchPubchi(), ready: false };
  if (!created) return PubchiController.openPubchi();
  try {
    return { pubchi: created, ready: await PubchiController.ensureDeviceReady() };
  } catch (setupError) {
    return { pubchi: created, ready: false, setupError };
  }
}

/** The private text needs its own approval, which an ordinary sign-in does not have. */
export function canReadPrivateText(): boolean {
  return sessionCovers(useAuthStore.getState().session?.info?.capabilities ?? [], PUBCHI_PRIVATE_DIRECTORY);
}

async function readContext(): Promise<Pick<PubchiSnapshot, 'context' | 'contextResult'>> {
  const hasAccess = canReadPrivateText();
  try {
    const context = await PubchiController.fetchPubchiContext();
    if (context !== undefined) return { context, contextResult: 'read' };
    return { context, contextResult: hasAccess ? 'refused' : 'withheld' };
  } catch {
    return { context: undefined, contextResult: 'failed' };
  }
}

export async function readBrowserState(): Promise<Omit<PubchiBrowserState, 'binding'>> {
  const [devices, currentSigner] = await Promise.all([
    PubchiController.fetchDeviceKeys(),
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
