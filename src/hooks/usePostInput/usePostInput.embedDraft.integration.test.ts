import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import type { ChangeEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftApplication } from '@/application/draft/draft';
import { DraftController } from '@/controllers/draft/draft';
import { PostController } from '@/controllers/post/post';
import { db } from '@/database/franky/franky';
import { resetDraftAutosaveForTests } from '@/hooks/useDraftAutosave/useDraftAutosave';
import { DraftModel } from '@/models/draft/draft';
import { DRAFT_AUTOSAVE_ID } from '@/models/draft/draft.schema';
import type { Pubky } from '@/models/models.types';
import type { Draft } from '@/pipes/draft/draft.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { stubMemoryHomeserver } from '@/test-utils/homeserver';
import { mockSession } from '@/test-utils/pubky';
import { asOpaque } from '@/test-utils/type-assertions';
import { usePostInput } from './usePostInput';
import type { UsePostInputOptions } from './usePostInput.types';

const owner = fakeOwner(1) as Pubky;

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({
    isAuthenticated: true,
    isWaiting: false,
    requireAuth: <T>(action: () => T) => action(),
    waitForAuth: async () => true,
  }),
}));
vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', async () => {
  const { fakeOwner: ownerOf } = await import('pubky-social-specs/testing');
  return { useCurrentUserProfile: () => ({ currentUserPubky: ownerOf(1), userDetails: null }) };
});
vi.mock('@/hooks/useMentionAutocomplete/useMentionAutocomplete', () => ({
  useMentionAutocomplete: () => ({
    users: [],
    isOpen: false,
    selectedIndex: null,
    setSelectedIndex: vi.fn(),
    handleKeyDown: vi.fn(),
  }),
}));

/**
 * The embed an author chose, through the real composer hooks and the real `drafts` table: a fresh composer
 * shows and publishes what the one that saved the draft showed.
 */
