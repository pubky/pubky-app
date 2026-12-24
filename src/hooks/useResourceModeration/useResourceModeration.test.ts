import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as moderationConfig from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
import { db } from '@/database/franky/franky';
import { ModerationModel } from '@/models/moderation/moderation';
import { toResourceRecordId } from '@/models/moderation/moderation.helpers';
import { ModerationType } from '@/models/moderation/moderation.schema';
import type { NexusTag } from '@/services/nexus/nexus.types';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { useResourceModeration } from './useResourceModeration';
import type { TResourceModerationTags } from './useResourceModeration.types';

const MODERATOR = 'moderator-pubky';
const URI = 'https://upload.wikimedia.org/wikipedia/commons/9/90/Calendar.jpg';
/** Another spelling of the link, as a card's other links are read along. */
const ALIAS = 'https://commons.wikimedia.org/wiki/File:Calendar.jpg';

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

/** What is stored for the cards on `resource` of the label on `link`. */
const stored = (resource: string, link = resource) => ModerationModel.table.get(toResourceRecordId(resource, link));
const store = (
  resource: string,
  isBlurred: boolean,
  { link = resource, foundAt }: { link?: string; foundAt?: number } = {},
) =>
  ModerationModel.table.put({
    id: toResourceRecordId(resource, link),
    type: ModerationType.RESOURCE,
    link,
    is_blurred: isBlurred,
    created_at: 1,
    ...(foundAt && { found_at: foundAt }),
  });

/** The links whose last answer has the label; with none, a read with the label has it on its first link. */
let labelledLinks: string[] = [];
/** The links with no full answer (cut, failed, not asked for); every other link has answered in full. */
let unreadLinks: string[] = [];

