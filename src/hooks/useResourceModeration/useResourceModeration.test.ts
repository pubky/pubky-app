import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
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
    // Not before the record was read: it may say the viewer revealed it.
    expect(result.current.status).toBe('pending');
    await waitFor(() => expect(result.current.status).toBe('blurred'));
    await waitFor(async () =>
      expect(await ModerationModel.table.get(URI)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: true }),
    );
    expect(result.current.status).toBe('blurred');
  });

  it('ends the reveals of a link read without the label, not where a newer answer of it has the label', async () => {
    const end = vi.spyOn(ModerationController, 'endResourceLabel').mockResolvedValue(undefined);
    vi.spyOn(TagController, 'hasUnreadResourceTags').mockReturnValue(false);
    const newest = vi.spyOn(TagController, 'getCachedResourceTags').mockReturnValue(MODERATED.tags);
    // The card's own tags stand still while a tag of the viewer's is written, and are then handed over again
    const { rerender } = renderHook((tags: TResourceModerationTags) => useResourceModeration(URI, tags), {
      initialProps: read([]),
    });
    await act(async () => {});
    expect(end).not.toHaveBeenCalled();

    newest.mockReturnValue([]);
    rerender(read([]));
    await waitFor(() => expect(end).toHaveBeenCalledWith([URI], {}));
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

  it('is never blurred, not for a moment, where the viewer revealed it: pending until the record is read', async () => {
    await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1 });
    const seen: string[] = [];
    // The tags are known at once (the shared read another card started); the record is read after.
    const { result } = renderHook(() => {
      const moderation = useResourceModeration(URI, MODERATED);
      seen.push(moderation.status);
      return moderation;
    });
    expect(result.current.status).toBe('pending');
    await waitFor(() => expect(result.current.status).toBe('clear'));
    await act(async () => {});
    expect(seen).not.toContain('blurred');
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
    expect(sync).toHaveBeenCalledWith(URI, true, SCOPE, [], {});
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

  describe('a tap on a card that stays mounted', () => {
    const CLEARED = read([tag('art', ['someone'])]);

    it('blurs the card again when the label it revealed was removed and is set again', async () => {
      let tags = MODERATED;
      const seen: string[] = [];
      const { result, rerender } = renderHook(() => {
        const moderation = useResourceModeration(URI, tags);
        seen.push(moderation.status);
        return moderation;
      });
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      act(() => result.current.reveal());
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));
      const revealedFrom = seen.length;

      // The moderator removed the tag: this read covers the record and removes it, the reveal with it.
      tags = CLEARED;
      rerender();
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
      await act(async () => {});
      // Revealed, then without the label: clear all the way.
      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));

      // The same tag again, later: the new record says blurred, and so does the card that was tapped.
      tags = MODERATED;
      rerender();
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true }));

      // And a tap reveals it again.
      act(() => result.current.reveal());
      expect(result.current.status).toBe('clear');
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));
    });

    it('blurs it again also where another card’s read removed the record first', async () => {
      let tags = MODERATED;
      const tapped = renderHook(() => useResourceModeration(URI, tags));
      await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
      act(() => tapped.result.current.reveal());
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));

      // Its tags are read again; meanwhile a wider card's read, without the label, removes the record.
      tags = LOADING;
      tapped.rerender();
      const other = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
      tags = CLEARED;
      tapped.rerender();
      await act(async () => {});
      expect(tapped.result.current.status).toBe('clear');
      other.unmount();

      tags = MODERATED;
      tapped.rerender();
      await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
    });

    it.each([
      ['cut at the read limit', read([tag('art', ['someone'])], true)],
      ['failed', { tags: [], isLoading: false, isError: true, isAtReadLimit: false }],
    ])(
      'blurs it again where its own read was %s and another card’s read removed the record',
      async (_, ownRead: TResourceModerationTags) => {
        let wideTags = MODERATED;
        // A wider card found the label; the tapped card's own read proves nothing about it.
        const other = renderHook(() => useResourceModeration(URI, wideTags, { spellings: [ALIAS] }));
        const seen: string[] = [];
        const tapped = renderHook(() => {
          const moderation = useResourceModeration(URI, ownRead);
          seen.push(moderation.status);
          return moderation;
        });
        await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
        const revealedFrom = seen.length;
        act(() => tapped.result.current.reveal());
        await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));

        // The moderator removed the tag: the wider card's read removes the record, the reveal with it.
        wideTags = CLEARED;
        other.rerender();
        await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
        await act(async () => {});
        // From the tap on, through the reveal read back and the label gone: clear all the way.
        expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));

        // The same tag again, later: the new record says blurred, on both cards.
        wideTags = MODERATED;
        other.rerender();
        await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true }));
        await waitFor(() => expect(other.result.current.status).toBe('blurred'));
        await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
      },
    );

    it('keeps the tap where its own read still carries the label another card’s read removed', async () => {
      const seen: string[] = [];
      // A card mounted for long: its answer is older, the label still on it.
      const tapped = renderHook(() => {
        const moderation = useResourceModeration(URI, MODERATED);
        seen.push(moderation.status);
        return moderation;
      });
      await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
      const revealedFrom = seen.length;
      act(() => tapped.result.current.reveal());
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));

      // A fresher, wider card's read, without the label, covers the record and removes it.
      const other = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));
      await waitFor(() => expect(other.result.current.status).toBe('clear'));
      for (let round = 0; round < 10; round += 1) await act(async () => {});

      // The tapped card's own read still has the label: its tap holds, clear in every render.
      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));
      expect(tapped.result.current.status).toBe('clear');
    });

    it('keeps the tap while its own read is loading and another card’s read removes the record', async () => {
      let wideTags = MODERATED;
      let tags = LOADING;
      const other = renderHook(() => useResourceModeration(URI, wideTags, { spellings: [ALIAS] }));
      const seen: string[] = [];
      // Its tags are read again (the viewer signed in, its other links arrived): blurred by the record.
      const tapped = renderHook(() => {
        const moderation = useResourceModeration(URI, tags);
        seen.push(moderation.status);
        return moderation;
      });
      await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
      const revealedFrom = seen.length;
      act(() => tapped.result.current.reveal());
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));

      // The wider card's read, without the label, removes the record while this one is still read.
      wideTags = CLEARED;
      other.rerender();
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
      await act(async () => {});
      // Its read comes back with the label (older than the other's): the tap holds, clear in every render.
      tags = MODERATED;
      tapped.rerender();
      for (let round = 0; round < 10; round += 1) await act(async () => {});

      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));
      expect(tapped.result.current.status).toBe('clear');
    });

    it('keeps the tap while the tags are read again and still carry the label', async () => {
      let tags = MODERATED;
      const seen: string[] = [];
      const { result, rerender } = renderHook(() => {
        const moderation = useResourceModeration(URI, tags);
        seen.push(moderation.status);
        return moderation;
      });
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      act(() => result.current.reveal());
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false }));
      const created = (await ModerationModel.table.get(URI))!.created_at;
      const revealedFrom = seen.length;

      tags = LOADING;
      rerender();
      await act(async () => {});
      tags = MODERATED;
      rerender();
      await act(async () => {});

      // A refresh with the label keeps the reveal and the record as written.
      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false, created_at: created });
    });

    it('keeps the tap while a narrower read is without the label a wider one found', async () => {
      const card = renderHook(() => useResourceModeration(URI, MODERATED, { spellings: [ALIAS] }));
      const seen: string[] = [];
      const textLink = renderHook(() => {
        const moderation = useResourceModeration(URI, CLEARED);
        seen.push(moderation.status);
        return moderation;
      });
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));
      const tappedFrom = seen.length;

      act(() => textLink.result.current.reveal());
      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      await act(async () => {});

      // Its read proves nothing about the label: the tap holds until the record says the same.
      expect(seen.slice(tappedFrom)).toEqual(seen.slice(tappedFrom).map(() => 'clear'));
    });

    it('writes no reveal when a covering read removed the record between the tap and its write', async () => {
      const wide = toModerationResourceScope(URI, [ALIAS]);
      // Blurred by the record a wider card's read wrote: its own read, cut at the limit, is without the label.
      await ModerationController.syncResource(URI, true, wide);
      const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      const write = ModerationController.revealResource.bind(ModerationController);
      const reveal = vi.spyOn(ModerationController, 'revealResource').mockImplementationOnce(async (...args) => {
        // The wider card's read comes back without the label and removes the record first.
        await ModerationController.syncResource(URI, false, wide);
        return write(...args);
      });

      act(() => result.current.reveal());
      expect(result.current.status).toBe('clear');
      await act(async () => {
        await reveal.mock.results[0].value;
      });

      // Nothing was left to reveal: no record of a reveal stays behind.
      expect(reveal).toHaveBeenCalledWith(URI, null, false, [], undefined);
      expect(await ModerationModel.table.get(URI)).toBeUndefined();

      // The label set again later is stored blurred, for every card that reads the record.
      await act(async () => {
        await ModerationController.syncResource(URI, true, wide);
      });
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true });
    });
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
      expect(sync).toHaveBeenCalledWith(URI, true, toModerationResourceScope(URI, [ALIAS]), [], {});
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

  describe('a reveal on another link of the resource', () => {
    /** A share link of the resource, as a post wrote it: its card reads the card's own link (`URI`) along. */
    const WRITTEN = 'https://commons.wikimedia.org/wiki/File:Calendar.jpg?uselang=en';
    const revealed = (id: string) => ModerationModel.table.get(id).then((stored) => stored?.is_blurred === false);
    /** Lets the live queries and the writes they start settle. */
    const settle = async () => {
      for (let round = 0; round < 10; round += 1) await act(async () => {});
    };

    it('shows on the resource page, which reads the card’s own link and does not know the written one', async () => {
      const card = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI, ALIAS], own: URI }));
      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeTruthy());

      act(() => card.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      card.unmount();

      // The card's title opens the page of the card's own link.
      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      await waitFor(() => expect(page.result.current.status).toBe('clear'));
      await act(async () => {});
      expect(page.result.current.status).toBe('clear');
      // Kept under the written link and the card's own, under no other link read along.
      expect(await ModerationModel.table.get(ALIAS)).toBeUndefined();
      expect(await ModerationModel.table.count()).toBe(2);
    });

    it('shows on a post’s card a reveal made on the page of the card’s own link', async () => {
      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      const card = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeTruthy());
      await waitFor(() => expect(card.result.current.status).toBe('blurred'));

      act(() => page.result.current.reveal());

      // Followed reactively, and kept on the card's link for the cards that read that link alone.
      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      const textLink = renderHook(() => useResourceModeration(WRITTEN, read([tag('art', ['someone'])])));
      await waitFor(() => expect(textLink.result.current.status).toBe('clear'));
    });

    it('shows on the resource page a reveal made before the card, and so its own link, was read', async () => {
      // The link's own preview shows first: the card's own link is not known yet.
      const card = renderHook(
        ({ own }: { own: string | null }) => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own }),
        { initialProps: { own: null as string | null } },
      );
      await waitFor(() => expect(card.result.current.status).toBe('blurred'));
      act(() => card.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      expect(await ModerationModel.table.get(URI)).toBeUndefined();

      // The card arrives: the reveal is kept under its own link too.
      card.rerender({ own: URI });
      await waitFor(async () => expect(await revealed(URI)).toBe(true));
      expect(card.result.current.status).toBe('clear');
      card.unmount();

      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      await waitFor(() => expect(page.result.current.status).toBe('clear'));
    });

    it('reads the record and the reveal under the own link together: neither read waits for the other', async () => {
      // Neither read answers: the second is issued with the first, in the live query's own turn
      // (docs/local-first.md, "a dependent read"), not once the first has come back.
      const asked: string[] = [];
      vi.spyOn(ModerationController, 'getResourceRecord').mockImplementation((id) => {
        asked.push(id);
        return new Promise(() => {});
      });

      renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(asked).toContain(WRITTEN));
      await settle();

      expect(asked).toEqual([WRITTEN, URI]);
    });

    it('stays blurred for a reveal of another resource', async () => {
      await ModerationModel.upsert({ id: ALIAS, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1 });
      const { result } = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeTruthy());
      await act(async () => {});
      expect(result.current.status).toBe('blurred');
    });

    it('stays blurred for a reveal of another resource whose card only shares a spelling', async () => {
      // Two links the moderator labelled, each with its own card; both cards list `ALIAS` among their links.
      const OTHER = 'https://example.org/calendar';
      const OTHER_OWN = 'https://example.org/calendar/full';
      const first = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI, ALIAS], own: URI }));
      const second = renderHook(() =>
        useResourceModeration(OTHER, MODERATED, { spellings: [OTHER_OWN, ALIAS], own: OTHER_OWN }),
      );
      await waitFor(() => expect(first.result.current.status).toBe('blurred'));
      await waitFor(async () => expect(await ModerationModel.table.get(OTHER)).toBeTruthy());

      act(() => first.result.current.reveal());
      await waitFor(async () => expect(await revealed(URI)).toBe(true));
      await settle();

      expect(first.result.current.status).toBe('clear');
      expect(second.result.current.status).toBe('blurred');
      expect(await ModerationModel.table.get(OTHER)).toMatchObject({ is_blurred: true });
      expect(await ModerationModel.table.get(ALIAS)).toBeUndefined();
    });

    it('is never blurred, not for a moment, on a card whose record is blurred and whose own link is revealed', async () => {
      await ModerationModel.upsert({ id: WRITTEN, type: ModerationType.RESOURCE, is_blurred: true, created_at: 1 });
      await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1 });
      const seen: string[] = [];
      // The link's own card first (a slow read: no card, so no own link yet), then its card.
      const { result, rerender } = renderHook(
        ({ own }: { own: string | null }) => {
          const moderation = useResourceModeration(WRITTEN, LOADING, own ? { spellings: [own], own } : {});
          seen.push(moderation.status);
          return moderation;
        },
        { initialProps: { own: null as string | null } },
      );
      await waitFor(() => expect(result.current.status).toBe('blurred'));

      seen.length = 0;
      rerender({ own: URI });
      // The reveal on the own link is not read yet: not known, so not blurred.
      expect(result.current.status).toBe('pending');
      await waitFor(() => expect(result.current.status).toBe('clear'));
      expect(seen).not.toContain('blurred');
    });

    describe('a blur stored on the own link', () => {
      const CLEARED = read([tag('art', ['someone'])]);
      const storeOwn = (byUri = false) =>
        ModerationModel.upsert({
          id: URI,
          type: ModerationType.RESOURCE,
          is_blurred: true,
          created_at: 1,
          scope: toModerationResourceScope(URI, [], byUri),
        });

      it('is never clear, not for a moment, where the own link arrives with the tags already answered', async () => {
        await storeOwn();
        const records = vi.spyOn(ModerationController, 'getResourceRecord');
        const seen: string[] = [];
        const { result, rerender } = renderHook(
          ({ own }: { own: string | null }) => {
            // As a Nexus without `by_ids` answers: the own link is not asked for.
            const tags: TResourceModerationTags = own ? { ...CLEARED, partial: 'settled' } : LOADING;
            const moderation = useResourceModeration(WRITTEN, tags, own ? { spellings: [own], own } : {});
            seen.push(moderation.status);
            return moderation;
          },
          { initialProps: { own: null as string | null } },
        );
        // The link's own record is read (there is none), and that answer is in the card
        await waitFor(() => expect(records).toHaveBeenCalledWith(WRITTEN));
        await act(async () => {
          await records.mock.results[0].value;
          await new Promise((resolve) => setTimeout(resolve, 20));
        });
        expect(result.current.status).toBe('pending');

        rerender({ own: URI });
        await waitFor(() => expect(result.current.status).toBe('blurred'));
        expect(seen).not.toContain('clear');
      });

      it('ends with a full answer of both links without the label, also where the page found it by link', async () => {
        await storeOwn(true);
        const { result } = renderHook(() => useResourceModeration(WRITTEN, CLEARED, { spellings: [URI], own: URI }));
        await waitFor(() => expect(result.current.status).toBe('clear'));
        await settle();
        expect(result.current.status).toBe('clear');
        // The page's own read removes its record, as for every narrower read
        expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true });
      });
    });

    it('forgets the reveal kept under the own link with the record once the label is gone', async () => {
      let tags = MODERATED;
      const card = renderHook(() => useResourceModeration(WRITTEN, tags, { spellings: [URI], own: URI }));
      await waitFor(() => expect(card.result.current.status).toBe('blurred'));
      act(() => card.result.current.reveal());
      await waitFor(async () => expect(await revealed(URI)).toBe(true));

      // The moderator removed the tag: the card's read, which found it, says so.
      tags = read([tag('art', ['someone'])]);
      card.rerender();
      await waitFor(async () => expect(await ModerationModel.table.count()).toBe(0));
      card.unmount();

      // Tagged again later: blurred again, not revealed through a record left under the own link.
      const again = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(again.result.current.status).toBe('blurred'));
      await settle();
      expect(again.result.current.status).toBe('blurred');
    });

    it('keeps the own link’s record of a wider read (the page’s, by link) when the card’s read lacks the label', async () => {
      const pageScope = toModerationResourceScope(URI, [], true);
      await ModerationModel.upsert({
        id: URI,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: pageScope,
      });
      await ModerationModel.upsert({
        id: WRITTEN,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: toModerationResourceScope(WRITTEN, [URI]),
      });
      const card = renderHook(() =>
        useResourceModeration(WRITTEN, read([tag('art', ['someone'])]), { spellings: [URI], own: URI }),
      );

      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeUndefined());
      await settle();
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: false, scope: pageScope });
      expect(card.result.current.status).toBe('clear');
    });

    it('keeps no reveal on the own link it learns once the label was removed', async () => {
      // Revealed while the link's card was not read yet: the reveal is under the written link alone.
      const first = renderHook(() => useResourceModeration(WRITTEN, MODERATED));
      await waitFor(() => expect(first.result.current.status).toBe('blurred'));
      act(() => first.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      first.unmount();

      // Opened again after the moderator removed the label, now with its card and so its own link.
      const reopened = renderHook(() =>
        useResourceModeration(WRITTEN, read([tag('art', ['someone'])]), { spellings: [URI], own: URI }),
      );
      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeUndefined());
      await settle();
      expect(await ModerationModel.table.count()).toBe(0);
      reopened.unmount();

      // Labelled again later: blurred again, on the card and on the resource's page.
      const again = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      await waitFor(() => expect(again.result.current.status).toBe('blurred'));
      await waitFor(() => expect(page.result.current.status).toBe('blurred'));
      await settle();
      expect(again.result.current.status).toBe('blurred');
      expect(page.result.current.status).toBe('blurred');
    });

    it('keeps no reveal of the own link on the written one once the label was removed', async () => {
      // Blurred under the written link, revealed under the resource's own link (on its page).
      await ModerationModel.upsert({
        id: WRITTEN,
        type: ModerationType.RESOURCE,
        is_blurred: true,
        created_at: 1,
        scope: toModerationResourceScope(WRITTEN),
      });
      await ModerationModel.upsert({ id: URI, type: ModerationType.RESOURCE, is_blurred: false, created_at: 1 });

      // The card's read, which covers both records, is without the label: both go.
      const card = renderHook(() =>
        useResourceModeration(WRITTEN, read([tag('art', ['someone'])]), { spellings: [URI], own: URI }),
      );
      await waitFor(async () => expect(await ModerationModel.table.get(WRITTEN)).toBeUndefined());
      await settle();
      expect(await ModerationModel.table.count()).toBe(0);
      card.unmount();

      // A link in a post's text, labelled again later: blurred, not revealed by a copy of the removed reveal.
      const textLink = renderHook(() => useResourceModeration(WRITTEN, MODERATED));
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));
      await settle();
      expect(textLink.result.current.status).toBe('blurred');
    });

    it('copies no reveal another card’s read removed before the copy is written', async () => {
      // Revealed under the written link before the own link was known.
      await ModerationModel.upsert({
        id: WRITTEN,
        type: ModerationType.RESOURCE,
        is_blurred: false,
        created_at: 1,
        scope: toModerationResourceScope(WRITTEN),
      });
      const write = ModerationController.copyResourceReveal.bind(ModerationController);
      const copy = vi.spyOn(ModerationController, 'copyResourceReveal').mockImplementationOnce(async (...args) => {
        // A covering read on another card comes back without the label and removes the reveal first.
        await ModerationController.syncResource(WRITTEN, false, toModerationResourceScope(WRITTEN, [URI]));
        return write(...args);
      });

      // Its tags are still being read: the stored reveal is all this card knows.
      renderHook(() => useResourceModeration(WRITTEN, LOADING, { spellings: [URI], own: URI }));
      await waitFor(() => expect(copy).toHaveBeenCalledWith(WRITTEN, URI));
      await act(async () => {
        await copy.mock.results[0].value;
      });
      await settle();

      expect(await ModerationModel.table.count()).toBe(0);
    });

    it('forgets a share link’s reveal when the resource page removes the record, so a fresh blur stays after remount', async () => {
      // 1. Reveal card A with { spellings: [B], own: B } and unmount it: both links store the reveal.
      const card = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(card.result.current.status).toBe('blurred'));
      act(() => card.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      await waitFor(async () => expect(await revealed(URI)).toBe(true));
      card.unmount();

      // 2. Page B reads the label, then an empty result covering both links.
      let pageTags = MODERATED;
      const page = renderHook(() =>
        useResourceModeration(URI, pageTags, { spellings: [WRITTEN], spellingsByUri: true }),
      );
      // The card's read found it first, on the same links.
      await waitFor(async () =>
        expect((await ModerationModel.table.get(URI))?.scope).toEqual(toModerationResourceScope(URI, [WRITTEN])),
      );
      pageTags = read([]);
      page.rerender();
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeUndefined());
      await settle();

      // 3. Reapply the label: B becomes blurred, and remounting A keeps both blurred without undoing it.
      pageTags = MODERATED;
      page.rerender();
      await waitFor(() => expect(page.result.current.status).toBe('blurred'));

      const reopened = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(reopened.result.current.status).toBe('blurred'));
      await settle();

      expect(page.result.current.status).toBe('blurred');
      expect(reopened.result.current.status).toBe('blurred');
      expect(await ModerationModel.table.get(WRITTEN)).toMatchObject({ is_blurred: true });
      expect(await ModerationModel.table.get(URI)).toMatchObject({ is_blurred: true });
    });
  });

  /**
   * Every stored answer under the link and under the resource's own link, against every answer of the tags: what
   * shows, what is left stored, and what a label set again finds, in the mounted card and in a new one.
   */
  describe('the records of a link and its own link, by the tags’ answer', () => {
    const LINK = 'https://share.example/song';
    const FAR = 'https://far.example/song';
    type TStored =
      | 'none'
      | 'blurred'
      | 'revealed'
      | 'revealed, before a read was stored'
      | 'blurred, by a wider read'
      | 'revealed, of a wider read';
    type TAnswer = 'labelled' | 'complete, without the label' | 'of some links' | 'cut' | 'failed';
    const ANSWERS: Record<TAnswer, TResourceModerationTags> = {
      labelled: MODERATED,
      'complete, without the label': read([]),
      'of some links': { ...read([]), partial: 'settled' },
      cut: read([], true),
      failed: { ...read([]), isError: true },
    };
    const UNDER_LINK: TStored[] = ['none', 'blurred', 'revealed', 'revealed, before a read was stored'];
    const UNDER_OWN: TStored[] = [
      'none',
      'blurred',
      'revealed',
      'revealed, before a read was stored',
      'blurred, by a wider read',
      'revealed, of a wider read',
    ];
    const isWide = (stored: TStored) => stored.includes('wider');
    const store = async (id: string, stored: TStored) => {
      if (stored === 'none') return;
      // A tap's own record names no read
      const scope = stored.includes('before') ? undefined : toModerationResourceScope(id, isWide(stored) ? [FAR] : []);
      await ModerationModel.upsert({
        id,
        type: ModerationType.RESOURCE,
        is_blurred: stored.startsWith('blurred'),
        created_at: 1,
        scope,
      });
    };
    const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 15)));
    const mount = (tags: TResourceModerationTags, own: string | null = URI) => {
      const seen: string[] = [];
      const hook = renderHook(
        (props: { tags: TResourceModerationTags; own: string | null }) => {
          const moderation = useResourceModeration(LINK, props.tags, {
            spellings: props.own ? [props.own] : [],
            own: props.own,
          });
          seen.push(moderation.status);
          return moderation;
        },
        { initialProps: { tags, own } },
      );
      return { ...hook, seen };
    };
    /** Clear by a reveal under either link; else blurred by the label, or by a record this answer does not cover. */
    const expected = (link: TStored, own: TStored, answer: TAnswer) => {
      const left = answer === 'complete, without the label' ? (isWide(own) ? own : 'none') : null;
      const isRevealed = link.startsWith('revealed') || own.startsWith('revealed');
      const isBlurred =
        answer === 'labelled' || (left ?? own).startsWith('blurred') || (left === null && link === 'blurred');
      return { status: !isRevealed && isBlurred ? 'blurred' : 'clear', left, isRevealed };
    };
    const TABLE = UNDER_LINK.flatMap((link) =>
      UNDER_OWN.flatMap((own) => (Object.keys(ANSWERS) as TAnswer[]).map((answer) => [link, own, answer] as const)),
    );

    it.each(TABLE)('%s under the link, %s under its own, an answer %s', async (link, own, answer) => {
      await store(LINK, link);
      await store(URI, own);
      const { status, left, isRevealed } = expected(link, own, answer);
      const card = mount(ANSWERS[answer]);
      await waitFor(() => expect(card.result.current.status).toBe(status));
      await settle();
      expect(card.result.current.status).toBe(status);
      if (status === 'blurred') expect(card.seen).not.toContain('clear');
      else expect(card.seen).not.toContain('blurred');
      if (left === 'none') expect(await ModerationModel.table.count()).toBe(0);
      else if (left !== null) expect(await ModerationModel.table.get(URI)).toBeTruthy();

      // Labelled again: only a reveal no answer has ended still shows it, here and in a card opened later
      const again = left === 'none' || !isRevealed ? 'blurred' : 'clear';
      card.rerender({ tags: MODERATED, own: URI });
      await settle();
      await waitFor(() => expect(card.result.current.status).toBe(again));
      card.unmount();
      const reopened = mount(MODERATED);
      await waitFor(() => expect(reopened.result.current.status).toBe(again));
      await settle();
      expect(reopened.result.current.status).toBe(again);
    });

    // The own link arrives with the card, on a link already found clear: nothing of the card shows before a blur
    it.each(
      UNDER_OWN.flatMap((own) =>
        (Object.keys(ANSWERS) as TAnswer[]).flatMap((answer) => [
          [own, answer, 'at once'] as const,
          [own, answer, 'after it is read'] as const,
        ]),
      ),
    )('%s under an own link that arrives late, an answer %s, %s', async (own, answer, when) => {
      await store(URI, own);
      const { status } = expected('none', own, answer);
      const card = mount(read([]), null);
      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      card.seen.length = 0;

      if (when === 'after it is read') {
        card.rerender({ tags: LOADING, own: URI });
        await settle();
      }
      card.rerender({ tags: ANSWERS[answer], own: URI });
      await waitFor(() => expect(card.result.current.status).toBe(status));
      await settle();
      expect(card.result.current.status).toBe(status);
      // While the tags are read, a stored blur says so
      const isBlurredMeanwhile = when === 'after it is read' && own.startsWith('blurred');
      if (status === 'blurred') expect(card.seen).not.toContain('clear');
      else if (!isBlurredMeanwhile) expect(card.seen).not.toContain('blurred');
    });
  });

  describe('a settled answer while the link’s tags are read again', () => {
    /** Every status the hook answered, in order. */
    const follow = (initial: { uri: string; tags: TResourceModerationTags; spellings?: string[]; own?: string }) => {
      const seen: string[] = [];
      const hook = renderHook(
        ({ uri, tags, spellings, own }: typeof initial) => {
          const moderation = useResourceModeration(uri, tags, { spellings, own });
          seen.push(moderation.status);
          return moderation;
        },
        { initialProps: initial },
      );
      return { ...hook, seen };
    };

    it('holds what a spelling more brings until it is read, then stays clear until a read finds the label', async () => {
      const { result, rerender, seen } = follow({ uri: URI, tags: read([]) });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      seen.length = 0;

      // The card's other link arrived: the footer's read starts over on both.
      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS] });
      await act(async () => {});
      expect(seen).toEqual(seen.map(() => 'pending'));
      expect(result.current.keepsLoaded).toBe(true);

      rerender({ uri: URI, tags: read([]), spellings: [ALIAS] });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      expect(result.current.keepsLoaded).toBeUndefined();
      seen.length = 0;

      // Known now: gone with its card and back, it holds nothing.
      rerender({ uri: URI, tags: LOADING });
      await act(async () => {});
      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS] });
      await act(async () => {});
      expect(seen).toEqual(seen.map(() => 'clear'));

      // Read again (the viewer signed in): only a read that finds the label blurs it.
      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS] });
      await act(async () => {});
      rerender({ uri: URI, tags: MODERATED, spellings: [ALIAS] });
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      expect(seen).not.toContain('pending');
    });

    it('holds what the resource’s own link brings until its tags and record are read, and keeps what was loaded', async () => {
      const { result, rerender, seen } = follow({ uri: URI, tags: read([]) });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      expect(result.current.keepsLoaded).toBeUndefined();
      seen.length = 0;

      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS], own: ALIAS });
      await act(async () => {});
      expect(seen).toEqual(seen.map(() => 'pending'));
      expect(result.current.keepsLoaded).toBe(true);
      rerender({ uri: URI, tags: read([]), spellings: [ALIAS], own: ALIAS });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      seen.length = 0;

      // Known now: read again, or gone with its card, it takes nothing away
      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS], own: ALIAS });
      await act(async () => {});
      rerender({ uri: URI, tags: LOADING });
      await act(async () => {});
      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS], own: ALIAS });
      await act(async () => {});
      expect(seen).toEqual(seen.map(() => 'clear'));
    });

    it('stays blurred, never a plain place in between, while a blurred link’s tags are read again', async () => {
      const { result, rerender, seen } = follow({ uri: URI, tags: MODERATED });
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      await waitFor(async () => expect(await ModerationModel.table.get(URI)).toBeTruthy());
      seen.length = 0;

      rerender({ uri: URI, tags: LOADING, spellings: [ALIAS] });
      await act(async () => {});
      rerender({ uri: URI, tags: MODERATED, spellings: [ALIAS] });
      await act(async () => {});

      expect(seen).toEqual(seen.map(() => 'blurred'));
    });

    it('starts again, pending, for another link', async () => {
      const other = 'https://example.org/another.jpg';
      const { result, rerender } = follow({ uri: URI, tags: read([]) });
      await waitFor(() => expect(result.current.status).toBe('clear'));

      rerender({ uri: other, tags: LOADING });
      expect(result.current.status).toBe('pending');
      await act(async () => {});
      expect(result.current.status).toBe('pending');

      // Back on the first link, whose tags are read anew: its earlier answer is not kept across another link.
      rerender({ uri: URI, tags: LOADING });
      await act(async () => {});
      expect(result.current.status).toBe('pending');
    });

    it('keeps no answer the tags never gave: blur switched on again before they are read is pending', async () => {
      useSettingsStore.getState().setBlurCensored(false);
      const { result } = follow({ uri: URI, tags: LOADING });
      await act(async () => {});
      expect(result.current.status).toBe('clear');

      act(() => useSettingsStore.getState().setBlurCensored(true));

      expect(result.current.status).toBe('pending');
    });

    it('blurs a clear link at once when a record of the label is found while its tags are read again', async () => {
      const { result, rerender, seen } = follow({ uri: URI, tags: read([]) });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      seen.length = 0;

      rerender({ uri: URI, tags: LOADING });
      await act(async () => {});
      expect(seen).toEqual(seen.map(() => 'clear'));
      // Another card's read found the label and stored it.
      await act(async () => {
        await ModerationController.syncResource(URI, true, toModerationResourceScope(URI, [ALIAS]));
      });

      await waitFor(() => expect(result.current.status).toBe('blurred'));
      expect(seen).not.toContain('pending');
    });
  });

  it('is clear for no URI', () => {
    const { result } = renderHook(() => useResourceModeration(null, LOADING));
    expect(result.current.status).toBe('clear');
  });
});