describe('usePostInput embed choice in drafts', () => {
  const A = 'https://en.wikipedia.org/wiki/Bitcoin';
  const B = 'https://luma.com/376whqyw';
  const APP_POST = `${window.location.origin}/post/${fakeOwner(5)}/00357R34CQ8Q0`;

  const commitCreate = vi.fn();

  beforeEach(async () => {
    await db.initialize();
    await DraftModel.table.clear();
    stubMemoryHomeserver(owner);
    useAuthStore.setState({ currentUserPubky: owner, session: mockSession(), isLoggingOut: false });
    resetDraftAutosaveForTests();
    commitCreate.mockReset().mockResolvedValue(`${owner}:0000000000001`);
    vi.spyOn(PostController, 'commitCreate').mockImplementation(commitCreate);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ currentUserPubky: null, session: null, isLoggingOut: false });
  });

  const compose = (options: UsePostInputOptions = { variant: 'post', expanded: true }) =>
    renderHook(() => usePostInput(options)).result;
  type Composer = ReturnType<typeof compose>;

  const type = (composer: Composer, value: string) =>
    act(() =>
      composer.current.handleChange(
        asOpaque<ChangeEvent<HTMLTextAreaElement>>({
          target: { value, selectionStart: value.length },
          nativeEvent: new Event('input'),
        }),
      ),
    );
  const leave = () => act(() => void window.dispatchEvent(new Event('pagehide')));
  const autosaved = async (content: string) => {
    await waitFor(async () => expect((await DraftApplication.get(DRAFT_AUTOSAVE_ID))?.content).toBe(content));
  };
  const saved = async (): Promise<Draft> => (await DraftController.getAll()).find(({ isAutosave }) => !isAutosave)!;
  const publish = async (composer: Composer) => {
    await act(() => composer.current.handleSubmit());
    return commitCreate.mock.calls[0][0] as { embedUrl?: string; originalPostId?: string };
  };

  it('opens a saved draft with the link picked for it, and publishes that one', async () => {
    const first = renderHook(() => usePostInput({ variant: 'post', expanded: true }));
    type(first.result, `${A} or ${B}`);
    act(() => first.result.current.pickEmbed(B));
    await act(() => first.result.current.saveDraft());
    first.unmount();

    const fresh = compose();
    const draft = await saved();
    act(() => void fresh.current.loadDraft(draft));

    expect(fresh.current.embedUrl).toBe(B);
    expect(await publish(fresh)).toMatchObject({ embedUrl: B });
  });

  it('opens a saved draft with its embed removed, so a link to a post does not make it a quote', async () => {
    const first = renderHook(() => usePostInput({ variant: 'post', expanded: true }));
    type(first.result, `Look ${APP_POST}`);
    act(() => first.result.current.removeEmbed());
    await act(() => first.result.current.saveDraft());
    first.unmount();

    const fresh = compose();
    const draft = await saved();
    act(() => void fresh.current.loadDraft(draft));

    expect(fresh.current.embedUrl).toBeNull();
    expect(fresh.current.isEmbedRemoved).toBe(true);
    const created = await publish(fresh);
    expect(created.embedUrl).toBeUndefined();
    expect(created.originalPostId).toBeUndefined();
  });

  it.each([
    ['picked', (composer: Composer) => composer.current.pickEmbed(B), B],
    ['removed', (composer: Composer) => composer.current.removeEmbed(), null],
  ])('autosaves a choice made after the text was written: a link %s', async (_, choose, embedUrl) => {
    const first = renderHook(() => usePostInput({ variant: 'post', expanded: true }));
    const text = `${A} or ${B}`;
    type(first.result, text);
    leave();
    await autosaved(text);
    act(() => choose(first.result));
    first.unmount();
    await waitFor(async () => expect((await DraftApplication.get(DRAFT_AUTOSAVE_ID))?.embed).toBeTruthy());

    const fresh = compose();

    await waitFor(() => expect(fresh.current.content).toBe(text));
    expect(fresh.current.embedUrl).toBe(embedUrl);
  });

  it('asks before it loads another draft over a choice made since the draft was loaded', async () => {
    const composer = compose();
    type(composer, `${A} or ${B}`);
    await act(() => composer.current.saveDraft());
    act(() => composer.current.pickEmbed(B));
    const draft = await saved();

    act(() => void composer.current.selectDraft(draft));

    expect(composer.current.draftToLoad).toMatchObject({ id: draft.id });
  });

  it('gives a loaded draft its own choice, not the one of the draft before it', async () => {
    const composer = compose();
    const text = `${A} or ${B}`;
    type(composer, text);
    await act(() => composer.current.saveDraft());
    const plain = await saved();

    act(() => composer.current.pickEmbed(B));
    act(() => void composer.current.loadDraft(plain));
    expect(composer.current.embedUrl).toBe(A);

    act(() => composer.current.removeEmbed());
    act(() => void composer.current.loadDraft(plain));
    expect(composer.current.embedUrl).toBe(A);
  });

  it('keeps the choice with the text a lock takes out of the composer, and starts the post after it without one', () => {
    const composer = compose();
    const text = `${A} or ${B}`;
    type(composer, text);
    act(() => composer.current.pickEmbed(B));
    const captured = { content: text, attachments: [], isArticle: false, articleTitle: '' };
    const embed = composer.current.draftEmbed;
    act(() => composer.current.setContent('teaser'));

    act(() => composer.current.restoreComposerDraft({ ...captured, embed }));
    expect(composer.current.embedUrl).toBe(B);

    act(() => composer.current.removeEmbed());
    act(() => composer.current.clearPublishedDraft());
    expect(composer.current.embedUrl).toBe(A);
  });

  it('embeds the first link of a draft saved before drafts kept the choice', async () => {
    const text = `${A} or ${B}`;
    await DraftModel.table.put({
      id: 'old',
      content: text,
      article_title: '',
      is_article: false,
      tags: [],
      attachments: [],
      inline_media: [],
      updated_at: 1,
      remote_head: null,
      remote_media: [],
      unsent: false,
    });
    const composer = compose();
    const draft = await saved();

    act(() => void composer.current.loadDraft(draft));

    expect(composer.current.content).toBe(text);
    expect(composer.current.embedUrl).toBe(A);
    // Untouched since, so picking it again asks nothing
    act(() => void composer.current.selectDraft(draft));
    expect(composer.current.draftToLoad).toBeNull();
  });

  it('keeps the choice of a draft a reply loads and saves, though a reply embeds nothing', async () => {
    const composer = renderHook(() => usePostInput({ variant: 'post', expanded: true }));
    type(composer.result, `${A} or ${B}`);
    act(() => composer.result.current.pickEmbed(B));
    await act(() => composer.result.current.saveDraft());
    composer.unmount();

    const reply = renderHook(() => usePostInput({ variant: 'reply', postId: `${owner}:1`, expanded: true }));
    const draft = await saved();
    act(() => void reply.result.current.loadDraft(draft));
    expect(reply.result.current.embedUrl).toBeNull();
    type(reply.result, `${A} or ${B}, edited`);
    await act(() => reply.result.current.saveDraft());
    reply.unmount();

    const fresh = compose();
    const edited = await saved();
    act(() => void fresh.current.loadDraft(edited));
    expect(fresh.current.content).toBe(`${A} or ${B}, edited`);
    expect(fresh.current.embedUrl).toBe(B);
  });
});