describe('useResourceModeration', () => {
  beforeEach(async () => {
    vi.spyOn(moderationConfig, 'getModerationId').mockReturnValue(MODERATOR);
    vi.spyOn(moderationConfig, 'getModeratedTags').mockReturnValue(['nudity']);
    useSettingsStore.getState().setBlurCensored(true);
    labelledLinks = [];
    unreadLinks = [];
    vi.spyOn(TagController, 'getCachedResourceTags').mockImplementation(({ uri }) =>
      labelledLinks.includes(uri) ? MODERATED.tags : undefined,
    );
    vi.spyOn(TagController, 'hasUnreadResourceTags').mockImplementation(({ uri, spellings = [] }) =>
      [uri, ...spellings].some((link) => unreadLinks.includes(link)),
    );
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
    expect(await stored(URI)).toBeUndefined();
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
      expect(await stored(URI)).toMatchObject({ type: ModerationType.RESOURCE, is_blurred: true }),
    );
    expect(result.current.status).toBe('blurred');
  });

  it('ends the reveals of a link read without the label, not where a newer answer of it has the label', async () => {
    const end = vi.spyOn(ModerationController, 'endResourceLabels').mockResolvedValue(undefined);
    labelledLinks = [URI];
    // The card's own tags stand still while a tag of the viewer's is written, and are then handed over again
    const { rerender } = renderHook((tags: TResourceModerationTags) => useResourceModeration(URI, tags), {
      initialProps: read([]),
    });
    await act(async () => {});
    expect(end).not.toHaveBeenCalled();

    labelledLinks = [];
    rerender(read([]));
    await waitFor(() => expect(end).toHaveBeenCalledWith([{ link: URI }]));
  });

  it('is clear at once when the viewer switched blur off', () => {
    useSettingsStore.getState().setBlurCensored(false);
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    expect(result.current.status).toBe('clear');
  });

  it('reveals on tap and keeps the record revealed', async () => {
    const { result, unmount } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await stored(URI)).toBeTruthy());

    act(() => result.current.reveal());

    expect(result.current.status).toBe('clear');
    await waitFor(async () => expect((await stored(URI))!.is_blurred).toBe(false));
    unmount();

    // Another card of the resource, later: still revealed, the record kept.
    const again = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(() => expect(again.result.current.status).toBe('clear'));
    expect(await stored(URI)).toMatchObject({ is_blurred: false });
  });

  it('is never blurred, not for a moment, where the viewer revealed it: pending until the record is read', async () => {
    await store(URI, false);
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
    await store(URI, true);
    const { result } = renderHook(() => useResourceModeration(URI, LOADING));
    await waitFor(() => expect(result.current.status).toBe('blurred'));
  });

  it('removes the record once the moderator tag is gone', async () => {
    await store(URI, true);
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])])));
    await waitFor(() => expect(result.current.status).toBe('clear'));
    await waitFor(async () => expect(await stored(URI)).toBeUndefined());
  });

  it('follows a reveal made on another card', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await stored(URI)).toBeTruthy());
    expect(result.current.status).toBe('blurred');

    await act(async () => {
      await ModerationModel.update(toResourceRecordId(URI, URI), { is_blurred: false });
    });

    await waitFor(() => expect(result.current.status).toBe('clear'));
  });

  it('writes nothing while the stored record agrees with the tags', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    await store(URI, true);
    const moderated = renderHook(() => useResourceModeration(URI, MODERATED));
    const clear = renderHook(() => useResourceModeration('https://example.com/clear.jpg', read([tag('art', ['a'])])));
    // Both records read back (the moderated one blurred, the clear one missing): nothing to write.
    await waitFor(() => expect(moderated.result.current.status).toBe('blurred'));
    await act(async () => {});
    expect(clear.result.current.status).toBe('clear');
    expect(sync).not.toHaveBeenCalled();
  });

  it('keeps with a blur when its label was last found, once per answer, and with a reveal', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    const readAt = vi.spyOn(TagController, 'getResourceTagsReadAt').mockReturnValue(20);
    await store(URI, true, { foundAt: 10 });
    const { result, unmount } = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () =>
      expect(await stored(URI)).toMatchObject({ is_blurred: true, found_at: 20, created_at: 1 }),
    );
    await act(async () => {});
    expect(result.current.status).toBe('blurred');
    expect(sync).toHaveBeenCalledTimes(1);
    unmount();

    await store(URI, false, { foundAt: 20 });
    readAt.mockReturnValue(30);
    const revealed = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await stored(URI)).toMatchObject({ found_at: 30, revealed_at: 20 }));
    await act(async () => {});
    expect(await stored(URI)).toMatchObject({ is_blurred: false });
    expect(revealed.result.current.status).toBe('clear');
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('writes the record once when the tags carry the label and none is stored', async () => {
    const sync = vi.spyOn(ModerationController, 'syncResource');
    renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(async () => expect(await stored(URI)).toBeTruthy());
    await act(async () => {});
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith([URI], [URI], [{ link: URI }]);
  });

  it('keeps the record when an answer cut at the read limit lacks the label', async () => {
    unreadLinks = [URI];
    await store(URI, true);
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
    await waitFor(() => expect(result.current.status).toBe('blurred'));
    await act(async () => {});
    expect(await stored(URI)).toMatchObject({ is_blurred: true });
  });

  it('is clear for an answer cut at the read limit with no record', async () => {
    const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
    await waitFor(() => expect(result.current.status).toBe('clear'));
    expect(await stored(URI)).toBeUndefined();
  });

  it('keeps a reveal made before the record was first written', async () => {
    const first = renderHook(() => useResourceModeration(URI, MODERATED));
    // The tap lands at once, before the tags' answer was stored.
    act(() => first.result.current.reveal());
    expect(first.result.current.status).toBe('clear');
    await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));
    first.unmount();

    const again = renderHook(() => useResourceModeration(URI, MODERATED));
    await waitFor(() => expect(again.result.current.status).toBe('clear'));
    await act(async () => {});
    expect(await stored(URI)).toMatchObject({ is_blurred: false });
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
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));
      const revealedFrom = seen.length;

      // The moderator removed the tag: this read covers the record and removes it, the reveal with it.
      tags = CLEARED;
      rerender();
      await waitFor(async () => expect(await stored(URI)).toBeUndefined());
      await act(async () => {});
      // Revealed, then without the label: clear all the way.
      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));

      // The same tag again, later: the new record says blurred, and so does the card that was tapped.
      tags = MODERATED;
      rerender();
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: true }));

      // And a tap reveals it again.
      act(() => result.current.reveal());
      expect(result.current.status).toBe('clear');
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));
    });

    it('blurs it again also where another card’s read removed the record first', async () => {
      let tags = MODERATED;
      const tapped = renderHook(() => useResourceModeration(URI, tags));
      await waitFor(() => expect(tapped.result.current.status).toBe('blurred'));
      act(() => tapped.result.current.reveal());
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));

      // Its tags are read again; meanwhile a wider card's read, without the label, removes the record.
      tags = LOADING;
      tapped.rerender();
      const other = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));
      await waitFor(async () => expect(await stored(URI)).toBeUndefined());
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
        // A wider card found the label on its other link; the tapped card's own read proves nothing about it.
        labelledLinks = [ALIAS];
        unreadLinks = [URI];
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
        await waitFor(async () => expect(await stored(URI, ALIAS)).toMatchObject({ is_blurred: false }));

        // The moderator removed the tag: the wider card's read removes the record, the reveal with it.
        wideTags = CLEARED;
        labelledLinks = [];
        other.rerender();
        await waitFor(async () => expect(await stored(URI, ALIAS)).toBeUndefined());
        await act(async () => {});
        // From the tap on, through the reveal read back and the label gone: clear all the way.
        expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));

        // The same tag again, later: the new record says blurred, on both cards.
        wideTags = MODERATED;
        labelledLinks = [ALIAS];
        other.rerender();
        await waitFor(async () => expect(await stored(URI, ALIAS)).toMatchObject({ is_blurred: true }));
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
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));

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
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));

      // The wider card's read, without the label, removes the record while this one is still read.
      wideTags = CLEARED;
      other.rerender();
      await waitFor(async () => expect(await stored(URI)).toBeUndefined());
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
      await waitFor(async () => expect(await stored(URI)).toMatchObject({ is_blurred: false }));
      const created = (await stored(URI))!.created_at;
      const revealedFrom = seen.length;

      tags = LOADING;
      rerender();
      await act(async () => {});
      tags = MODERATED;
      rerender();
      await act(async () => {});

      // A refresh with the label keeps the reveal and the record as written.
      expect(seen.slice(revealedFrom)).toEqual(seen.slice(revealedFrom).map(() => 'clear'));
      expect(await stored(URI)).toMatchObject({ is_blurred: false, created_at: created });
    });

    it('keeps the tap while a narrower read is without the label a wider one found', async () => {
      labelledLinks = [ALIAS];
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
      // Blurred by the label a wider card's read found on another link.
      const find = () => ModerationController.syncResource([URI], [URI, ALIAS], [{ link: ALIAS }]);
      await find();
      const { result } = renderHook(() => useResourceModeration(URI, read([tag('art', ['someone'])], true)));
      await waitFor(() => expect(result.current.status).toBe('blurred'));
      const write = ModerationController.revealResource.bind(ModerationController);
      const reveal = vi.spyOn(ModerationController, 'revealResource').mockImplementationOnce(async (...args) => {
        // The wider card's read comes back without the label and removes the record first.
        await ModerationController.endResourceLabels([{ link: ALIAS }]);
        return write(...args);
      });

      act(() => result.current.reveal());
      expect(result.current.status).toBe('clear');
      await act(async () => {
        await reveal.mock.results[0].value;
      });

      // Nothing was left to reveal: no record of a reveal stays behind.
      expect(reveal).toHaveBeenCalledWith([URI], [{ link: ALIAS, isStoredOnly: true, foundAt: 0 }]);
      expect(await ModerationModel.table.count()).toBe(0);

      // The label set again later is stored blurred, for every card that reads the record.
      await act(async () => {
        await find();
      });
      expect(await stored(URI, ALIAS)).toMatchObject({ is_blurred: true });
    });
  });

  describe('two cards of one resource that read its tags on different links', () => {
    const CLEARED = read([tag('art', ['someone'])]);
    /** Lets the live queries and the writes they start settle. */
    const settle = async () => {
      for (let round = 0; round < 10; round += 1) await act(async () => {});
    };

    it('keeps the record a card found on another spelling when the link alone is read without the label', async () => {
      labelledLinks = [ALIAS];
      const sync = vi.spyOn(ModerationController, 'syncResource');
      // The card reads the link with its other spelling, where the moderator's tag is; a link in a
      // post's text reads the written link alone.
      const card = renderHook(() => useResourceModeration(URI, MODERATED, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));

      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));
      await settle();

      expect(card.result.current.status).toBe('blurred');
      expect(textLink.result.current.status).toBe('blurred');
      expect(await stored(URI, ALIAS)).toMatchObject({ is_blurred: true });
      // One write, and the narrower read ends nothing of it: no write and remove in turn.
      expect(sync).toHaveBeenCalledTimes(1);
      expect(sync).toHaveBeenCalledWith([URI], [URI, ALIAS], [{ link: ALIAS }]);
    });

    it('keeps the resource page’s record, read by link, from a feed card’s read of the same links', async () => {
      const sync = vi.spyOn(ModerationController, 'syncResource');
      labelledLinks = [ALIAS];
      const page = renderHook(() =>
        useResourceModeration(URI, MODERATED, { spellings: [ALIAS], spellingsByUri: true }),
      );
      const feedCard = renderHook(() =>
        useResourceModeration(URI, { ...CLEARED, partial: 'settled' }, { spellings: [ALIAS] }),
      );

      await waitFor(() => expect(feedCard.result.current.status).toBe('blurred'));
      await settle();

      expect(page.result.current.status).toBe('blurred');
      expect(await stored(URI, ALIAS)).toBeTruthy();
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it('shows a reveal made on the narrower card on both', async () => {
      labelledLinks = [ALIAS];
      const card = renderHook(() => useResourceModeration(URI, MODERATED, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));

      act(() => textLink.result.current.reveal());

      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      expect(textLink.result.current.status).toBe('clear');
      await settle();
      expect(await stored(URI, ALIAS)).toMatchObject({ is_blurred: false });
    });

    it('clears both once the read that found the label comes back without it', async () => {
      let cardTags = MODERATED;
      labelledLinks = [ALIAS];
      const card = renderHook(() => useResourceModeration(URI, cardTags, { spellings: [ALIAS] }));
      const textLink = renderHook(() => useResourceModeration(URI, CLEARED));
      await waitFor(() => expect(textLink.result.current.status).toBe('blurred'));

      // The moderator removed the tag: the card's read says so.
      cardTags = CLEARED;
      labelledLinks = [];
      card.rerender();

      await waitFor(async () => expect(await stored(URI, ALIAS)).toBeUndefined());
      await waitFor(() => expect(textLink.result.current.status).toBe('clear'));
      expect(card.result.current.status).toBe('clear');
    });

    it('settles when a wider read lacks the label an older, narrower answer still has', async () => {
      const sync = vi.spyOn(ModerationController, 'syncResource');
      const end = vi.spyOn(ModerationController, 'endResourceLabels');
      // The text link's answer is older (the label still on it); the card's wider read came after
      // the moderator removed it.
      const textLink = renderHook(() => useResourceModeration(URI, MODERATED));
      await waitFor(async () => expect(await stored(URI)).toBeTruthy());
      const card = renderHook(() => useResourceModeration(URI, CLEARED, { spellings: [ALIAS] }));

      // The wider read removes the record once; the older answer writes it again; nothing follows.
      await waitFor(() => expect(end).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
      await settle();

      expect(sync).toHaveBeenCalledTimes(2);
      expect(end).toHaveBeenCalledTimes(1);
      expect(await stored(URI)).toMatchObject({ is_blurred: true });
      expect(card.result.current.status).toBe('clear');
      expect(textLink.result.current.status).toBe('blurred');
    });
  });

  describe('a reveal on another link of the resource', () => {
    /** A share link of the resource, as a post wrote it: its card reads the card's own link (`URI`) along. */
    const WRITTEN = 'https://commons.wikimedia.org/wiki/File:Calendar.jpg?uselang=en';
    const revealed = (resource: string, link = URI) =>
      stored(resource, link).then((record) => record?.is_blurred === false);
    beforeEach(() => {
      labelledLinks = [URI];
    });
    /** Lets the live queries and the writes they start settle. */
    const settle = async () => {
      for (let round = 0; round < 10; round += 1) await act(async () => {});
    };

    it('shows on the resource page, which reads the card’s own link and does not know the written one', async () => {
      const card = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI, ALIAS], own: URI }));
      await waitFor(async () => expect(await stored(WRITTEN, URI)).toBeTruthy());

      act(() => card.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN)).toBe(true));
      card.unmount();

      // The card's title opens the page of the card's own link.
      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      await waitFor(() => expect(page.result.current.status).toBe('clear'));
      await act(async () => {});
      expect(page.result.current.status).toBe('clear');
      // Kept under the written link and the card's own, under no other link read along.
      expect(await stored(ALIAS)).toBeUndefined();
      expect(await ModerationModel.table.count()).toBe(2);
    });

    it('shows on a post’s card a reveal made on the page of the card’s own link', async () => {
      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      const card = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(async () => expect(await stored(WRITTEN, URI)).toBeTruthy());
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
      expect(await stored(URI)).toBeUndefined();

      // The card arrives: the reveal is kept under its own link too.
      card.rerender({ own: URI });
      await waitFor(async () => expect(await revealed(URI)).toBe(true));
      expect(card.result.current.status).toBe('clear');
      card.unmount();

      const page = renderHook(() => useResourceModeration(URI, MODERATED, { spellingsByUri: true }));
      await waitFor(() => expect(page.result.current.status).toBe('clear'));
    });

    it('reads what is stored under the link and under the own link in one read', async () => {
      const read = vi.spyOn(ModerationController, 'getResourceRecords').mockReturnValue(new Promise(() => {}));
      const { result } = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(read).toHaveBeenCalled());
      await settle();
      expect(read.mock.calls).toEqual([
        [
          [WRITTEN, URI],
          [WRITTEN, URI],
        ],
      ]);
      expect(result.current.status).toBe('pending');
    });

    it('stays blurred for a reveal of another resource', async () => {
      await store(ALIAS, false);
      const { result } = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(async () => expect(await stored(WRITTEN, URI)).toBeTruthy());
      await act(async () => {});
      expect(result.current.status).toBe('blurred');
    });

    it('stays blurred for a reveal of another resource whose card only shares a spelling', async () => {
      // The moderator labelled `ALIAS`, which the cards of two resources list among their links.
      const OTHER = 'https://example.org/calendar';
      const OTHER_OWN = 'https://example.org/calendar/full';
      labelledLinks = [ALIAS];
      const first = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI, ALIAS], own: URI }));
      const second = renderHook(() =>
        useResourceModeration(OTHER, MODERATED, { spellings: [OTHER_OWN, ALIAS], own: OTHER_OWN }),
      );
      await waitFor(() => expect(first.result.current.status).toBe('blurred'));
      await waitFor(async () => expect(await stored(OTHER, ALIAS)).toBeTruthy());

      act(() => first.result.current.reveal());
      await waitFor(async () => expect(await revealed(URI, ALIAS)).toBe(true));
      await settle();

      expect(first.result.current.status).toBe('clear');
      expect(second.result.current.status).toBe('blurred');
      expect(await stored(OTHER, ALIAS)).toMatchObject({ is_blurred: true });
      expect(await stored(ALIAS)).toBeUndefined();
    });

    it('is never blurred, not for a moment, on a card whose record is blurred and whose own link is revealed', async () => {
      await store(WRITTEN, true, { link: URI });
      await store(URI, false);
      const seen: string[] = [];
      let tags = LOADING;
      // The link's own card first (a slow read: no card, so no own link yet), then its card.
      const { result, rerender } = renderHook(
        ({ own }: { own: string | null }) => {
          const moderation = useResourceModeration(WRITTEN, tags, own ? { spellings: [own], own } : {});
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
      await settle();
      tags = MODERATED;
      rerender({ own: URI });
      await waitFor(() => expect(result.current.status).toBe('clear'));
      expect(seen).not.toContain('blurred');
    });

    describe('a blur stored on the own link', () => {
      const CLEARED = read([tag('art', ['someone'])]);
      const storeOwn = () => store(URI, true);
      beforeEach(() => {
        labelledLinks = [];
      });

      it('is never clear, not for a moment, where the own link arrives with the tags already answered', async () => {
        await storeOwn();
        const records = vi.spyOn(ModerationController, 'getResourceRecords');
        unreadLinks = [URI];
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
        await waitFor(() => expect(records).toHaveBeenCalledWith([WRITTEN], [WRITTEN]));
        await act(async () => {
          await records.mock.results[0].value;
          await new Promise((resolve) => setTimeout(resolve, 20));
        });
        expect(result.current.status).toBe('pending');

        rerender({ own: URI });
        await waitFor(() => expect(result.current.status).toBe('blurred'));
        expect(seen).not.toContain('clear');
      });

      it('ends with a full answer of both links without the label', async () => {
        await storeOwn();
        const { result } = renderHook(() => useResourceModeration(WRITTEN, CLEARED, { spellings: [URI], own: URI }));
        await waitFor(() => expect(result.current.status).toBe('clear'));
        await settle();
        expect(result.current.status).toBe('clear');
        expect(await ModerationModel.table.count()).toBe(0);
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
      labelledLinks = [];
      card.rerender();
      await waitFor(async () => expect(await ModerationModel.table.count()).toBe(0));
      card.unmount();

      labelledLinks = [URI];
      // Tagged again later: blurred again, not revealed through a record left under the own link.
      const again = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(again.result.current.status).toBe('blurred'));
      await settle();
      expect(again.result.current.status).toBe('blurred');
    });

    it('keeps no reveal on the own link it learns once the label was removed', async () => {
      // Revealed while the link's card was not read yet: the reveal is under the written link alone.
      labelledLinks = [WRITTEN];
      const first = renderHook(() => useResourceModeration(WRITTEN, MODERATED));
      await waitFor(() => expect(first.result.current.status).toBe('blurred'));
      act(() => first.result.current.reveal());
      await waitFor(async () => expect(await revealed(WRITTEN, WRITTEN)).toBe(true));
      first.unmount();
      labelledLinks = [];

      // Opened again after the moderator removed the label, now with its card and so its own link.
      const reopened = renderHook(() =>
        useResourceModeration(WRITTEN, read([tag('art', ['someone'])]), { spellings: [URI], own: URI }),
      );
      await waitFor(async () => expect(await stored(WRITTEN)).toBeUndefined());
      await settle();
      expect(await ModerationModel.table.count()).toBe(0);
      reopened.unmount();
      labelledLinks = [URI];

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
      labelledLinks = [];
      await store(WRITTEN, true);
      await store(URI, false);

      // The card's read, which covers both records, is without the label: both go.
      const card = renderHook(() =>
        useResourceModeration(WRITTEN, read([tag('art', ['someone'])]), { spellings: [URI], own: URI }),
      );
      await waitFor(async () => expect(await stored(WRITTEN)).toBeUndefined());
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
      labelledLinks = [];
      await store(WRITTEN, false);
      const write = ModerationController.syncResource.bind(ModerationController);
      const copy = vi.spyOn(ModerationController, 'syncResource').mockImplementationOnce(async (...args) => {
        // Another card's read comes back without the label and removes the reveal first.
        await ModerationController.endResourceLabels([{ link: WRITTEN }]);
        return write(...args);
      });

      // Its tags are still being read: the stored reveal is all this card knows.
      renderHook(() => useResourceModeration(WRITTEN, LOADING, { spellings: [URI], own: URI }));
      await waitFor(() => expect(copy).toHaveBeenCalledWith([WRITTEN, URI], [WRITTEN, URI], []));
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
      await waitFor(() => expect(page.result.current.status).toBe('clear'));
      pageTags = read([]);
      labelledLinks = [];
      page.rerender();
      await waitFor(async () => expect(await stored(URI)).toBeUndefined());
      await settle();

      // 3. Reapply the label: B becomes blurred, and remounting A keeps both blurred without undoing it.
      pageTags = MODERATED;
      labelledLinks = [URI];
      page.rerender();
      await waitFor(() => expect(page.result.current.status).toBe('blurred'));

      const reopened = renderHook(() => useResourceModeration(WRITTEN, MODERATED, { spellings: [URI], own: URI }));
      await waitFor(() => expect(reopened.result.current.status).toBe('blurred'));
      await settle();

      expect(page.result.current.status).toBe('blurred');
      expect(reopened.result.current.status).toBe('blurred');
      expect(await stored(WRITTEN, URI)).toMatchObject({ is_blurred: true });
      expect(await stored(URI)).toMatchObject({ is_blurred: true });
    });
  });

  /**
   * Every stored answer for the label on the link and for the one on the resource's own link, against every answer of
   * the tags: what shows, what is left stored, and what a label set again finds, in the mounted card and in a new one.
   */
  describe('the records of a link and its own link, by the tags’ answer', () => {
    const LINK = 'https://share.example/song';
    type TStored = 'none' | 'blurred' | 'revealed';
    const STORED: TStored[] = ['none', 'blurred', 'revealed'];
    /** What each answer says of the label on the link, then on its own link: unknown where it is not read in full. */
    const ANSWERS = {
      'with it on the link': [MODERATED, true, false],
      'with it on its own link': [MODERATED, false, true],
      'with it on both': [MODERATED, true, true],
      'complete, without it': [read([]), false, false],
      'of some links': [{ ...read([]), partial: 'settled' }, null, null],
      cut: [read([], true), null, null],
      failed: [{ ...read([]), isError: true }, null, null],
    } satisfies Record<string, [TResourceModerationTags, boolean | null, boolean | null]>;
    type TAnswer = keyof typeof ANSWERS;
    const ALL = Object.keys(ANSWERS) as TAnswer[];
    const answerWith = (answer: TAnswer): TResourceModerationTags => {
      const [tags, onLink, onOwn] = ANSWERS[answer];
      const says = [[LINK, onLink] as const, [URI, onOwn] as const];
      labelledLinks = says.filter(([, has]) => has).map(([link]) => link);
      unreadLinks = says.filter(([, has]) => has === null).map(([link]) => link);
      return tags;
    };
    const put = async (id: string, state: TStored) => {
      if (state !== 'none') await store(id, state === 'blurred');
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
    /** What is stored of one link's label once the read is over: ended by its answer without it, found, or as it was. */
    const after = (state: TStored, has: boolean | null): TStored => {
      if (has === false) return 'none';
      return has && state === 'none' ? 'blurred' : state;
    };
    const expected = (link: TStored, own: TStored, answer: TAnswer) => {
      const [, onLink, onOwn] = ANSWERS[answer];
      let left = [after(link, onLink), after(own, onOwn)];
      // Both found in one read, one of them revealed and nothing known of the other: shown with it
      if (onLink && onOwn && [link, own].includes('none') && [link, own].includes('revealed'))
        left = ['revealed', 'revealed'];
      return { status: left.includes('blurred') ? 'blurred' : 'clear', left };
    };
    const TABLE = STORED.flatMap((link) => STORED.flatMap((own) => ALL.map((answer) => [link, own, answer] as const)));

    it.each(TABLE)('%s for the link, %s for its own, an answer %s', async (link, own, answer) => {
      await put(LINK, link);
      await put(URI, own);
      const { status, left } = expected(link, own, answer);
      const card = mount(answerWith(answer));
      await waitFor(() => expect(card.result.current.status).toBe(status));
      await settle();
      expect(card.result.current.status).toBe(status);
      if (status === 'blurred') expect(card.seen).not.toContain('clear');
      else expect(card.seen).not.toContain('blurred');
      // Under both links alike, for the cards on either
      for (const resource of [LINK, URI]) {
        const states = [await stored(resource, LINK), await stored(resource, URI)].map((record) =>
          record ? (record.is_blurred ? 'blurred' : 'revealed') : 'none',
        );
        expect(states).toEqual(left);
      }

      // Set again on the link alone: only a reveal of that label no answer has ended still shows it, here and in a
      // card opened later
      const again = left[0] === 'revealed' && link === 'revealed' ? 'clear' : 'blurred';
      card.rerender({ tags: answerWith('with it on the link'), own: URI });
      await settle();
      await waitFor(() => expect(card.result.current.status).toBe(again));
      card.unmount();
      const reopened = mount(answerWith('with it on the link'));
      await waitFor(() => expect(reopened.result.current.status).toBe(again));
      await settle();
      expect(reopened.result.current.status).toBe(again);
    });

    // The own link arrives with the card, on a link already found clear: nothing of the card shows before a blur
    it.each(
      STORED.flatMap((own) =>
        ALL.flatMap((answer) => [[own, answer, 'at once'] as const, [own, answer, 'after it is read'] as const]),
      ),
    )('%s for an own link that arrives late, an answer %s, %s', async (own, answer, when) => {
      await put(URI, own);
      const { status } = expected('none', own, answer);
      const card = mount(answerWith('complete, without it'), null);
      await waitFor(() => expect(card.result.current.status).toBe('clear'));
      card.seen.length = 0;

      if (when === 'after it is read') {
        card.rerender({ tags: LOADING, own: URI });
        await settle();
      }
      card.rerender({ tags: answerWith(answer), own: URI });
      await waitFor(() => expect(card.result.current.status).toBe(status));
      await settle();
      expect(card.result.current.status).toBe(status);
      // While the tags are read, a stored blur says so
      const isBlurredMeanwhile = when === 'after it is read' && own === 'blurred';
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
      await waitFor(async () => expect(await stored(URI)).toBeTruthy());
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
        await ModerationController.syncResource([URI], [URI, ALIAS], [{ link: ALIAS }]);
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
