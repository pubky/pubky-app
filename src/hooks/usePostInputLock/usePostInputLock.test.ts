import { useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaidUnlockAvailability } from '@/libs/region/paidUnlockAvailability';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import spanish from '../../../messages/es.json';
import { usePostInputLock } from './usePostInputLock';
import type { TLockDraft } from './usePostInputLock.types';

const mocks = vi.hoisted(() => ({
  isAuthed: false,
  isPaykitConnected: false,
  lockServer: 'lockpubky' as string | undefined,
  paykitServerUrl: 'https://paykit.server' as string | undefined,
  publish: vi.fn(),
  toast: vi.fn(),
  prependPosts: vi.fn(),
  // The timeline the composer sits in; undefined outside a feed.
  streamId: undefined as string | undefined,
  getDetails: vi.fn(),
  getTags: vi.fn(),
  setPostAttachments: vi.fn(),
  fetchPaykitSetupStatus: vi.fn(),
  markPaykitConnected: vi.fn(),
  // Last options handed to useCreateLockContent — the locked post the hook would publish.
  lockContentOptions: null as {
    lockedPost: { content: string; kind: unknown; attachments: File[] };
    announcement: { teaser: { lock_title: string; teaser_description: string; content_kind?: string } };
    lockConfig: unknown;
  } | null,
}));

vi.mock('@/config/network', () => ({
  getLockServer: () => mocks.lockServer,
  getPaykitServerUrl: () => mocks.paykitServerUrl,
}));
const sessionNeedsUpgrade = vi.hoisted(() => ({ value: false }));
vi.mock('@/hooks/useSessionNeedsUpgrade/useSessionNeedsUpgrade', () => ({
  useSessionNeedsUpgrade: () => sessionNeedsUpgrade.value,
}));
// The availability hook has its own tests; here only what the composer does with each answer matters.
const paidUnlocks = vi.hoisted(() => ({ value: { status: 'available' } as PaidUnlockAvailability }));
vi.mock('@/hooks/usePaidUnlockAvailability/usePaidUnlockAvailability', () => ({
  usePaidUnlockAvailability: () => paidUnlocks.value,
}));
afterEach(() => {
  sessionNeedsUpgrade.value = false;
  paidUnlocks.value = { status: 'available' };
});
vi.mock('@/stores/locksAuth/locksAuth.store', () => ({
  useLocksAuthStore: {
    getState: () => ({
      selectIsLocksAuthenticated: () => mocks.isAuthed,
      selectIsPaykitConnected: () => mocks.isPaykitConnected,
    }),
  },
}));
vi.mock('@/controllers/locks/locks', () => ({
  LocksController: {
    fetchPaykitSetupStatus: (...args: unknown[]) => mocks.fetchPaykitSetupStatus(...args),
    markPaykitConnected: () => mocks.markPaykitConnected(),
  },
}));
vi.mock('@/hooks/useCreateLockContent/useCreateLockContent', () => ({
  useCreateLockContent: (options: {
    lockedPost: { content: string; kind: unknown; attachments: File[] };
    announcement: { teaser: { lock_title: string; teaser_description: string; content_kind?: string } };
    lockConfig: unknown;
  }) => {
    mocks.lockContentOptions = options;
    return { publish: mocks.publish, isPublishing: false };
  },
}));
vi.mock('@/molecules/Toaster/toast', () => ({ toast: (...args: unknown[]) => mocks.toast(...args) }));
// The announcement's optimistic commit: `streamId` is undefined (no feed) unless a test sets it.
vi.mock('@/organisms/Timeline/Feed/TimelineFeed/TimelineFeedContext', () => ({
  useTimelineFeedContext: () => ({ streamId: mocks.streamId, prependPosts: mocks.prependPosts }),
}));
vi.mock('@/stores/localFiles/localFiles.store', () => ({
  useLocalFilesStore: { getState: () => ({ setPostAttachments: mocks.setPostAttachments }) },
}));
vi.mock('@/controllers/post/post', () => ({
  PostController: { getDetails: (...args: unknown[]) => mocks.getDetails(...args) },
}));
vi.mock('@/controllers/tag/tag-cache', () => ({
  TagCacheController: { get: (...args: unknown[]) => mocks.getTags(...args) },
}));

