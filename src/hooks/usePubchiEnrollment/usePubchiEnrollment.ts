'use client';

import { useEffect, useRef, useState } from 'react';
import type { Session } from '@synonymdev/pubky';
import type { LoadedPubchi } from '@/application/pubchi/pubchi.types';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import {
  PUBCHI_SYNC_DEBOUNCE_MS,
  PUBCHI_SYNC_MAX_AGE_MS,
  subscribeToPubchiSync,
} from '@/controllers/pubchi/pubchi-sync';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import { useLocalizedForm } from '@/i18n/useLocalizedFormResolver';
import { AppError } from '@/libs/error/error';
import { BotPhraseRevealController } from '@/libs/pubchi/bot-phrase-reveal';
import { capabilitiesCoverPubchi, PUBCHI_PRIVATE_DIRECTORY, sessionCovers } from '@/libs/pubchi/capabilities';
import { isPubchiEnabled } from '@/libs/pubchi/flags';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import type { Pubky } from '@/models/models.types';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import {
  type BackupConfirmationData,
  backupConfirmationDefaults,
  backupConfirmationSchema,
  ENROLL_FORM_FIELDS,
  type EnrollPubchiFormData,
  enrollPubchiFormDefaults,
  enrollPubchiFormSchema,
  type PubchiBrowserState,
  type PubchiLoadState,
  type PubchiSyncStatus,
  RECOVERY_PHRASE_TTL_MINUTES,
} from './usePubchiEnrollment.types';
import {
  loadPubchiSnapshot,
  type PubchiSnapshot,
  readBrowserState,
  readPubchiSnapshot,
} from './usePubchiEnrollment.utils';

const PUBCHI_SYNC_RELOAD_LIMIT = 5;
const PUBCHI_SYNC_RELOAD_WINDOW_MS = 60_000;

const EMPTY_BROWSER_STATE: PubchiBrowserState = {
  binding: undefined,
  devices: [],
  deviceListingHadFailures: false,
  pendingRevocations: [],
  currentSigner: undefined,
  browserReady: false,
};

const isCurrentOwner = (owner: Pubky | null) => useAuthStore.getState().currentUserPubky === owner;

