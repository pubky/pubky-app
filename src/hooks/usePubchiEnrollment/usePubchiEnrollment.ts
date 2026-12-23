'use client';

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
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
  type UsePubchiEnrollmentOptions,
} from './usePubchiEnrollment.types';
import {
  canReadPrivateText,
  loadPubchiSnapshot,
  type PubchiSnapshot,
  readBrowserState,
  readPubchiSnapshot,
} from './usePubchiEnrollment.utils';
import {
  dropWaitingWords,
  getCreatingOwner,
  getWaitingBot,
  isSettingsOpen,
  letWordsWait,
  setCreatingOwner,
  subscribeToCreation,
  takeWaitingWords,
  type WaitingWords,
} from './usePubchiEnrollment.words';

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

type PubchiLoad = {
  owner: Pubky | null;
  state: PubchiLoadState;
  /** Whether the private text is known. The fields can be edited only when it is. */
  context: 'unread' | 'loaded' | 'failed';
  /** Something was saved during the first read, so a reload has to finish it. */
  overtaken?: boolean;
};

const isCurrentOwner = (owner: Pubky | null) => useAuthStore.getState().currentUserPubky === owner;

const phraseExpiry = () => Date.now() + RECOVERY_PHRASE_TTL_MINUTES * 60 * 1000;

const minutesUntil = (expiresAt: number) => Math.max(1, Math.ceil((expiresAt - Date.now()) / 60_000));

/** Nobody writes twelve words down in this time, so a page that goes away this soon has not shown them. */
const WORDS_UNREAD_MS = 5_000;

const subscribeToNothing = () => () => undefined;
const getNothing = () => undefined;

