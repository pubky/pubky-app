import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { db } from '@/database/franky/franky';
import type { UseResourceTagsResult } from '@/hooks/useResourceTags/useResourceTags.types';
import { ModerationModel } from '@/models/moderation/moderation';
import { toResourceRecordId } from '@/models/moderation/moderation.helpers';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useResourceLinkModeration } from './useResourceLinkModeration';

const mocks = vi.hoisted(() => ({ useResourceTags: vi.fn() }));

vi.mock('@/hooks/useResourceTags/useResourceTags', () => ({ useResourceTags: mocks.useResourceTags }));

const MODERATOR = 'moderator-pubky';
const URI = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Calendar.jpg';
/** Another spelling of the link, as the footer reads a card's other links along. */
const ALIAS = 'https://commons.wikimedia.org/wiki/File:Calendar.jpg';

const tag = (label: string, taggers: string[]): NexusTag => ({
  label,
  taggers,
  taggers_count: taggers.length,
  relationship: false,
});
const tagsRead = (overrides: Partial<UseResourceTagsResult> = {}): UseResourceTagsResult => ({
  tags: [],
  isLoading: false,
  isError: false,
  isAtReadLimit: false,
  addTag: vi.fn(),
  toggleTag: vi.fn(),
  ...overrides,
});

describe('useResourceLinkModeration', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    mocks.useResourceTags.mockReset().mockReturnValue(tagsRead());
    await db.initialize();
    await ModerationModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsStore.getState().setBlurCensored(true);
  });

  it('reads the link’s tags as its footer does, with the spellings it was given', () => {
    renderHook(() => useResourceLinkModeration(URI, { spellings: [ALIAS] }));

    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(URI, {
      enabled: true,
      spellingsByUri: false,
      spellings: [ALIAS],
    });
  });

  it('passes no spellings when it has none, and the page’s read by link when asked', () => {
    renderHook(() => useResourceLinkModeration(URI, { spellingsByUri: true }));

    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(URI, { enabled: true, spellingsByUri: true });
  });

  it('waits for the card to be on screen, then keeps the read when it scrolls away', () => {
    const { rerender } = renderHook(
      ({ isOnScreen }: { isOnScreen: boolean }) => useResourceLinkModeration(URI, { isOnScreen }),
      { initialProps: { isOnScreen: false } },
    );
    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(URI, expect.objectContaining({ enabled: false }));

    rerender({ isOnScreen: true });
    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(URI, expect.objectContaining({ enabled: true }));

    rerender({ isOnScreen: false });
    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(URI, expect.objectContaining({ enabled: true }));
  });

  it('reads nothing and is clear with no moderation configured', () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(undefined);
    mocks.useResourceTags.mockReturnValue(tagsRead({ isLoading: true }));

    const { result } = renderHook(() => useResourceLinkModeration(URI));

    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(null, expect.objectContaining({ enabled: true }));
    expect(result.current.status).toBe('clear');
  });

  it('reads nothing and is clear without a link', () => {
    const { result } = renderHook(() => useResourceLinkModeration(null));

    expect(mocks.useResourceTags).toHaveBeenLastCalledWith(null, expect.anything());
    expect(result.current.status).toBe('clear');
  });

  it('is pending while the tags are read', async () => {
    mocks.useResourceTags.mockReturnValue(tagsRead({ isLoading: true }));

    const { result } = renderHook(() => useResourceLinkModeration(URI));
    await act(async () => {});

    expect(result.current.status).toBe('pending');
  });

  it('is clear once the tags are read without the moderator’s label', async () => {
    mocks.useResourceTags.mockReturnValue(tagsRead({ tags: [tag('nudity', ['someone-else'])] }));

    const { result } = renderHook(() => useResourceLinkModeration(URI));

    await waitFor(() => expect(result.current.status).toBe('clear'));
  });

  it('is blurred once the tags carry the moderator’s label, and clear after the reveal', async () => {
    mocks.useResourceTags.mockReturnValue(tagsRead({ tags: [tag('nudity', [MODERATOR])] }));

    const { result } = renderHook(() => useResourceLinkModeration(URI, { spellings: [ALIAS] }));
    await waitFor(() => expect(result.current.status).toBe('blurred'));

    act(() => result.current.reveal());

    await waitFor(() => expect(result.current.status).toBe('clear'));
  });

  it('stores the label under its own link and the resource’s', async () => {
    mocks.useResourceTags.mockReturnValue(tagsRead({ tags: [tag('nudity', [MODERATOR])] }));

    renderHook(() => useResourceLinkModeration(URI, { spellings: [ALIAS], spellingsByUri: true, own: ALIAS }));

    await waitFor(async () =>
      expect(
        await ModerationModel.table.bulkGet([toResourceRecordId(URI, URI), toResourceRecordId(ALIAS, URI)]),
      ).toMatchObject([
        { is_blurred: true, link: URI },
        { is_blurred: true, link: URI },
      ]),
    );
  });

  it('is clear when the tags could not be read and no record says otherwise', async () => {
    mocks.useResourceTags.mockReturnValue(tagsRead({ isError: true }));

    const { result } = renderHook(() => useResourceLinkModeration(URI));

    await waitFor(() => expect(result.current.status).toBe('clear'));
  });
});