const file = new File(['x'], 'secret.png', { type: 'image/png' });
const draft: TLockDraft = {
  content: 'my secret',
  attachments: [file],
  isArticle: true,
  articleTitle: 'Essay',
  serializedArticle: { body: 'my secret', inlineFiles: [] },
};

const setup = (isEnabled = true, canEnable = true, draftOverride: TLockDraft | null = draft) => {
  const captureComposer = vi.fn(() => draftOverride);
  const restoreComposer = vi.fn();
  const clearComposer = vi.fn();
  const clearTags = vi.fn();
  const onPublished = vi.fn();
  const onNormalSubmit = vi.fn();
  const view = renderHook(() => {
    // The composer owns the draft; the hook only reads and sets it.
    const [lockDraft, setLockDraft] = useState<TLockDraft | null>(null);
    return usePostInputLock({
      isEnabled,
      canEnable,
      lockDraft,
      setLockDraft,
      captureComposer,
      restoreComposer,
      clearComposer,
      announcementContent: 'teaser',
      announcementAttachments: [file],
      announcementTags: ['tag'],
      clearTags,
      onPublished,
      onNormalSubmit,
    });
  });
  return { ...view, captureComposer, restoreComposer, clearComposer, clearTags, onPublished, onNormalSubmit };
};

/** Switch on, sign-in skipped (already authenticated), lock price applied. */
const configureLock = (result: { current: ReturnType<typeof usePostInputLock> }) => {
  act(() => result.current.lockSwitch?.onCheckedChange(true));
  act(() => result.current.handleLockApplied({ amount: '1000', asset: 'BTC' as const }));
};

/** Locks fully set up: signed into the Lock Server with a connected Bitkit payout account. */
const setUpLocks = () => {
  mocks.isAuthed = true;
  mocks.isPaykitConnected = true;
};