export function usePubchiEnrollment({ browsers = false, returnToSettings }: UsePubchiEnrollmentOptions = {}) {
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
  const contextEditable = sessionCovers(capabilities, PUBCHI_PRIVATE_DIRECTORY);

  const [browser, setBrowser] = useState(EMPTY_BROWSER_STATE);
  const [load, setLoad] = useState<PubchiLoad>({ owner: null, state: 'loading', context: 'unread' });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const canShowWords = returnToSettings !== undefined;
  // A creation outlives the page that started it, so Settings also follows one it finds running or finished.
  const creatingOwner = useSyncExternalStore(
    canShowWords ? subscribeToCreation : subscribeToNothing,
    getCreatingOwner,
    getNothing,
  );
  const waitingBot = useSyncExternalStore(
    canShowWords ? subscribeToCreation : subscribeToNothing,
    getWaitingBot,
    getNothing,
  );
  const [backupOpen, setBackupOpen] = useState(false);
  // The recovery phrase lives only in memory, from creation until it is confirmed, dismissed or timed out.
  const [backupBot, setBackupBot] = useState<string>();
  const [backupPositions, setBackupPositions] = useState<number[]>([]);
  const [backupMinutesLeft, setBackupMinutesLeft] = useState(RECOVERY_PHRASE_TTL_MINUTES);
  const [backupController] = useState(() => new BotPhraseRevealController());
  const phraseTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const phraseExpiresAtRef = useRef(0);
  const phraseBotRef = useRef('');
  const wordsOpenedAtRef = useRef(0);
  const mountedRef = useRef(false);
  const approvalCancelRef = useRef<(() => void) | null>(null);
  const approvalFlowRef = useRef<Promise<boolean> | null>(null);
  const approvalGenerationRef = useRef(0);
  const [syncState, setSyncState] = useState<{ owner: Pubky | null; generation: string; status: PubchiSyncStatus }>({
    owner,
    generation,
    status: 'idle',
  });
  const retrySyncRef = useRef<(() => void) | null>(null);
  const repeatReadRef = useRef<(() => void) | null>(null);
  const browserLoadedForRef = useRef<Pubky | null>(null);
  const browserChangedAtRef = useRef(0);
  const reloadTimestampsByOwnerRef = useRef(new Map<Pubky, number[]>());

  const nothingToLoad = !enabled || !owner;
  const loadState: PubchiLoadState = nothingToLoad ? 'ready' : load.owner === owner ? load.state : 'loading';
  const contextUnread = loadState === 'ready' && !nothingToLoad && load.context === 'unread' && contextEditable;
  const contextState: PubchiLoadState =
    loadState !== 'ready' || nothingToLoad
      ? loadState
      : load.context === 'failed'
        ? 'error'
        : contextUnread
          ? 'loading'
          : 'ready';

  const cancelReapproval = () => {
    approvalGenerationRef.current += 1;
    approvalCancelRef.current?.();
    approvalCancelRef.current = null;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelReapproval();
    };
  }, []);

  const form = useLocalizedForm<EnrollPubchiFormData>(enrollPubchiFormSchema, {
    defaultValues: enrollPubchiFormDefaults,
  });
  const backupForm = useLocalizedForm<BackupConfirmationData>(backupConfirmationSchema, {
    defaultValues: backupConfirmationDefaults,
  });

  const sayWordsCleared = () =>
    toast({
      variant: 'warning',
      title: t('wordsCleared', { minutes: RECOVERY_PHRASE_TTL_MINUTES }),
      dismissButton: true,
    });

  const forgetPhrase = (): void => {
    if (phraseTimerRef.current) clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = undefined;
    backupController.clear();
    backupForm.reset(backupConfirmationDefaults);
    setBackupBot(undefined);
    setBackupOpen(false);
  };

  const keepPhrase = ({ bot, phrase, expiresAt }: Pick<WaitingWords, 'bot' | 'phrase' | 'expiresAt'>): void => {
    backupController.set(phrase);
    setBackupBot(bot);
    phraseBotRef.current = bot;
    phraseExpiresAtRef.current = expiresAt;
    if (phraseTimerRef.current) clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = setTimeout(() => {
      forgetPhrase();
      sayWordsCleared();
    }, expiresAt - Date.now());
  };

  const openBackup = (): void => {
    if (!backupController.reveal()) {
      toast({ variant: 'warning', title: t('wordsUnavailable'), dismissButton: true });
      return;
    }
    setBackupPositions(randomWordPositions());
    setBackupMinutesLeft(minutesUntil(phraseExpiresAtRef.current));
    backupForm.reset(backupConfirmationDefaults);
    wordsOpenedAtRef.current = Date.now();
    setBackupOpen(true);
  };

  /** The user left while the Pubchi was being created and has not seen its words. */
  const leavePhraseForSettings = (words: WaitingWords): void => {
    if (isSettingsOpen()) {
      // The user is back already, and Settings opens the words by itself.
      toast({ variant: 'default', title: t('created'), dismissButton: true });
      letWordsWait(words, { onExpired: sayWordsCleared, onEnd: () => undefined });
      return;
    }
    const notice = toast({
      variant: 'warning',
      title: t('wordsWaiting'),
      description: t('wordsWaitingDescription', { minutes: minutesUntil(words.expiresAt) }),
      // One button only: with two, a phone has no room left for the text. It closes by itself when the time is up.
      persistent: true,
      ...(returnToSettings
        ? { action: { label: t('openSettings'), altText: t('openSettingsForWords'), onClick: returnToSettings } }
        : {}),
    });
    letWordsWait(words, { onExpired: sayWordsCleared, onEnd: notice.dismiss });
  };

  // The words belong to one account and to this visit. A link pressed during the creation can take the page away right
  // after the words opened, and then they wait like the words of a page that was already gone.
  const forgetPhraseOnLeave = useEffectEvent((visitor: Pubky | null) => {
    const phrase = backupController.phraseForConfirmation();
    const unread = Date.now() - wordsOpenedAtRef.current < WORDS_UNREAD_MS;
    const words =
      phrase && unread && visitor && isCurrentOwner(visitor)
        ? { owner: visitor, bot: phraseBotRef.current, phrase, expiresAt: phraseExpiresAtRef.current }
        : undefined;
    forgetPhrase();
    // Later, because this page still counts as open while it is being taken away.
    if (!words) return;
    queueMicrotask(() => {
      if (isCurrentOwner(words.owner)) leavePhraseForSettings(words);
    });
  });
  useEffect(() => () => forgetPhraseOnLeave(owner), [owner]);

  const forgetPhraseOf = useEffectEvent((bot: string | undefined) => {
    if (bot === phraseBotRef.current) forgetPhrase();
  });

  const showWaitingWords = useEffectEvent((bot: string) => {
    const words = owner && takeWaitingWords(owner, bot);
    if (!words) return;
    keepPhrase(words);
    openBackup();
  });
  const ownBot = ownsStore ? storedPubchi?.bot : undefined;
  useEffect(() => {
    if (!canShowWords || !waitingBot || waitingBot !== ownBot) return;
    let active = true;
    // In development React mounts twice, and the cleanup of the first mount would wipe words that were taken at once.
    queueMicrotask(() => {
      if (active) showWaitingWords(waitingBot);
    });
    return () => {
      active = false;
    };
  }, [canShowWords, ownBot, waitingBot]);

  /**
   * The store keeps its private text when the snapshot could not read it. Returns `false`, and changes nothing, when
   * something was saved since the read began: the store has the newer values, and a reload has to follow.
   */
  const applySnapshot = (ownerAtStart: Pubky, snapshot: PubchiSnapshot): boolean => {
    const { pubchi, config, context, contextResult } = snapshot;
    const store = usePubchiStore.getState();
    if (snapshot.saveRevision !== store.saveRevision) return false;
    store.setPubchi(pubchi && config ? { ...pubchi, displayName: config.display_name } : pubchi, ownerAtStart);
    store.setConfig(config, ownerAtStart);
    if (context !== undefined) store.setContext(context, ownerAtStart);
    // A list read before a revocation or a setup here would undo it on the screen.
    if (snapshot.browser && snapshot.startedAt > browserChangedAtRef.current) {
      setBrowser(snapshot.browser);
      browserLoadedForRef.current = ownerAtStart;
    }
    setLoad((current) => {
      const stillKnown = contextResult === 'failed' && current.owner === ownerAtStart && current.context === 'loaded';
      return {
        owner: ownerAtStart,
        state: 'ready',
        context: contextResult === 'read' || stillKnown ? 'loaded' : contextResult === 'withheld' ? 'unread' : 'failed',
      };
    });
    return true;
  };

  /** Ends the waiting that only a finished read could have ended. */
  const markReloadFailed = (ownerAtStart: Pubky): void => {
    setLoad((current) => {
      if (current.owner !== ownerAtStart) return current;
      return {
        owner: ownerAtStart,
        state: current.overtaken ? 'error' : current.state,
        context: current.context === 'unread' && canReadPrivateText() ? 'failed' : current.context,
      };
    });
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
    setLoad({ owner, state: 'loading', context: 'unread' });
    loadPubchiSnapshot(owner, { setup: true, browsers }).then(
      (snapshot) => {
        if (disposed || !snapshot || !isCurrentOwner(owner)) return;
        if (snapshot.deviceSetupFailed) {
          toast({ variant: 'error', title: t('couldNotSetUpBrowser'), dismissButton: true });
        }
        if (!applySnapshot(owner, snapshot)) {
          // A reload that began after the save may have finished the load already.
          setLoad((current) =>
            current.owner === owner && current.state === 'ready' ? current : { ...current, overtaken: true },
          );
          return;
        }
        if (snapshot.contextResult === 'failed' || snapshot.contextResult === 'refused') {
          toast({ variant: 'error', title: t('couldNotLoadContext'), dismissButton: true });
        }
      },
      () => {
        if (disposed || !isCurrentOwner(owner)) return;
        // The store keeps what it has: an open panel and its conversation must survive a dropped connection.
        setLoad({ owner, state: 'error', context: 'unread' });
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
        const withBrowsers = browsers && (browsersChanged || browserLoadedForRef.current !== owner);
        browsersChanged = false;
        const snapshot = await loadPubchiSnapshot(owner, { browsers: withBrowsers, changedAt });
        if (!snapshot || !isCurrent()) return;
        if (!applySnapshot(owner, snapshot)) {
          // Repeated through the same wait and limit as every other reload.
          browsersChanged ||= withBrowsers;
          reloadPending = true;
          return;
        }
        const contextFailed = snapshot.contextResult === 'failed' || snapshot.contextResult === 'refused';
        updateSyncStatus(contextFailed ? 'error' : 'idle');
      } catch {
        browsersChanged = true;
        if (isCurrent()) markReloadFailed(owner);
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
    // For a read that a save overtook. A reload that is waiting or running already sees that save, or repeats itself.
    const repeatRead = () => {
      if (!reloadTimer && !rateLimitTimer && !reloadInFlight) scheduleReload(true);
    };
    retrySyncRef.current = retrySync;
    repeatReadRef.current = repeatRead;
    const unsubscribe = subscribeToPubchiSync((message) => {
      if (!isCurrent() || message.owner !== owner) return;
      if (message.kind === 'signed-out') {
        updateSyncStatus('idle');
        usePubchiStore.getState().clear();
        return;
      }
      if (message.kind === 'removed') forgetPhraseOf(message.bot);
      scheduleReload(message.kind !== 'config-saved');
    });
    const refreshIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      const lastUpdatedAt = usePubchiStore.getState().lastUpdatedAt;
      // Another device sends no message when it removes the Pubchi or revokes this browser.
      if (lastUpdatedAt === null || Date.now() - lastUpdatedAt > PUBCHI_SYNC_MAX_AGE_MS) scheduleReload(true);
    };
    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
    return () => {
      disposed = true;
      if (retrySyncRef.current === retrySync) retrySyncRef.current = null;
      if (repeatReadRef.current === repeatRead) repeatReadRef.current = null;
      unsubscribe();
      if (reloadTimer) clearTimeout(reloadTimer);
      if (rateLimitTimer) clearTimeout(rateLimitTimer);
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.removeEventListener('focus', refreshIfStale);
    };
  }, [owner, generation, browsers]);

  // The controller empties the stored text of a session without access. After an approval, possibly in another tab,
  // it has to be read again before anyone can edit it.
  useEffect(() => {
    setLoad((current) => (current.context === 'unread' ? current : { ...current, context: 'unread' }));
  }, [contextEditable]);

  const overtaken = load.owner === owner && load.overtaken === true;
  useEffect(() => {
    if (contextUnread) retrySyncRef.current?.();
    else if (overtaken) repeatReadRef.current?.();
  }, [contextUnread, overtaken, generation]);

  /** Reads everything again without hiding the page, so text the user is typing stays. */
  const refresh = async (ownerAtStart: Pubky, created?: LoadedPubchi): Promise<boolean> => {
    try {
      const snapshot = await readPubchiSnapshot(ownerAtStart, { setup: true, browsers, created });
      if (snapshot && !applySnapshot(ownerAtStart, snapshot)) repeatReadRef.current?.();
      return snapshot !== undefined;
    } catch {
      markReloadFailed(ownerAtStart);
      setSyncState({ owner: ownerAtStart, generation: useAuthStore.getState().generation, status: 'error' });
      return false;
    }
  };

  /** Call it after a change to this account's browsers. */
  const refreshBrowser = async (ownerAtStart: Pubky, known?: Pick<PubchiBrowserState, 'browserReady'>) => {
    browserChangedAtRef.current = Date.now();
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
    const expiresAt = phraseExpiry();
    if (mountedRef.current) {
      keepPhrase({ bot: pubchi.bot, phrase, expiresAt });
      openBackup();
      form.reset(enrollPubchiFormDefaults);
      toast({ variant: 'default', title: t('created'), dismissButton: true });
    } else {
      leavePhraseForSettings({ owner: ownerAtStart, bot: pubchi.bot, phrase, expiresAt });
    }
    usePubchiStore.getState().setPubchi(pubchi, ownerAtStart);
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
        setCreatingOwner(owner);
        try {
          ok = await createPubchi(owner, values[ENROLL_FORM_FIELDS.DISPLAY_NAME]);
        } finally {
          if (getCreatingOwner() === owner) setCreatingOwner(undefined);
          setLoading(false);
        }
      },
      () => {
        document.getElementById(ENROLL_FORM_FIELDS.DISPLAY_NAME)?.focus();
      },
    )();
    return ok;
  };

  /** `bot` is the Pubchi on the screen when the user confirmed. Returns whether the question is settled. */
  const remove = async (bot: string): Promise<boolean> => {
    if (!owner || !isCurrentOwner(owner)) return false;
    setLoading(true);
    try {
      await PubchiController.commitDeleteBinding({ bot });
      if (!isCurrentOwner(owner)) return false;
      usePubchiStore.getState().clear();
      setBrowser(EMPTY_BROWSER_STATE);
      forgetPhrase();
      dropWaitingWords();
      toast({ variant: 'default', title: t('removed'), dismissButton: true });
      return true;
    } catch (error) {
      if (error instanceof AppError && error.message === 'BOT_MISMATCH') {
        // The controller has asked every open page to load the new one.
        if (isCurrentOwner(owner)) toast({ variant: 'warning', title: t('replacedElsewhere'), dismissButton: true });
        return true;
      }
      toast({ variant: 'error', title: t('couldNotRemove'), dismissButton: true });
      return false;
    } finally {
      setLoading(false);
    }
  };

  /** Hides the words but keeps them in memory, so "Not now" does not throw away the only copy. */
  const closeBackup = (): void => {
    wordsOpenedAtRef.current = 0;
    backupForm.reset(backupConfirmationDefaults);
    backupController.hide();
    setBackupOpen(false);
  };

  const confirmBackup = async (): Promise<boolean> => {
    wordsOpenedAtRef.current = 0; // The user has read them.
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
      browserChangedAtRef.current = Date.now();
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

  /** Deletes the records of revoked browsers that the homeserver has not confirmed yet. Needs the Pubchi grant. */
  const finishRevoking = async (): Promise<boolean> => {
    if (!owner || !isCurrentOwner(owner)) return false;
    const count = browser.pendingRevocations.length;
    setLoading(true);
    try {
      // It retries them and hides its failures. What is left afterwards tells whether it worked.
      await PubchiController.reconcileActiveBinding().catch(() => undefined);
      if (!isCurrentOwner(owner)) return false;
      const pendingRevocations = PubchiController.getPendingRevocations();
      setBrowser((current) => ({ ...current, pendingRevocations }));
      await refreshBrowser(owner).catch(() => undefined);
      if (pendingRevocations.length > 0) {
        toast({ variant: 'error', title: t('couldNotFinishRevoking'), dismissButton: true });
        return false;
      }
      toast({ variant: 'default', title: t('revokingFinished', { count }), dismissButton: true });
      return true;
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
    finishRevoking,
    setUpBrowser,
    pubchi: ownsStore ? storedPubchi : undefined,
    config: ownsStore ? storedConfig : null,
    context: ownsStore ? storedContext : null,
    contextEditable,
    contextState,
    saveContext,
    saveConfig,
    creating: owner !== null && creatingOwner === owner,
    backupOpen,
    // Words of a Pubchi that was replaced meanwhile would not open the one on the screen.
    backupAvailable: backupBot !== undefined && backupBot === ownBot,
    backupPositions,
    backupMinutesLeft,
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
