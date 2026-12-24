import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { TagController } from '@/controllers/tag/tag';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useResourceLinkModeration } from './useResourceLinkModeration';

// The footer's own read (`useResourceTags`, the real one here) over a mocked Nexus: a new viewer or a new
// spelling starts it over, loading until Nexus answers.
vi.mock('@/controllers/tag/tag', () => ({
  TagController: {
    fetchResourceTags: vi.fn(),
    subscribeResourceTags: vi.fn(),
    commitCreateResource: vi.fn(),
    commitDeleteResource: vi.fn(),
    hasUnconfirmedResourceTags: vi.fn(),
    hasUnreadResourceTags: vi.fn(),
    isReadingResourceTags: vi.fn(),
    getResourceTagsReadAt: vi.fn(),
    getOwnModerationTagAt: vi.fn(),
    keepResourceRead: vi.fn(),
    getCachedResourceTags: vi.fn(),
  },
}));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ waitForAuth: vi.fn() }),
}));
vi.mock('@/molecules/TaggedItem/TaggedItem.utils', () => ({ showTagWriteErrorToast: vi.fn() }));

const MODERATOR = 'moderator-pubky';
const VIEWER = 'viewer-pubky';
const URI = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
/** Another link of the video, as its card lists it once Pinakes has read it. */
const SHARE = 'https://youtu.be/dQw4w9WgXcQ';
const NUDITY: NexusTag = { label: 'nudity', taggers: [MODERATOR], taggers_count: 1, relationship: false };

describe('useResourceLinkModeration, a clear link whose tags are read again', () => {
  /** Nexus' answers in order, each given when the test settles it. */
  let answers: ((tags: NexusTag[]) => void)[];
  const statuses: string[] = [];
  const follow = (initial: { spellings?: string[] }) =>
    renderHook(
      ({ spellings }: { spellings?: string[] }) => {
        const moderation = useResourceLinkModeration(URI, { spellings });
        statuses.push(moderation.status);
        return moderation;
      },
      { initialProps: initial },
    );
  const answer = (index: number, tags: NexusTag[]) => act(async () => answers[index](tags));

  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    useAuthStore.setState({ currentUserPubky: null });
    answers = [];
    statuses.length = 0;
    vi.mocked(TagController.subscribeResourceTags).mockReturnValue(() => {});
    vi.mocked(TagController.hasUnconfirmedResourceTags).mockReturnValue(false);
    vi.mocked(TagController.fetchResourceTags).mockImplementation(
      () => new Promise<NexusTag[]>((resolve) => answers.push(resolve)),
    );
    await db.initialize();
    await ModerationModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ currentUserPubky: null });
  });

  it('stays clear while the viewer signs in and out: each read starts over, none holds the media again', async () => {
    const { result } = follow({});
    expect(result.current.status).toBe('pending');
    await answer(0, []);
    await waitFor(() => expect(result.current.status).toBe('clear'));
    statuses.length = 0;

    act(() => useAuthStore.setState({ currentUserPubky: VIEWER }));
    await act(async () => {});

    // Read again for the viewer, not answered yet.
    expect(TagController.fetchResourceTags).toHaveBeenLastCalledWith({ uri: URI, viewerId: VIEWER });
    expect(answers).toHaveLength(2);
    expect(result.current.status).toBe('clear');
    await answer(1, []);

    act(() => useAuthStore.setState({ currentUserPubky: null }));
    await act(async () => {});
    expect(answers).toHaveLength(3);
    await answer(2, []);

    expect(statuses).toEqual(statuses.map(() => 'clear'));
  });

  it('holds only what is new while the card’s other link joins the read, then blurs once that read finds the label', async () => {
    const { result, rerender } = follow({});
    await answer(0, []);
    await waitFor(() => expect(result.current.status).toBe('clear'));
    statuses.length = 0;

    rerender({ spellings: [SHARE] });
    await act(async () => {});

    expect(TagController.fetchResourceTags).toHaveBeenLastCalledWith({ uri: URI, viewerId: null, spellings: [SHARE] });
    expect(result.current).toMatchObject({ status: 'pending', keepsLoaded: true });
    // The moderator tagged the other link.
    await answer(1, [NUDITY]);

    await waitFor(() => expect(result.current.status).toBe('blurred'));
    expect(statuses).not.toContain('clear');
  });
});
