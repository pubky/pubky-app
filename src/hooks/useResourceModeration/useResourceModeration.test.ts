import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import { ModerationType } from '@/models/moderation/moderation.schema';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useResourceModeration } from './useResourceModeration';
import type { TResourceModerationTags } from './useResourceModeration.types';

const MODERATOR = 'moderator-pubky';
const URI = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Calendar.jpg';

const tag = (label: string, taggers: string[]): NexusTag => ({
  label,
  taggers,
  taggers_count: taggers.length,
  relationship: false,
});
const read = (tags: NexusTag[], isAtReadLimit = false): TResourceModerationTags => ({
  tags,
  isLoading: false,
  isError: false,
  isAtReadLimit,
});
const LOADING: TResourceModerationTags = { tags: [], isLoading: true, isError: false, isAtReadLimit: false };
const MODERATED = read([tag('nudity', [MODERATOR])]);

describe('useResourceModeration', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    await db.initialize();
    await ModerationModel.table.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsStore.getState().setBlurCensored(true);
  });

  it('is pending while the tags are read', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, LOADING));
    expect(result.current.status).toBe('pending');
    // Still pending once the (missing) record was read: the tags decide.
    await act(async () => {});
    expect(result.current.status).toBe('pending');
  });

  it('is clear at once with no moderation id configured, without waiting for the tags', () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(undefined);
    const { result } = renderHook(() => useResourceModeration(URI, LOADING));
    expect(result.current.status).toBe('clear');
  });

  it('is clear when the tags carry no moderator tag', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('nudity', ['someone-else'])])));
    expect(result.current.status).toBe('clear');
    await act(async () => {});
    expect(await ModerationModel.table.get(URI)).toBeUndefined();
  });

  it('is clear after a failed tag read', async () => {
    const { result } = renderHook(() =>
      useResourceModeration(URI, { tags: [], isLoading: false, isError: true, isAtReadLimit: false }),
    );
    await waitFor(() => expect(result.current.status).toBe('clear'));
  });

  it('blurs a moderated resource and stores its record', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    expect(result.current.status).toBe('blurred');
    await waitFor(async () =>
      expect(await ModerationModel.table.get(URI)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: true }),
    );
    expect(result.current.status).toBe('blurred');
  });

  it('is clear at once when the viewer switched blur off', () => {
    useSettingsStore.getState().setBlurCensored(false);
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    expect(result.current.status).toBe('clear');
  });

  it('reveals on tap and keeps the record revealed', async () => {
    const { result, unmount } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());

    act(() => result.current.reveal());

    expect(result.current.status).toBe('clear');
    await waitFor(async () => expect((await ModerationModel.table.get(URI))!.is_blurred).toBe(false));
    unmount();

    // Another card of the resource, later: still revealed, the record kept.
    const again = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(() => expect(again.result.current.status).toBe('clear'));
    expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false });
  });

  it('blurs from a stored record while the tags are read again', async () => {
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: true, created_at: 1 });
    const { result } = renderHook(() => useResourceModeration(URI, LOADING));
    await waitFor(() => expect(result.current.status).toBe('blurred'));
  });

  it('removes the record once the moderator tag is gone', async () => {
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: true, created_at: 1 });
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])])));
    expect(result.current.status).toBe('clear');
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
  });

  it('follows a reveal made on another card', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());
    expect(result.current.status).toBe('blurred');

    await act(async () => {
      await ModerationModel.update(URI, { is_blurred: false });
    });

    await waitFor(() => expect(result.current.status).toBe('clear'));
  });

  it('writes nothing while the stored record agrees with the tags', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: true, created_at: 1 });
    const moderated = renderHook(() => useResourceModeration(URI, MODERATED));
    const clear = renderHook(() => useResourceModeration('https://example.com/clear.jpg', read([tag('art', ['a'])])));
    // Both records read back (the moderated one blurred, the clear one missing): nothing to write.
    await waitFor(() => expect(moderated.result.current.status).toBe('blurred'));
    await act(async () => {});
    expect(clear.result.current.status).toBe('clear');
    expect(sync).not.toHaveBeenCalled();
  });

  it('writes the record once when the tags carry the label and none is stored', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());
    await act(async () => {});
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith(URI, true);
  });

  it('keeps the record when an answer cut at the read limit lacks the label', async () => {
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: true, created_at: 1 });
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
    await waitFor(() => expect(result.current.status).toBe('blurred'));
    await act(async () => {});
    expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true });
  });

  it('is clear for an answer cut at the read limit with no record', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
    await waitFor(() => expect(result.current.status).toBe('clear'));
    expect(await ModerationModel.table.get(URI)).toBeUndefined();
  });

  it('keeps a reveal made before the record was first written', async () => {
    const first = renderHook(() => useResourceModeration(URI, MODERATED));
    // The tap lands at once, before the tags' answer was stored.
    act(() => first.result.current.reveal());
    expect(first.result.current.status).toBe('clear');
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));
    first.unmount();

    const again = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(() => expect(again.result.current.status).toBe('clear'));
    await act(async () => {});
    expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false });
  });

  it('is clear for no URI', () => {
    const { result } = renderHook(() => useResourceModeration(null, LOADING));
    expect(result.current.status).toBe('clear');
  });
});