describe('usePostInputLock', () => {
  beforeEach(() => {
    mocks.isAuthed = false;
    mocks.isPaykitConnected = false;
    mocks.lockServer = 'lockpubky';
    mocks.paykitServerUrl = 'https://paykit.server';
    mocks.publish.mockReset();
    mocks.toast.mockReset();
    mocks.prependPosts.mockReset();
    mocks.setPostAttachments.mockReset();
    mocks.streamId = undefined;
    mocks.getDetails.mockReset();
    mocks.getTags.mockReset();
    mocks.lockContentOptions = null;
    mocks.fetchPaykitSetupStatus.mockReset();
    mocks.markPaykitConnected.mockReset();
  });

  describe('locked post content', () => {
    it('serializes an article draft as title + body JSON, like a normal article publish', () => {
      setUpLocks();
      const { result } = setup();

      configureLock(result);

      expect(mocks.lockContentOptions?.lockedPost.content).toBe(JSON.stringify({ title: 'Essay', body: 'my secret' }));
    });

    it('passes a plain draft body through untouched', () => {
      setUpLocks();
      const { result } = setup(true, true, { ...draft, isArticle: false, articleTitle: '' });

      configureLock(result);

      expect(mocks.lockContentOptions?.lockedPost.content).toBe('my secret');
    });

    it('locks the serialized article body, with its images after the cover', () => {
      setUpLocks();
      const inline = new File(['y'], 'shot.jpg', { type: 'image/jpeg' });
      const { result } = setup(true, true, {
        ...draft,
        content: 'intro ![shot](pubky://author/pub/pubky.app/files/FILE1)',
        serializedArticle: { body: 'intro ![shot](attachment:1)', inlineFiles: [inline] },
      });

      configureLock(result);

      expect(mocks.lockContentOptions?.lockedPost.content).toBe(
        JSON.stringify({ title: 'Essay', body: 'intro ![shot](attachment:1)' }),
      );
      expect(mocks.lockContentOptions?.lockedPost.attachments).toEqual([file, inline]);
    });
  });

  it('exposes no lock switch when no Lock Server is configured', () => {
    mocks.lockServer = undefined;
    expect(setup().result.current.lockSwitch).toBeUndefined();
  });

  it('exposes no lock switch when no Paykit Server is configured', () => {
    mocks.paykitServerUrl = undefined;
    expect(setup().result.current.lockSwitch).toBeUndefined();
  });

  it('exposes no lock switch when disabled', () => {
    const { result } = setup(false);
    expect(result.current.lockSwitch).toBeUndefined();
    expect(result.current.isLockDialogOpen).toBe(false);
    expect(result.current.isAuthDialogOpen).toBe(false);
  });

  it('exposes the configured Lock Server for the auth modal', () => {
    expect(setup().result.current.lockServerPubky).toBe('lockpubky');
  });

  it('disables the switch while the composer is empty', () => {
    expect(setup(true, false).result.current.lockSwitch?.disabled).toBe(true);
  });

  it('does not turn on when the composer is empty', () => {
    const { result, captureComposer } = setup(true, false);

    act(() => result.current.lockSwitch?.onCheckedChange(true));

    expect(result.current.isLockEnabled).toBe(false);
    expect(captureComposer).not.toHaveBeenCalled();
    expect(result.current.isAuthDialogOpen).toBe(false);
  });

  it('enables the switch once the composer has content', () => {
    expect(setup(true, true).result.current.lockSwitch?.disabled).toBe(false);
  });

  describe("paid unlocks held for the creator's region", () => {
    it.each([
      ['region', { status: 'blocked', cause: 'region' }],
      ['unknown', { status: 'blocked', cause: 'unknown' }],
    ] as const)('holds the switch off and says why up front (%s)', (cause, availability) => {
      paidUnlocks.value = availability;
      setUpLocks();
      const { result, captureComposer } = setup(true, true);

      expect(result.current.lockSwitch).toMatchObject({
        checked: false,
        disabled: true,
        regionNotice: cause,
        showHelp: false,
      });

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      // The held switch must not capture the draft or open any Locks dialog.
      expect(captureComposer).not.toHaveBeenCalled();
      expect(result.current.isLockEnabled).toBe(false);
      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.isAuthDialogOpen).toBe(false);
    });

    it('keeps the switch off while the region is still being read, without a notice or help', () => {
      paidUnlocks.value = { status: 'checking' };
      const { result } = setup(true, true);

      expect(result.current.lockSwitch).toMatchObject({ disabled: true, regionNotice: undefined, showHelp: false });
    });

    it('leaves the switch exactly as it is when paid unlocks are available', () => {
      const { result } = setup(true, true);

      expect(result.current.lockSwitch).toMatchObject({
        checked: false,
        disabled: false,
        regionNotice: undefined,
        showHelp: true,
      });
    });

    it('offers the help on an empty composer, whose switch waits for content', () => {
      expect(setup(true, false).result.current.lockSwitch).toMatchObject({ disabled: true, showHelp: true });
    });

    it('hides the help once the lock is on', () => {
      setUpLocks();
      const { result } = setup(true, true);

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.lockSwitch).toMatchObject({ checked: true, showHelp: false });
    });

    it('still publishes a normal post: only the lock switch is held', async () => {
      paidUnlocks.value = { status: 'blocked', cause: 'region' };
      const { result, onNormalSubmit } = setup(true, true);

      await act(async () => result.current.submitOrPublish());

      expect(onNormalSubmit).toHaveBeenCalledTimes(1);
      expect(mocks.publish).not.toHaveBeenCalled();
    });

    it('does not trap a lock that is already on: the creator can still switch it off', () => {
      setUpLocks();
      const view = setup(true, true);
      const { result, restoreComposer } = view;
      act(() => result.current.lockSwitch?.onCheckedChange(true));
      expect(result.current.isLockEnabled).toBe(true);

      paidUnlocks.value = { status: 'blocked', cause: 'region' };
      view.rerender();
      expect(result.current.lockSwitch?.disabled).toBe(false);
      expect(result.current.lockSwitch?.regionNotice).toBeUndefined();
      act(() => result.current.lockSwitch?.onCheckedChange(false));

      expect(restoreComposer).toHaveBeenCalledTimes(1);
      expect(result.current.isLockEnabled).toBe(false);
    });

    it('exposes no switch at all when Locks is not configured, whatever the region says', () => {
      paidUnlocks.value = { status: 'blocked', cause: 'region' };
      mocks.lockServer = undefined;

      expect(setup().result.current.lockSwitch).toBeUndefined();
    });
  });

  describe('switching on', () => {
    it('captures the composer to lock, and only empties it once the lock is applied', () => {
      setUpLocks();
      const { result, captureComposer, clearComposer } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      // Draft snapshotted, but the locked content stays on screen behind the lock dialog.
      expect(captureComposer).toHaveBeenCalledTimes(1);
      expect(clearComposer).not.toHaveBeenCalled();
      expect(result.current.isLockDialogOpen).toBe(true);

      act(() => result.current.handleLockApplied({ amount: '1000', asset: 'BTC' as const }));

      // Applying the lock swaps the draft for the empty announcement composer.
      expect(clearComposer).toHaveBeenCalledTimes(1);
    });

    it('stays off when the composer refuses the capture', () => {
      setUpLocks();
      const { result } = setup(true, true, null);

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.isLockEnabled).toBe(false);
      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.isAuthDialogOpen).toBe(false);
    });

    it('opens the sign-in modal first when there is no Locks session', () => {
      const { result } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.isAuthDialogOpen).toBe(true);
      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.lockSwitch?.checked).toBe(true);
    });

    // #2997: the Paykit answer is in memory only, so after a reload a creator who finished setup is
    // signed in with it unknown. The Lock Server is asked first, and only a missing setup opens the modal.
    describe('signed in, Bitkit answer not known yet (#2997)', () => {
      it('opens the price dialog directly when the Bitkit setup is already done', async () => {
        mocks.isAuthed = true;
        mocks.fetchPaykitSetupStatus.mockResolvedValue('ready');
        const { result } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));

        await waitFor(() => expect(result.current.isLockDialogOpen).toBe(true));
        expect(result.current.isAuthDialogOpen).toBe(false);
        expect(mocks.fetchPaykitSetupStatus).toHaveBeenCalledWith('BTC');
        // Remembered for the rest of the session, as the modal's own check does.
        expect(mocks.markPaykitConnected).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['setup is still required', () => mocks.fetchPaykitSetupStatus.mockResolvedValue('setup_required')],
        ['Paykit is unavailable', () => mocks.fetchPaykitSetupStatus.mockResolvedValue('unavailable')],
        ['the check fails', () => mocks.fetchPaykitSetupStatus.mockRejectedValue(new Error('down'))],
      ])('opens the setup modal when %s', async (_name, answer) => {
        mocks.isAuthed = true;
        answer();
        const { result } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));

        await waitFor(() => expect(result.current.isAuthDialogOpen).toBe(true));
        expect(result.current.isLockDialogOpen).toBe(false);
        expect(mocks.markPaykitConnected).not.toHaveBeenCalled();
      });

      it('opens nothing for an answer that lands after the creator switched off', async () => {
        mocks.isAuthed = true;
        let answer: (status: string) => void = () => undefined;
        mocks.fetchPaykitSetupStatus.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        const { result, restoreComposer } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));
        act(() => result.current.lockSwitch?.onCheckedChange(false));
        await act(async () => answer('ready'));

        expect(result.current.isLockDialogOpen).toBe(false);
        expect(result.current.isAuthDialogOpen).toBe(false);
        expect(result.current.isLockEnabled).toBe(false);
        // Nothing was cleared yet, so the composer already holds the draft and any edit made since.
        expect(restoreComposer).not.toHaveBeenCalled();
      });

      // The composer stays editable while the Lock Server answers: what is locked is the draft as it
      // stands when the answer lands, not the snapshot taken at the click.
      it.each(['ready', 'setup_required'])('locks the edits made while the answer was %s', async (status) => {
        mocks.isAuthed = true;
        let answer: (status: string) => void = () => undefined;
        mocks.fetchPaykitSetupStatus.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        const edited: TLockDraft = {
          ...draft,
          content: 'edited',
          serializedArticle: { body: 'edited', inlineFiles: [] },
        };
        const { result, captureComposer } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));
        captureComposer.mockReturnValue(edited);
        await act(async () => answer(status));

        expect(mocks.lockContentOptions?.lockedPost.content).toBe(JSON.stringify({ title: 'Essay', body: 'edited' }));
      });

      it('turns the lock off when the draft can no longer be locked once the answer lands', async () => {
        mocks.isAuthed = true;
        let answer: (status: string) => void = () => undefined;
        mocks.fetchPaykitSetupStatus.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        const { result, captureComposer, restoreComposer } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));
        captureComposer.mockReturnValue(null);
        await act(async () => answer('ready'));

        expect(result.current.isLockEnabled).toBe(false);
        expect(result.current.isLockDialogOpen).toBe(false);
        expect(restoreComposer).not.toHaveBeenCalled();
      });

      it('does not ask the Lock Server before sign-in', () => {
        const { result } = setup();

        act(() => result.current.lockSwitch?.onCheckedChange(true));

        expect(mocks.fetchPaykitSetupStatus).not.toHaveBeenCalled();
        expect(result.current.isAuthDialogOpen).toBe(true);
      });
    });

    it('goes straight to the lock dialog once Bitkit is connected, without asking again', () => {
      mocks.isAuthed = true;
      mocks.isPaykitConnected = true;
      const { result } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.isLockDialogOpen).toBe(true);
      expect(result.current.isAuthDialogOpen).toBe(false);
      expect(mocks.fetchPaykitSetupStatus).not.toHaveBeenCalled();
    });

    it('opens the auth modal for the session step when the homeserver session predates /priv', () => {
      mocks.isAuthed = true;
      mocks.isPaykitConnected = true;
      sessionNeedsUpgrade.value = true;
      const { result } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.isAuthDialogOpen).toBe(true);
      expect(result.current.isLockDialogOpen).toBe(false);
    });

    it('advances from sign-in to the lock dialog, keeping the switch on', () => {
      const { result, restoreComposer } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      act(() => result.current.handleAuthSuccess());
      act(() => result.current.closeAuthDialog());

      expect(result.current.isLockDialogOpen).toBe(true);
      expect(result.current.lockSwitch?.checked).toBe(true);
      expect(restoreComposer).not.toHaveBeenCalled();
    });
  });

  describe('abandoning the lock restores the composer', () => {
    it.each([
      ['the switch is turned off', (r: ReturnType<typeof usePostInputLock>) => r.lockSwitch?.onCheckedChange(false)],
      ['the lock dialog is dismissed', (r: ReturnType<typeof usePostInputLock>) => r.closeLockDialog()],
    ])('when %s', (_name, abandon) => {
      setUpLocks();
      const { result, restoreComposer } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      act(() => abandon(result.current));

      expect(restoreComposer).toHaveBeenCalledWith(draft);
      expect(result.current.lockSwitch?.checked).toBe(false);
    });

    it('with the body as the editor holds it, not the serialized one', () => {
      setUpLocks();
      const articleDraft: TLockDraft = {
        ...draft,
        content: 'intro ![shot](pubky://author/pub/pubky.app/files/FILE1)',
        serializedArticle: { body: 'intro ![shot](attachment:1)', inlineFiles: [file] },
      };
      const { result, restoreComposer } = setup(true, true, articleDraft);

      configureLock(result);
      act(() => result.current.lockSwitch?.onCheckedChange(false));

      expect(restoreComposer).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'intro ![shot](pubky://author/pub/pubky.app/files/FILE1)' }),
      );
    });

    it('when the sign-in modal is cancelled', () => {
      const { result, restoreComposer } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      act(() => result.current.closeAuthDialog());

      expect(restoreComposer).toHaveBeenCalledWith(draft);
      expect(result.current.lockSwitch?.checked).toBe(false);
    });

    it('keeps the Locks session, so switching on again skips sign-in', () => {
      const { result } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      expect(result.current.isAuthDialogOpen).toBe(true);

      act(() => result.current.handleAuthSuccess());
      act(() => result.current.closeAuthDialog());
      setUpLocks();

      act(() => result.current.closeLockDialog());
      act(() => result.current.lockSwitch?.onCheckedChange(true));

      expect(result.current.isAuthDialogOpen).toBe(false);
      expect(result.current.isLockDialogOpen).toBe(true);
    });
  });

  it('reports the switch state independently of whether the lock was configured', () => {
    setUpLocks();
    const { result } = setup();

    expect(result.current.isLockEnabled).toBe(false);
    act(() => result.current.lockSwitch?.onCheckedChange(true));
    expect(result.current.isLockEnabled).toBe(true);
  });

  it('tracks the lock title shown on the composer card', () => {
    setUpLocks();
    const { result } = setup();

    act(() => result.current.lockSwitch?.onCheckedChange(true));
    expect(result.current.lockTitle).toBe('Locked article'); // seeded default for the article draft

    act(() => result.current.setLockTitle('My most famous quote'));
    expect(result.current.lockTitle).toBe('My most famous quote');
  });

  describe('lock config', () => {
    it('hands the applied price to the publish hook', () => {
      setUpLocks();
      const { result } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      act(() => result.current.handleLockApplied({ amount: '1234', asset: 'BTC' as const }));

      expect(mocks.lockContentOptions?.lockConfig).toEqual({ amount: '1234', asset: 'BTC' as const });
      expect(result.current.lockConfig).toEqual({ amount: '1234', asset: 'BTC' as const }); // and to the card
    });

    it('keeps the lock and its price when a price change is dismissed', () => {
      setUpLocks();
      const { result, restoreComposer } = setup();

      configureLock(result);
      act(() => result.current.changeLockPrice());
      expect(result.current.isLockDialogOpen).toBe(true);
      act(() => result.current.closeLockDialog());

      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.isLockEnabled).toBe(true);
      expect(result.current.lockConfig).toEqual({ amount: '1000', asset: 'BTC' });
      expect(restoreComposer).not.toHaveBeenCalled();
    });

    it('applies a changed price without clearing the announcement', () => {
      setUpLocks();
      const { result, clearComposer } = setup();

      configureLock(result);
      clearComposer.mockClear(); // the first Apply already swapped the draft for the announcement composer
      act(() => result.current.changeLockPrice());
      act(() => result.current.handleLockApplied({ amount: '2000', asset: 'BTC' as const }));

      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.lockConfig).toEqual({ amount: '2000', asset: 'BTC' });
      expect(mocks.lockContentOptions?.lockConfig).toEqual({ amount: '2000', asset: 'BTC' });
      expect(clearComposer).not.toHaveBeenCalled();
    });

    it('discards the price when the lock is abandoned', () => {
      setUpLocks();
      const { result } = setup();

      configureLock(result);
      act(() => result.current.lockSwitch?.onCheckedChange(false));

      expect(mocks.lockContentOptions?.lockConfig).toBeNull();
      expect(result.current.lockConfig).toBeNull();
      expect(result.current.isLockConfigured).toBe(false);
    });
  });

  describe('submitOrPublish', () => {
    it('runs the normal submit when the switch is off', async () => {
      const { result, onNormalSubmit } = setup();

      await act(async () => result.current.submitOrPublish());

      expect(onNormalSubmit).toHaveBeenCalledTimes(1);
      expect(mocks.publish).not.toHaveBeenCalled();
    });

    it('publishes nothing while the switch is on but the price is not applied', async () => {
      setUpLocks();
      const { result, onNormalSubmit } = setup();

      act(() => result.current.lockSwitch?.onCheckedChange(true));
      await act(async () => result.current.submitOrPublish());

      expect(mocks.publish).not.toHaveBeenCalled();
      expect(onNormalSubmit).not.toHaveBeenCalled(); // never leaks the to-be-locked body
    });

    it('publishes, commits optimistically, clears, and reports the new post on success', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status: 'published', postId: 'alice:POST1' });
      const { result, clearComposer, clearTags, onPublished } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      expect(mocks.publish).toHaveBeenCalledTimes(1);
      // Optimistic: the announcement's media is registered locally so it shows before Nexus indexes it.
      expect(mocks.setPostAttachments).toHaveBeenCalledWith('alice:POST1', expect.any(Array));
      expect(mocks.prependPosts).toHaveBeenCalledWith('alice:POST1'); // prepended to the timeline
      expect(clearComposer).toHaveBeenCalled();
      expect(clearTags).toHaveBeenCalled();
      expect(onPublished).toHaveBeenCalledWith('alice:POST1');
      expect(result.current.lockSwitch?.checked).toBe(false); // lock state reset
    });

    it.each(['auth-expired', 'setup-required'])('reopens setup and keeps the lock after %s', async (status) => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status });
      const { result, onPublished } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      expect(result.current.isAuthDialogOpen).toBe(true);
      expect(mocks.setPostAttachments).not.toHaveBeenCalled();
      expect(onPublished).not.toHaveBeenCalled();
      expect(result.current.lockSwitch?.checked).toBe(true); // lock kept
    });

    it('keeps the USD configuration when receiving setup must be completed', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status: 'setup-required' });
      const { result, clearComposer, onPublished } = setup();
      act(() => result.current.lockSwitch?.onCheckedChange(true));
      act(() => result.current.handleLockApplied({ amount: '500', asset: 'USD' }));
      clearComposer.mockClear();

      await act(async () => result.current.submitOrPublish());

      expect(result.current.isAuthDialogOpen).toBe(true);
      expect(result.current.lockConfig).toEqual({ amount: '500', asset: 'USD' });
      expect(clearComposer).not.toHaveBeenCalled();
      expect(onPublished).not.toHaveBeenCalled();
      act(() => result.current.handleAuthSuccess());
      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.lockConfig).toEqual({ amount: '500', asset: 'USD' });
    });

    it('keeps the draft without opening setup or committing when authentication was canceled', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status: 'canceled' });
      const { result, clearComposer, clearTags, onPublished } = setup();
      configureLock(result);
      clearComposer.mockClear();

      await act(async () => result.current.submitOrPublish());

      expect(result.current.isAuthDialogOpen).toBe(false);
      expect(result.current.isLockConfigured).toBe(true);
      expect(mocks.setPostAttachments).not.toHaveBeenCalled();
      expect(mocks.toast).not.toHaveBeenCalled();
      expect(clearComposer).not.toHaveBeenCalled();
      expect(clearTags).not.toHaveBeenCalled();
      expect(onPublished).not.toHaveBeenCalled();
    });

    it('publishes the same draft and price once the creator signs in again', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValueOnce({ status: 'auth-expired' });
      const { result, onPublished } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      mocks.publish.mockResolvedValueOnce({ status: 'published', postId: 'alice:POST1' });
      act(() => result.current.handleAuthSuccess());

      expect(result.current.isAuthDialogOpen).toBe(false);
      // Re-auth, not a fresh lock: the price step must not come back and the captured draft must stand.
      expect(result.current.isLockDialogOpen).toBe(false);
      expect(result.current.lockConfig).toEqual({ amount: '1000', asset: 'BTC' as const });
      expect(mocks.lockContentOptions?.lockedPost.content).toBe(JSON.stringify({ title: 'Essay', body: 'my secret' }));

      await act(async () => result.current.submitOrPublish());

      expect(onPublished).toHaveBeenCalledWith('alice:POST1');
      expect(result.current.lockSwitch?.checked).toBe(false);
    });

    // Tagged as feeds do not hold the viewer's new post, so a prepended announcement would flash and
    // vanish on the next stream reset; the normal publish path skips them the same way (#2714, #2308).
    it.each([['Tagged as', 'timeline:wot_domain:2:all:bitcoin']])(
      'does not prepend the announcement to a %s feed',
      async (_label, streamId) => {
        setUpLocks();
        mocks.streamId = streamId;
        mocks.getDetails.mockResolvedValue({ kind: 'short' });
        mocks.publish.mockResolvedValue({ status: 'published', postId: 'alice:POST1' });
        const { result, onPublished } = setup();

        configureLock(result);
        await act(async () => result.current.submitOrPublish());

        expect(onPublished).toHaveBeenCalledWith('alice:POST1'); // published normally
        expect(mocks.prependPosts).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['global', 'timeline:all:all'],
      ['My network (#2733)', 'timeline:wot:all'],
    ])('still prepends the announcement to a %s feed whose kind matches', async (_label, streamId) => {
      setUpLocks();
      mocks.streamId = streamId;
      mocks.getDetails.mockResolvedValue({ kind: 'short' });
      mocks.publish.mockResolvedValue({ status: 'published', postId: 'alice:POST1' });
      const { result } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      await waitFor(() => expect(mocks.prependPosts).toHaveBeenCalledWith('alice:POST1'));
    });

    // A post-tag filtered feed only holds posts carrying one of its tags, so the announcement is
    // prepended only when it carries one; the normal publish path gates the same way.
    it.each([
      ['an untagged', [], false],
      ['a matching', [{ label: 'Bitcoin', taggers: ['alice'], taggers_count: 1, relationship: true }], true],
    ])('gates %s announcement on a tag-filtered My network feed', async (_label, tags, prepended) => {
      setUpLocks();
      mocks.streamId = 'timeline:wot:all:bitcoin';
      mocks.getDetails.mockResolvedValue({ kind: 'short' });
      mocks.getTags.mockResolvedValue({ id: 'alice:POST1', tags });
      mocks.publish.mockResolvedValue({ status: 'published', postId: 'alice:POST1' });
      const { result, onPublished } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      expect(onPublished).toHaveBeenCalledWith('alice:POST1');
      await waitFor(() => expect(mocks.getTags).toHaveBeenCalledWith({ kind: 'post', id: 'alice:POST1' }));
      if (prepended) {
        await waitFor(() => expect(mocks.prependPosts).toHaveBeenCalledWith('alice:POST1'));
      } else {
        expect(mocks.prependPosts).not.toHaveBeenCalled();
      }
    });

    it('prepends the announcement to a Locks feed, whatever its kind', async () => {
      setUpLocks();
      mocks.streamId = 'timeline:all:locked';
      mocks.getDetails.mockResolvedValue({ kind: 'short', lock: 'pubky://alice/pub/app.locks/LOCK1.json' });
      mocks.publish.mockResolvedValue({ status: 'published', postId: 'alice:POST1' });
      const { result } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      await waitFor(() => expect(mocks.prependPosts).toHaveBeenCalledWith('alice:POST1'));
    });

    it('uses the new language when a pending lock publish fails', async () => {
      setUpLocks();
      const publish = Promise.withResolvers<{ status: 'failed' }>();
      mocks.publish.mockReturnValueOnce(publish.promise);
      const { result, rerender } = setup();
      configureLock(result);
      const pending = result.current.submitOrPublish();
      switchTestTranslationsToSpanish();
      rerender();
      await act(async () => {
        publish.resolve({ status: 'failed' });
        await pending;
      });
      expect(mocks.toast).toHaveBeenCalledWith({
        variant: 'error',
        description: spanish.usePostInputLock.somethingWentWrongTryAgain,
      });
    });

    it('toasts and keeps the composer on a failed publish', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status: 'failed' });
      const { result, clearComposer, onPublished } = setup();

      configureLock(result);
      clearComposer.mockClear(); // applying the lock already cleared the composer once; only watch the publish step
      await act(async () => result.current.submitOrPublish());

      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
      expect(mocks.setPostAttachments).not.toHaveBeenCalled();
      expect(clearComposer).not.toHaveBeenCalled();
      expect(onPublished).not.toHaveBeenCalled();
    });

    it('shows the size-limit message a failed publish carries instead of the generic one (#2685)', async () => {
      setUpLocks();
      mocks.publish.mockResolvedValue({ status: 'failed', description: 'This GIF exceeds the 5MB upload limit.' });
      const { result } = setup();

      configureLock(result);
      await act(async () => result.current.submitOrPublish());

      expect(mocks.toast).toHaveBeenCalledWith({
        variant: 'error',
        description: 'This GIF exceeds the 5MB upload limit.',
      });
    });
  });

  // #2433: the default title and the saved kind follow what is being locked.
  describe('content kind', () => {
    const textDraft = (content: string, attachments: File[] = []): TLockDraft => ({
      content,
      attachments,
      isArticle: false,
      articleTitle: '',
    });
    const typed = (type: string) => new File(['x'], 'f', { type });

    it.each([
      ['an article', draft, 'Locked article', 'article'],
      ['an image', textDraft('pic', [typed('image/png')]), 'Locked image', 'image'],
      ['a video beside an image', textDraft('clip', [typed('video/mp4'), typed('image/png')]), 'Locked video', 'video'],
      ['a pdf', textDraft('doc', [typed('application/pdf')]), 'Locked file', 'file'],
      ['audio', textDraft('song', [typed('audio/mpeg')]), 'Locked file', 'file'],
      ['a note', textDraft('my secret'), 'Locked content', 'note'],
      ['a link', textDraft('see https://pubky.app'), 'Locked content', 'link'],
    ] as const)('seeds the title for %s and saves its kind', (_name, lockDraft, title, kind) => {
      setUpLocks();
      const { result } = setup(true, true, lockDraft);

      configureLock(result);

      expect(result.current.lockTitle).toBe(title);
      expect(result.current.lockContentKind).toBe(kind);
      expect(mocks.lockContentOptions?.announcement.teaser.content_kind).toBe(kind);
    });

    it('keeps a title the creator typed, and still saves the kind', () => {
      setUpLocks();
      const { result } = setup(true, true, textDraft('pic', [typed('image/png')]));

      configureLock(result);
      act(() => result.current.setLockTitle('Sunset over the lake'));

      expect(result.current.lockTitle).toBe('Sunset over the lake');
      expect(mocks.lockContentOptions?.announcement.teaser).toEqual({
        lock_title: 'Sunset over the lake',
        teaser_description: 'teaser',
        content_kind: 'image',
      });
    });

    it('saves no kind before a draft is captured', () => {
      setUpLocks();
      setup();

      expect(mocks.lockContentOptions?.announcement.teaser.content_kind).toBeUndefined();
    });
  });
});
