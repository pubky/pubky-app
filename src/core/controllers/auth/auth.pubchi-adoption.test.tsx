import { useEffect } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApplication } from '@/application/auth/auth';
import type { Pubky } from '@/models/models.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { AUTH_PERSIST_KEY } from '@/stores/persistedKeys';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { mockGrantReference, mockPubky, mockSession } from '@/test-utils/pubky';
import { AuthController } from './auth';

const OWNER = mockPubky('5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y');
const OTHER = mockPubky('o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo');

type Screen = { account: Pubky | null; questions: string[] };

describe('AuthController.syncSessionFromStorage with a Pubchi on screen', () => {
  let rendered: Screen[];
  let effects: Screen[];

  function Probe() {
    const account = useAuthStore((state) => state.currentUserPubky);
    const conversation = usePubchiStore((state) => state.conversation);
    const screen = { account, questions: conversation.turns.map((turn) => turn.text) };
    rendered.push(screen);
    useEffect(() => {
      effects.push(screen);
    });
    return null;
  }

  const askAs = (owner: Pubky) => {
    usePubchiStore.getState().setConfig(null, owner);
    usePubchiStore.getState().addConversationTurn({ role: 'user', text: 'private question' }, owner);
  };
  const questions = () => usePubchiStore.getState().conversation.turns.map((turn) => turn.text);
  /** What another tab wrote before this one heard of it. */
  const storeRecord = (currentUserPubky: Pubky | null, generation: string) =>
    localStorage.setItem(
      AUTH_PERSIST_KEY,
      JSON.stringify({
        version: 3,
        state: {
          generation,
          currentUserPubky,
          sessionReference: currentUserPubky ? mockGrantReference(generation) : null,
          hasProfile: currentUserPubky ? true : null,
          retiringSession: null,
        },
      }),
    );

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(AuthApplication, 'restorePersistedSession').mockResolvedValue({ status: 'reauth-required' });
    useAuthStore.getState().init({
      session: mockSession(),
      currentUserPubky: OWNER,
      hasProfile: true,
      sessionReference: mockGrantReference('signed-in'),
      generation: 'signed-in',
    });
    askAs(OWNER);
    rendered = [];
    effects = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().reset();
  });

  it.each([
    { change: 'signs in to another account', account: OTHER },
    { change: 'signs out', account: null },
  ])('never renders the old conversation for the next account when another tab $change', async ({ account }) => {
    const { unmount } = render(<Probe />);
    storeRecord(account, 'other-tab');

    await act(() => AuthController.syncSessionFromStorage());
    unmount();

    expect(rendered[0]).toEqual({ account: OWNER, questions: ['private question'] });
    expect(rendered.at(-1)).toEqual({ account, questions: [] });
    const leaked = [...rendered, ...effects].filter((screen) => screen.account !== OWNER && screen.questions.length);
    expect(leaked).toEqual([]);
  });

  it('keeps the conversation while it adopts a new session of the same account', async () => {
    const clear = vi.spyOn(usePubchiStore.getState(), 'clear');
    let atRestore: string[] = [];
    vi.mocked(AuthApplication.restorePersistedSession).mockImplementation(async () => {
      atRestore = questions();
      return { status: 'restored', session: mockSession() };
    });
    vi.spyOn(AuthApplication, 'resolveUserIsSignedUp').mockResolvedValue(false);
    storeRecord(OWNER, 'renewed');

    await AuthController.syncSessionFromStorage();

    expect(useAuthStore.getState()).toMatchObject({ generation: 'renewed', currentUserPubky: OWNER });
    expect(atRestore).toEqual(['private question']);
    expect(questions()).toEqual(['private question']);
    expect(clear).not.toHaveBeenCalled();
  });

  it('stops watching the account when the stored record cannot be read into the store', async () => {
    storeRecord(OTHER, 'other-tab');
    vi.spyOn(useAuthStore.persist, 'rehydrate').mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(AuthController.syncSessionFromStorage()).rejects.toThrow('storage unavailable');

    expect(questions()).toEqual(['private question']);
    // A listener that stayed would empty the store here.
    useAuthStore.setState({ currentUserPubky: OTHER });
    expect(questions()).toEqual(['private question']);
  });
});
