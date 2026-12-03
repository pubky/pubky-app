import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import { toModerationResourceScope } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useResourceModeration } from './useResourceModeration';
import type { TResourceModerationTags } from './useResourceModeration.types';

const MODERATOR = 'moderator-pubky';
const URI = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Calendar.jpg';
/** Another spelling of the link, as a card's other links are read along. */
const ALIAS = 'https://commons.wikimedia.org/wiki/File:Calendar.jpg';
const SCOPE = toModerationResourceScope(URI);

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
    // Not before the record was read: another card's wider read may have found the label.
    expect(result.current.status).toBe('pending');
    await waitFor(() => expect(result.current.status).toBe('clear'));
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
    await waitFor(() => expect(result.current.status).toBe('clear'));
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
    await ModerationModel.upsert({
      id: URI,
      type: ModerationType.RESOURCE,
      is_blurred: true,
      created_at: 1,
      scope: SCOPE,
    });
    const moderated = renderHook(() => useResourceModeration(URI, MODERATED));
    const clear = renderHook(() => useResourceModeration('https://example.com/clear.jpg', read([tag('art', ['a'])])));
    // Both records read back (the moderated one blurred, the clear one missing): nothing to write.
    await waitFor(() => expect(moderated.result.current.status).toBe('blurred'));
    await act(async () => {});
    expect(clear.result.current.status).toBe('clear');
    expect(sync).not.toHaveBeenCalled();
  });

  it('gives a record a reveal wrote the read that then finds the label, once', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1 });
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect((await ModerationModel.table.get(URI))!.scope).toEqual(SCOPE));
    await act(async () => {});
    expect(result.current.status).toBe('clear');
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('writes the record once when the tags carry the label and none is stored', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());
    await act(async () => {});
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith(URI, true, SCOPE);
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

  describe('two cards of one resource that read its tags on different links', () => {
    const CLEARED = read([tag('art', ['someone'])]);
    /** Lets the live queries and the writes they start settle. */
    const settle = async () => {
      for (let round = 0; round < 10; round += 1) await act(async () => {});
    };

    it('keeps the record a card found on another spelling when the link alone is read without the label', async () => {
      const sync = vi.spyOn(ModerationController, 'syncResource');
      // The card reads the link with its other spelling, where the moderator's tag is; a link in a
      // post's text reads the written link alone.
      const card = renderHook(() => useResourceModeration(URI, MODERATED, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));

      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));
      await settle();

      expect(card.result.current.status).toBe('blurred');
      expect(textLink.result.current.status).toBe('blurred');
      expect(await ModerationModel.table.get(URI)).toMatchObject({
        is_blurred: true,
        scope: toModerationResourceScope(URI, [ALIAS]),
      });
      // One write, and the narrower read asks for no removal: no write and remove in turn.
      expect(sync).toHaveBeenCalledTimes(1);
      expect(sync).toHaveBeenCalledWith(URI, true, toModerationResourceScope(URI, [ALIAS]));
    });

    it('keeps the resource page’s record, read by link, from a feed card’s read of the same links', async () => {
      const sync = vi.spyOn(ModerationController, 'syncResource');
      const page = renderHook(() =>
        useResourceModeration(URI, MODERATED, { spellings: [ALIAS], spellingsByUri: true }),
      );
      const feedCard = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));

      await waitFor(() => expect(feedCard.result.current.status).toBe('blurred'));
      await settle();

      expect(page.result.current.status).toBe('blurred');
      expect(await ModerationModel.table.get(URI)).toBeTruthy();
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it('shows a reveal made on the narrower card on both', async () => {
      const card = renderHook(() => useResourceModeration(URI, MODERATED, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));

      act(() => textLink.result.current.reveal());

      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      expect(textLink.result.current.status).toBe('clear');
      await settle();
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false });
    });

    it('clears both once the read that found the label comes back without it', async () => {
      let cardTags = MODERATED;
      const card = renderHook(() => useResourceModeration(URI, cardTags, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));

      // The moderator removed the tag: the card's read says so.
      cardTags = CLEARED;
      card.rerender();

      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
      await waitFor(() => expect(textLink.result.current.status).toBe('clear'));
      expect(card.result.current.status).toBe('clear');
    });

    it('settles when a wider read lacks the label an older, narrower answer still has', async () => {
      const sync = vi.spyOn(ModerationController, 'syncResource');
      // The text link's answer is older (the label still on it); the card's wider read came after
      // the moderator removed it and covers the record.
      const textLink = renderHook(() => useResourceModeration(URI, MODERATED));
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());
      const card = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));

      // The wider read removes the record once; the older answer writes it again; nothing follows.
      const removals = () => sync.mock.calls.filter(([, isModerated]) => !isModerated);
      await waitFor(() => expect(removals()).toHaveLength(1));
      await waitFor(() => expect(sync).toHaveBeenCalledTimes(3));
      await settle();

      expect(sync).toHaveBeenCalledTimes(3);
      expect(removals()).toHaveLength(1);
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true, scope: SCOPE });
      expect(card.result.current.status).toBe('clear');
      expect(textLink.result.current.status).toBe('blurred');
    });
  });

  it('is clear for no URI', () => {
    const { result } = renderHook(() => useResourceModeration(null, LOADING));
    expect(result.current.status).toBe('clear');
  });
});