export function usePubchiEnrollment() {
  const t = useAsyncTranslations('usePubchiEnrollment');
  const enabled = isPubchiEnabled();
  const owner = useAuthStore((state) => state.currentUserPubky);
  // The SDK builds a new array on every read, so it must not be selected from the store directly.
  const session = useAuthStore((state) => state.session);
  const capabilities = session?.info?.capabilities ?? [];
  const generation = useAuthStore((state) => state.generation);
  const storedPubchi = usePubchiStore((state) => state.pubchi);
  const storedConfig = usePubchiStore((state) => state.config);
  const storedContext = usePubchiStore((state) => state.context);
  const storedOwner = usePubchiStore((state) => state.ownerPubky);
  const ownsStore = owner !== null && storedOwner === owner;

  const [browser, setBrowser] = useState(EMPTY_BROWSER_STATE);
  const [load, setLoad] = useState<{ owner: Pubky | null; state: PubchiLoadState; contextLoaded: boolean }>({
    owner: null,
    state: 'loading',
    contextLoaded: false,
  });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  // The recovery phrase lives only in memory, from creation until it is confirmed, dismissed or timed out.
  const [backupAvailable, setBackupAvailable] = useState(false);
  const [backupPositions, setBackupPositions] = useState<number[]>([]);
  const [backupController] = useState(() => new BotPhraseRevealController());
  const phraseTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const approvalCancelRef = useRef<(() => void) | null>(null);
  const approvalFlowRef = useRef<Promise<boolean> | null>(null);
  const approvalGenerationRef = useRef(0);
  const [syncState, setSyncState] = useState<{ owner: Pubky | null; generation: string; status: PubchiSyncStatus }>({
    owner,
    generation,
    status: 'idle',
  });
  const retrySyncRef = useRef<(() => void) | null>(null);
  const browserLoadedForRef = useRef<Pubky | null>(null);
  const reloadTimestampsByOwnerRef = useRef(new Map<Pubky, number[]>());

  const nothingToLoad = !enabled || !owner;
  const loadState: PubchiLoadState = nothingToLoad ? 'ready' : load.owner === owner ? load.state : 'loading';
  const contextState: PubchiLoadState =
    loadState === 'ready' && !nothingToLoad && !load.contextLoaded ? 'error' : loadState;

  const cancelReapproval = () => {
    approvalGenerationRef.current += 1;
    approvalCancelRef.current?.();
    approvalCancelRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelReapproval();
      backupController.clear();
      if (phraseTimerRef.current) clearTimeout(phraseTimerRef.current);
    };
  }, [backupController]);

  const form = useLocalizedForm<EnrollPubchiFormData>(enrollPubchiFormSchema, {
    defaultValues: enrollPubchiFormDefaults,
  });
  const backupForm = useLocalizedForm<BackupConfirmationData>(backupConfirmationSchema, {
    defaultValues: backupConfirmationDefaults,
  });

  /** The store keeps its private text when the snapshot could not read it. */
  const applySnapshot = (ownerAtStart: Pubky, snapshot: PubchiSnapshot): void => {
    const { pubchi, config, context } = snapshot;
    const store = usePubchiStore.getState();
    store.setPubchi(pubchi && config ? { ...pubchi, displayName: config.display_name } : pubchi, ownerAtStart);
    store.setConfig(config, ownerAtStart);
    if (context !== undefined) store.setContext(context, ownerAtStart);
    if (snapshot.browser) {
      setBrowser(snapshot.browser);
      browserLoadedForRef.current = ownerAtStart;
    }
    setLoad((current) => ({
      owner: ownerAtStart,
      state: 'ready',
      contextLoaded: context !== undefined || (current.owner === ownerAtStart && current.contextLoaded),
    }));
  };

  useEffect(() => {
    if (!enabled) return;
    setBrowser(EMPTY_BROWSER_STATE);
    browserLoadedForRef.current = null;
    if (!owner) {
      usePubchiStore.getState().clear();
      return;
    }
    let disposed = false;
    setLoad({ owner, state: 'loading', contextLoaded: false });
    loadPubchiSnapshot(owner, { scope: 'setup' }).then(
      (snapshot) => {
        if (disposed || !snapshot || !isCurrentOwner(owner)) return;
        applySnapshot(owner, snapshot);
        if (snapshot.deviceSetupFailed) {
          toast({ variant: 'error', title: t('couldNotSetUpBrowser'), dismissButton: true });
        }
        if (snapshot.context === undefined) {
          toast({ variant: 'error', title: t('couldNotLoadContext'), dismissButton: true });
        }
      },
      () => {
        if (disposed || !isCurrentOwner(owner)) return;
        // The store keeps what it has: an open panel and its conversation must survive a dropped connection.
        setLoad({ owner, state: 'error', contextLoaded: false });
        toast({ variant: 'error', title: t('couldNotLoad'), dismissButton: true });
      },
    );
    return () => {
      disposed = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` reads the current language when it is called; a new one must not load again
  }, [enabled, owner, loadAttempt]);

  useEffect(() => {
    if (!owner) return;

    let disposed = false;
    const isCurrent = () => !disposed && isCurrentOwner(owner) && useAuthStore.getState().generation === generation;
    const updateSyncStatus = (status: PubchiSyncStatus) => {
      if (isCurrent()) setSyncState({ owner, generation, status });
    };
    updateSyncStatus('idle');
    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    let rateLimitTimer: ReturnType<typeof setTimeout> | undefined;
    let reloadInFlight = false;
    let reloadPending = false;
    let changedAt = 0;
    let browsersChanged = false;
    const reloadTimestamps = reloadTimestampsByOwnerRef.current.get(owner) ?? [];
    reloadTimestampsByOwnerRef.current.set(owner, reloadTimestamps);
    const reload = async (): Promise<void> => {
      if (!isCurrent()) return;
      if (reloadInFlight) {
        reloadPending = true;
        return;
      }
      const now = Date.now();
      while (reloadTimestamps[0] !== undefined && now - reloadTimestamps[0] >= PUBCHI_SYNC_RELOAD_WINDOW_MS) {
        reloadTimestamps.shift();
      }
      if (reloadTimestamps.length >= PUBCHI_SYNC_RELOAD_LIMIT) {
        reloadPending = true;
        updateSyncStatus('rate-limited');
        if (!rateLimitTimer) {
          rateLimitTimer = setTimeout(
            () => {
              rateLimitTimer = undefined;
              scheduleReload();
            },
            PUBCHI_SYNC_RELOAD_WINDOW_MS - (now - reloadTimestamps[0]!),
          );
        }
        return;
      }
      reloadPending = false;
      reloadInFlight = true;
      updateSyncStatus('syncing');
      reloadTimestamps.push(now);
      usePubchiStore.getState().recordSyncReload();
      try {
        const scope = browsersChanged || browserLoadedForRef.current !== owner ? 'everything' : 'documents';
        browsersChanged = false;
        const snapshot = await loadPubchiSnapshot(owner, { scope, changedAt });
        if (!snapshot || !isCurrent()) return;
        applySnapshot(owner, snapshot);
        updateSyncStatus(snapshot.context === undefined ? 'error' : 'idle');
      } catch {
        browsersChanged = true;
        updateSyncStatus('error');
      } finally {
        reloadInFlight = false;
        if (reloadPending && isCurrent()) {
          reloadPending = false;
          scheduleReload();
        }
      }
    };
    const scheduleReload = (withBrowsers = false) => {
      if (!isCurrent()) return;
      changedAt = Date.now();
      browsersChanged ||= withBrowsers;
      if (rateLimitTimer) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        reloadTimer = undefined;
        void reload();
      }, PUBCHI_SYNC_DEBOUNCE_MS);
    };
    const retrySync = () => scheduleReload(true);
    retrySyncRef.current = retrySync;
    const unsubscribe = subscribeToPubchiSync((message) => {
      if (!isCurrent() || message.owner !== owner) return;
      if (message.kind === 'signed-out') {
        updateSyncStatus('idle');
        usePubchiStore.getState().clear();
        return;
      }
      scheduleReload(message.kind !== 'config-saved');
    });
    const refreshIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      const lastUpdatedAt = usePubchiStore.getState().lastUpdatedAt;
      if (lastUpdatedAt === null || Date.now() - lastUpdatedAt > PUBCHI_SYNC_MAX_AGE_MS) scheduleReload();
    };
    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
    return () => {
      disposed = true;
      if (retrySyncRef.current === retrySync) retrySyncRef.current = null;
      unsubscribe();
      if (reloadTimer) clearTimeout(reloadTimer);
      if (rateLimitTimer) clearTimeout(rateLimitTimer);
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.removeEventListener('focus', refreshIfStale);
    };
  }, [owner, generation]);

  /** Reads everything again without hiding the page, so text the user is typing stays. */
  const refresh = async (ownerAtStart: Pubky, created?: LoadedPubchi): Promise<boolean> => {
    try {
      const snapshot = await readPubchiSnapshot(ownerAtStart, { scope: 'setup', created });
      if (snapshot) applySnapshot(ownerAtStart, snapshot);
      return snapshot !== undefined;
    } catch {
      setSyncState({ owner: ownerAtStart, generation: useAuthStore.getState().generation, status: 'error' });
      return false;
    }
  };

  const refreshBrowser = async (ownerAtStart: Pubky, known?: Pick<PubchiBrowserState, 'browserReady'>) => {
    const next = { ...(await readBrowserState()), ...known };
    if (isCurrentOwner(ownerAtStart)) setBrowser((current) => ({ ...current, ...next }));
    return next;
  };

  const saveConfig = async (partial: Partial<PubchiConfigV1>): Promise<boolean> => {
    setLoading(true);
    try {
      await PubchiController.savePubchiConfig(partial);
      toast({ variant: 'default', title: t('settingsSaved'), dismissButton: true });
      return true;
    } catch {
      toast({ variant: 'error', title: t('couldNotSaveSettings'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const saveContext = async (partial: Pick<PubchiOwnerContextV1, 'about' | 'instructions'>): Promise<boolean> => {
    setLoading(true);
    try {
      await PubchiController.savePubchiContext(partial);
      toast({ variant: 'default', title: t('contextSaved'), dismissButton: true });
      return true;
    } catch {
      toast({ variant: 'error', title: t('couldNotSaveContext'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createPubchi = async (ownerAtStart: Pubky, displayName: string): Promise<boolean> => {
    let created: Awaited<ReturnType<typeof PubchiController.createPubchi>>;
    try {
      created = await PubchiController.createPubchi({ displayName });
    } catch (error) {
      if (!isCurrentOwner(ownerAtStart)) return false;
      if (error instanceof AppError && error.message === 'PUBCHI_ALREADY_EXISTS') {
        if (await refresh(ownerAtStart)) toast({ variant: 'info', title: t('alreadyExists'), dismissButton: true });
        else toast({ variant: 'error', title: t('couldNotLoad'), dismissButton: true });
      } else {
        toast({ variant: 'error', title: t('couldNotCreate'), dismissButton: true });
      }
      return false;
    }
    if (!isCurrentOwner(ownerAtStart)) return false;

    // The bot exists now, and its words exist only here. Show them before anything else can fail.
    const { phrase, browserReady: _browserReady, ...pubchi } = created;
    keepPhrase(phrase);
    usePubchiStore.getState().setPubchi(pubchi, ownerAtStart);
    form.reset(enrollPubchiFormDefaults);
    openBackup();
    toast({ variant: 'default', title: t('created'), dismissButton: true });
    setLoading(false);
    await refresh(ownerAtStart, pubchi);
    return true;
  };

  const submit = async (): Promise<boolean> => {
    let ok = false;
    await form.handleSubmit(
      async (values) => {
        if (!owner || !isCurrentOwner(owner)) return;
        setLoading(true);
        setCreating(true);
        try {
          ok = await createPubchi(owner, values[ENROLL_FORM_FIELDS.DISPLAY_NAME]);
        } finally {
          setCreating(false);
          setLoading(false);
        }
      },
      () => {
        document.getElementById(ENROLL_FORM_FIELDS.DISPLAY_NAME)?.focus();
      },
    )();
    return ok;
  };

  const remove = async (): Promise<boolean> => {
    if (!owner || !isCurrentOwner(owner)) return false;
    setLoading(true);
    try {
      await PubchiController.commitDeleteBinding({ bot: browser.binding?.bot });
      if (!isCurrentOwner(owner)) return false;
      usePubchiStore.getState().clear();
      setBrowser(EMPTY_BROWSER_STATE);
      forgetPhrase();
      toast({ variant: 'default', title: t('removed'), dismissButton: true });
      return true;
    } catch {
      toast({ variant: 'error', title: t('couldNotRemove'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const keepPhrase = (phrase: string): void => {
    backupController.set(phrase);
    setBackupAvailable(true);
    if (phraseTimerRef.current) clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = setTimeout(
      () => {
        forgetPhrase();
        toast({
          variant: 'warning',
          title: t('wordsCleared', { minutes: RECOVERY_PHRASE_TTL_MINUTES }),
          dismissButton: true,
        });
      },
      RECOVERY_PHRASE_TTL_MINUTES * 60 * 1000,
    );
  };

  const forgetPhrase = (): void => {
    if (phraseTimerRef.current) clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = undefined;
    backupController.clear();
    backupForm.reset(backupConfirmationDefaults);
    setBackupAvailable(false);
    setBackupOpen(false);
  };

  const openBackup = (): void => {
    if (!backupController.reveal()) {
      toast({ variant: 'warning', title: t('wordsUnavailable'), dismissButton: true });
      return;
    }
    setBackupPositions(randomWordPositions());
    backupForm.reset(backupConfirmationDefaults);
    setBackupOpen(true);
  };

  /** Hides the words but keeps them in memory, so "Not now" does not throw away the only copy. */
  const closeBackup = (): void => {
    backupForm.reset(backupConfirmationDefaults);
    backupController.hide();
    setBackupOpen(false);
  };

  const confirmBackup = async (): Promise<boolean> => {
    let ok = false;
    await backupForm.handleSubmit(async (values) => {
      const phrase = backupController.phraseForConfirmation();
      if (!phrase || !owner || !isCurrentOwner(owner)) return;
      setLoading(true);
      try {
        const entered = [values.wordOne, values.wordTwo, values.wordThree];
        const next = await PubchiController.confirmBackup({
          phrase,
          confirmations: backupPositions.map((position, index) => ({ position, word: entered[index] ?? '' })),
        });
        if (isCurrentOwner(owner)) usePubchiStore.getState().setPubchi(next, owner);
        forgetPhrase();
        toast({ variant: 'default', title: t('backupConfirmed'), dismissButton: true });
        ok = true;
      } catch (error) {
        backupForm.reset(backupConfirmationDefaults);
        const isMismatch =
          error instanceof AppError && (error.message === 'SIGNATURE_INVALID' || error.message === 'BOT_MISMATCH');
        const locked = isMismatch && backupController.recordMismatch();
        if (locked) {
          forgetPhrase();
          toast({ variant: 'warning', title: t('tooManyMismatches'), dismissButton: true });
        } else if (isMismatch) {
          toast({ variant: 'error', title: t('wordsDidNotMatch'), dismissButton: true });
        } else {
          toast({ variant: 'error', title: t('couldNotCheckWords'), dismissButton: true });
        }
      } finally {
        setLoading(false);
      }
    })();
    return ok;
  };

  const revokeDevice = async (signer: string): Promise<boolean> => {
    if (!owner) return false;
    setLoading(true);
    try {
      await PubchiController.revokeDevice(signer);
      await refreshBrowser(owner);
      return true;
    } catch {
      // The browser is already locked out here even when its homeserver record could not be deleted.
      setBrowser((current) => ({ ...current, pendingRevocations: PubchiController.getPendingRevocations() }));
      toast({ variant: 'error', title: t('couldNotRevoke'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const revokeAllDevices = async (): Promise<boolean> => {
    if (!owner) return false;
    setLoading(true);
    try {
      const result = await PubchiController.revokeAllDevices();
      const next = await refreshBrowser(owner);
      if (result.unlisted > 0 || result.failed.length > 0 || next.deviceListingHadFailures) {
        toast({ variant: 'warning', title: t('someStillActive'), dismissButton: true });
        return false;
      }
      toast({ variant: 'default', title: t('allRevoked'), dismissButton: true });
      return true;
    } catch {
      toast({ variant: 'error', title: t('couldNotRevokeAll'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  /** Registers this browser after it was revoked, or when the automatic setup failed. */
  const setUpBrowser = async (): Promise<boolean> => {
    if (!owner || !isCurrentOwner(owner)) return false;
    setLoading(true);
    let ready = false;
    try {
      ready = await PubchiController.setUpDevice();
      if (!isCurrentOwner(owner)) return false;
      if (ready) await refreshBrowser(owner, { browserReady: true });
    } catch {
      ready = false;
    } finally {
      setLoading(false);
    }
    if (!ready) toast({ variant: 'error', title: t('couldNotSetUpBrowser'), dismissButton: true });
    return ready;
  };

  const reapprove = async (approvedSession?: Session): Promise<boolean> => {
    if (approvalFlowRef.current) return approvalFlowRef.current;
    const approvalGeneration = approvalGenerationRef.current;
    const ownerAtStart = useAuthStore.getState().currentUserPubky;
    let flow!: Promise<boolean>;
    flow = Promise.resolve().then(async (): Promise<boolean> => {
      try {
        const approval = approvedSession
          ? { authorizationUrl: '', awaitApproval: Promise.resolve(approvedSession), cancelAuthFlow: () => {} }
          : await PubchiController.getCapabilityApprovalUrl();
        const { authorizationUrl, awaitApproval, cancelAuthFlow } = approval ?? {
          authorizationUrl: '',
          awaitApproval: Promise.resolve(undefined),
          cancelAuthFlow: () => {},
        };
        const isCurrentApproval = () =>
          approvalGenerationRef.current === approvalGeneration &&
          approvalFlowRef.current === flow &&
          isCurrentOwner(ownerAtStart);
        if (!ownerAtStart || !isCurrentApproval()) {
          cancelAuthFlow();
          return false;
        }
        approvalCancelRef.current = cancelAuthFlow;
        if (authorizationUrl) window.open(authorizationUrl, '_blank', 'noopener,noreferrer');
        try {
          const approved = await awaitApproval;
          if (!isCurrentApproval()) return false;
          if (approved) await PubchiController.adoptCapabilityApproval(approved);
          if (!isCurrentApproval()) return false;
          // Checks this browser without registering it again: it may be the one the user has just revoked.
          await refresh(ownerAtStart);
          return isCurrentApproval();
        } finally {
          cancelAuthFlow();
          if (approvalCancelRef.current === cancelAuthFlow) {
            approvalCancelRef.current = null;
          }
        }
      } catch {
        return false;
      } finally {
        if (approvalFlowRef.current === flow) approvalFlowRef.current = null;
      }
    });
    approvalFlowRef.current = flow;
    return flow;
  };

  return {
    ...browser,
    form,
    backupForm,
    submit,
    confirmBackup,
    openBackup,
    closeBackup,
    remove,
    revokeDevice,
    revokeAllDevices,
    setUpBrowser,
    pubchi: ownsStore ? storedPubchi : undefined,
    config: ownsStore ? storedConfig : null,
    context: ownsStore ? storedContext : null,
    contextEditable: sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY),
    contextState,
    saveContext,
    saveConfig,
    creating,
    backupOpen,
    backupAvailable,
    backupPositions,
    backupController,
    needsReapproval: !capabilitiesCoverPubchi(capabilities),
    reapprove,
    cancelReapproval,
    loading,
    loadState,
    enrollmentLoaded: loadState !== 'loading',
    retryLoad: () => setLoadAttempt((attempt) => attempt + 1),
    syncStatus: syncState.owner === owner && syncState.generation === generation ? syncState.status : 'idle',
    retrySync: () => retrySyncRef.current?.(),
    enabled,
  };
}

function randomWordPositions(): number[] {
  const positions = new Set<number>();
  while (positions.size < 3) {
    const value = new Uint32Array(1);
    crypto.getRandomValues(value);
    positions.add(value[0]! % 12);
    value.fill(0);
  }
  return [...positions].sort((a, b) => a - b);
}
