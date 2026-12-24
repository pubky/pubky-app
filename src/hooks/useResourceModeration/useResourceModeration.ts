'use client';

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { detectModerationFromTags, isModerationConfigured } from '@/application/moderation/moderation.utils';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
import {
  getGoneAt,
  getLinksFoundAt,
  getLinksGoneSince,
  getMissingResourceRecords,
  getResourceLabels,
  isFoundSince,
  isLabelGone,
  isRevealOver,
  mergeResourceLabels,
  type TResourceLabel,
  type TResourceLabelFound,
} from '@/models/moderation/moderation.helpers';
import type { ModerationModelSchema } from '@/models/moderation/moderation.schema';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type {
  TResourceModerationRead,
  TResourceModerationStatus,
  TResourceModerationTags,
  UseResourceModerationResult,
} from './useResourceModeration.types';

/** The links back from the one value effects and the live query follow. */
const parseLinks = (key: string): string[] => JSON.parse(key) as string[];

/**
 * A tap on the card of `uri`. `links`: the ones whose label it reveals, `isWritten` once its reveal was written (another
 * reader may end it before it is read back; `before`: the records read until then), `isStored` once the stored reveal was
 * read back, `isEnded` once it was then read to be gone (another reader ended it), `readAt` when the link gave the answer
 * the reveal is of, `foundAt` the last finding known to be stored with it. `along`: the card's other links as they were
 * then. A label found on one of them is shown too while one it reveals is still there: what plays is not taken away for it.
 */
type TTap = { uri: string; links: Readonly<Record<string, TTapReveal>>; along: string[] };
type TTapReveal = {
  isWritten?: boolean;
  before?: ModerationModelSchema[];
  isStored: boolean;
  isEnded?: boolean;
  readAt?: number;
  foundAt?: number;
};

/** What was read for a card: `records` is `null` where they could not be read. */
type TStored = { uri: string | null; resourcesKey: string; linksKey: string; records: ModerationModelSchema[] | null };

/**
 * The links of a read that carry the moderator's label by their last answers, where its `tags` have it: `tags` are
 * all of them merged. The link itself where no answer kept has it (a tag the viewer just set).
 */
function getLabelledLinks(
  tags: TResourceModerationTags['tags'],
  links: readonly string[],
  viewerId: string | null,
): readonly string[] {
  if (!detectModerationFromTags(tags)) return [];
  const labelled = links.filter((link) =>
    detectModerationFromTags(TagController.getCachedResourceTags({ uri: link, viewerId }) ?? []),
  );
  return labelled.length > 0 ? labelled : links.slice(0, 1);
}

/**
 * The links of a read that is over which have each answered it in full without the moderator's label, also where
 * another has not (`partial`): a link not asked for (another spelling on a Nexus without `by_ids`), whose read failed
 * or whose answer was cut is none of them.
 */
function getLinksWithout(
  uri: string,
  links: readonly string[],
  spellingsByUri: boolean,
  labelled: readonly string[],
  viewerId: string | null,
): string[] {
  return links.filter((link) => {
    // Its newest answer too: the read's own tags stand still while a tag of the viewer's is written
    const newest = TagController.getCachedResourceTags({ uri: link, viewerId }) ?? [];
    if (labelled.includes(link) || detectModerationFromTags(newest)) return false;
    const spellings = link === uri ? [] : [link];
    return !TagController.hasUnreadResourceTags({ uri: link, viewerId, spellings, spellingsByUri });
  });
}

/**
 * What is left of a tap, link by link: its reveal of a link ends with the label there, and the tap with its last one.
 * Until the reveal is read back from the store it stands by itself; after that the stored one tells. Where another card or
 * tab has removed it, the tap holds only while the link's answer is still the one that was revealed, and no longer than
 * until the label is stored again, blurred or shown along with another: that is not of this tap, nor is one found after
 * it (`foundAt`) where its own reveal was never read back. A tap of no known label (the records could not be read) holds
 * until all is read (`isDecided`), and for no link that has answered without the label since.
 */
function getTapLeft(
  tap: TTap,
  {
    labels,
    labelled,
    answered,
    goneAt,
    isGone,
    records,
    isOver,
    isDecided,
    getReadAt,
  }: {
    labels: ReadonlyMap<string, TResourceLabel>;
    labelled: readonly string[];
    /** The links whose last answer here is a full one without the label. */
    answered: readonly string[];
    /** When each link's label was last gone (`getGoneAt`). */
    goneAt: ReadonlyMap<string, number>;
    isGone: (link: string) => boolean;
    /** As read from the store; `null` where they are not read, or cannot be. */
    records: ModerationModelSchema[] | null;
    isOver: boolean;
    isDecided: boolean;
    getReadAt: (link: string) => number | undefined;
  },
): TTap | null {
  const tapped = Object.entries(tap.links);
  const isStoredRead = records !== null;
  const left = tapped.flatMap(([link, reveal]) => {
    const label = labels.get(link);
    const readAt = getReadAt(link);
    const isOwn = label?.isRevealed === true && !label.isShownAlong;
    // Written and not among the records read since, or gone since the answer it is of: another reader has removed it
    const isRemovedSince = reveal.before !== undefined && reveal.before !== records;
    const isKnownGone = isLabelGone(goneAt.get(link), reveal.foundAt);
    const wasStored = reveal.isStored || (!label && (isRemovedSince || isKnownGone));
    const isRemoved = label
      ? !isOwn && (wasStored || label.foundAt > (reveal.foundAt ?? Infinity))
      : wasStored && isOver && (!labelled.includes(link) || readAt !== reveal.readAt);
    if (isGone(link) || (isStoredRead && isRemoved)) return [];
    // Gone by this card's own answer it is not over yet: that is taken once its other links have answered
    const isOverElsewhere = isKnownGone && !answered.includes(link);
    const isEnded = !isOwn && (reveal.isEnded === true || ((wasStored || isOverElsewhere) && isStoredRead));
    const before = reveal.before ?? (reveal.isWritten && records ? records : undefined);
    // It is of a newer answer of the link once that is stored too: until then another reader may still tell it over
    const isKept = isOwn && label.foundAt >= (readAt ?? 0);
    const next: TTapReveal = isOwn
      ? { isStored: true, isEnded, readAt: isKept ? readAt : reveal.readAt, foundAt: label.foundAt }
      : { ...reveal, isEnded, before };
    const isSame =
      next.isStored === reveal.isStored &&
      next.before === reveal.before &&
      isEnded === (reveal.isEnded ?? false) &&
      next.readAt === reveal.readAt &&
      next.foundAt === reveal.foundAt;
    return [[link, isSame ? reveal : next] as const];
  });
  if (left.length === 0 && (tapped.length > 0 || isDecided)) return null;
  // Of no known label until now: the first ones found are what it reveals
  const along = tapped.length > 0 ? tap.along : tap.along.filter((link) => !isGone(link));
  const found = tapped.length > 0 ? [] : labelled.filter((link) => along.includes(link) && !labels.has(link));
  const isSame =
    along.length === tap.along.length &&
    found.length === 0 &&
    left.length === tapped.length &&
    left.every(([, reveal], i) => reveal === tapped[i][1]);
  if (isSame) return tap;
  const added = found.map((link) => [link, { isStored: false, readAt: getReadAt(link) }] as const);
  return { ...tap, links: Object.fromEntries([...left, ...added]), along };
}

/** A moderation id and moderated labels are configured: without them no resource is moderated, nor its tags read for it. */
export function isResourceModerationConfigured(): boolean {
  return isModerationConfigured();
}

/**
 * Whether an external resource or a pubky.app file is moderated, as a post is: its Nexus resource tags (the rows its
 * footer shows, `useResourceTags`, on the same link and spellings, so no read of its own) carry a moderated label
 * (`getModeratedTags`) set by the moderation id (`detectModerationFromTags`).
 *
 * A resource has several links, whose tags are read together or apart: a card reads the card's other links along, a
 * link in a post's text its own alone, the resource page by link on any Nexus. The label is on one or more of them, and
 * each link's label is a matter of its own: found on that link, revealed by a tap that was of it, and gone once that
 * link answers without it. The media is `blurred` while any link known to have the label is not revealed, so nothing
 * one link says ever lifts, or keeps, the blur of another.
 *
 * What is found is stored as the post's is, in moderation records (`ModerationType.RESOURCE`), one for each link with
 * the label, under the link the card reads its tags on and under the resource's own link (`own`, the link its page
 * reads): so the card knows it again where that link is not read (no `by_ids`, a failed or cut read), and so do the
 * resource's other cards and its page, also where they do not know that link. A record is written blurred, and revealed
 * by a tap; a refresh with the label writes nothing (`getMissingResourceRecords`). It is removed for every resource by
 * whichever card reads that link in full without the label (`endResourceLabels`), a reveal too, so a label set again
 * blurs again. A cut answer (`isAtReadLimit`), a failed one, one not asked for, or a label with more taggers than are
 * listed says nothing of the label. The records are followed reactively, so a tap shows on every card of the resource.
 *
 * Two tabs read the tags each on its own and share the records: a record carries when its label was found, and an answer
 * from before that says nothing of it (`isFoundSince`). Each card stores a label once per answer, so a tab with an old
 * answer and one with a newer do not write in turn. Each link that has had the label keeps when it last had it, by any
 * answer (`TagApplication.fetchResourceTags`), and since when it is gone. So a tab that still has it by an older answer,
 * also one that no card was left to show, stores neither the label nor a tap on it (`isLabelGone`): the tap shows the
 * media there. Found later than gone, the label is there for every card that lists the link, read by it or not, and is
 * stored for its resource (`getLinksFoundAt`). A label the links of a card left while they are read still answer with is
 * stored for its resource too (`TagController.keepResourceRead`), for the cards that do not know the link.
 *
 * A tap reveals every label the card is blurred by: it shows the media at once, before the write is read back, and ends
 * link by link as the stored reveal does (`getTapLeft`). A label this read finds beside a revealed one it has found too,
 * and that nothing is stored of, is shown along (`is_shown_along`): the viewer has seen the media it is on. It blurs once
 * the revealed one ends. One stored blurred is not shown, whichever of the two came first; but for one on a link this
 * card does not know, which waits for the reveal of the card's own to end.
 *
 * `pending` while the tags are not read yet, on every link that is not revealed, or the records are not, so a card asks
 * for none of its media before it knows; with no moderation id or no moderated labels configured, or the viewer's "blur
 * censored" off (`shouldBlur`), it is `clear` at once. Once the read is over a link without an answer is taken for
 * clear, unless a record says otherwise or another reader is reading it; where the records cannot be read either, the media waits for a tap. A blurred
 * card stays so while a link of it is read again, by any reader and also where no answer of it is kept (its last read
 * failed), as the label may have moved there. `blurred`
 * is a settled answer, so a resource the viewer revealed is never `blurred` for a moment when a card of it mounts (what
 * is loaded for it is unloaded on `blurred`).
 *
 * A settled `clear` stays while the same links' tags or records are read again (the viewer signed in or out): what a
 * clear link loaded is never held again for a re-read, and only a label found, or a record of it, moves it to `blurred`.
 * The kept answer is the one of the links it was read on: another `uri` starts again, `pending`, and so does a link that
 * arrives with the card (another spelling, the own link). The card's media waits for them. What the link had loaded
 * before is not new: a place that shows it goes on (`keepsLoaded`, `useResourceMediaReveal`), as a loaded player does
 * (`pending` unloads none).
 *
 * @param uri - The URI the tags are read on (`getResourceTarget`'s `uri`; a file's URI as tagged); `null` is `clear`
 * @param tags - Its tags (`useResourceTags`); `isLoading` while they are read
 * @param read - What that read covers besides `uri`: the spellings read along, and `spellingsByUri`;
 *   and the resource's own link (`own`)
 */
export function useResourceModeration(
  uri: string | null,
  tags: TResourceModerationTags,
  { spellings, spellingsByUri = false, own = null }: TResourceModerationRead = {},
): UseResourceModerationResult {
  const blurCensored = useSettingsStore((state) => state.privacy.blurCensored);
  const viewerId = useAuthStore((state) => state.currentUserPubky);
  const isOn = Boolean(uri) && isResourceModerationConfigured();
  const links = uri ? [...new Set([uri, ...(spellings ?? [])])] : [];
  // The resource's own link, where this card reads its tags on another: what is stored is kept under both.
  const ownLink = own && own !== uri ? own : null;
  const resources = uri ? [uri, ...(ownLink ? [ownLink] : [])] : [];
  // As one value each, so effects and the live query follow the content, not the arrays' identity.
  const linksKey = JSON.stringify(links);
  const resourcesKey = JSON.stringify(resources);

  // Tagged with what it was read for: Dexie keeps the last answer while the next one is read.
  const stored = useLiveQuery(async (): Promise<TStored> => {
    const target = { uri, resourcesKey, linksKey };
    if (!isOn) return { ...target, records: [] };
    // A failure is reported by the service (`Err.*`).
    const records = await ModerationController.getResourceRecords(parseLinks(resourcesKey), parseLinks(linksKey)).catch(
      () => null,
    );
    return { ...target, records };
  }, [isOn, uri, resourcesKey, linksKey]);
  // Every reveal of the resource is known once the records under both its links are read.
  const isResourceRead = stored?.uri === uri && stored.resourcesKey === resourcesKey;
  const isStored = isResourceRead && stored.linksKey === linksKey;
  const records = stored?.uri === uri ? stored.records : [];

  const isRead = !tags.isLoading && !tags.isError;
  // Every link has answered, or will not: only then is a link's answer without the label taken.
  const isOver = tags.isError || (isRead && tags.partial !== 'reading');
  const getReadAt = (link: string) => TagController.getResourceTagsReadAt({ uri: link, viewerId });
  const getOwnTagAt = (link: string) => TagController.getOwnModerationTagAt({ uri: link, viewerId });
  // While they load, a label in an answer read before is known: it blurs at once, and its absence says nothing.
  const labelled =
    isOn && !tags.isError ? getLabelledLinks(isRead ? tags.tags : (tags.kept ?? []), links, viewerId) : [];
  const answered = isOn && uri && isRead ? getLinksWithout(uri, links, spellingsByUri, labelled, viewerId) : [];
  const without = isOver ? answered : [];
  // When each link last answered without the label, also while another is read: one found there since is another label.
  // Not where that same answer has it by now: a tag the viewer has just set is put into it.
  const [emptied, setEmptied] = useState<{ uri: string | null; at: Readonly<Record<string, number>> }>({ uri, at: {} });
  const emptiedBefore = emptied.uri === uri ? emptied.at : {};
  const emptiedNow = answered.flatMap((link) => {
    const readAt = getReadAt(link);
    return readAt !== undefined && readAt !== emptiedBefore[link] ? [[link, readAt] as const] : [];
  });
  const emptiedStill = Object.entries(emptiedBefore).filter(
    ([link, at]) => !labelled.includes(link) || (getReadAt(link) ?? Infinity) > at,
  );
  const isEmptiedSame = emptiedNow.length === 0 && emptiedStill.length === Object.keys(emptiedBefore).length;
  const emptiedAt = isEmptiedSame ? emptiedBefore : Object.fromEntries([...emptiedStill, ...emptiedNow]);
  if (emptied.uri !== uri || !isEmptiedSame) setEmptied({ uri, at: emptiedAt });
  // The reveals such an answer has ended while the label is there again, and those an answer ended that is stored with
  // them (`goneAt`), of a page left since: of none here either, before that is stored
  const labels = getResourceLabels(resources, records ?? []);
  const goneAt = getGoneAt(records ?? []);
  // The label as any answer last found it on a link, read by this card or not
  const findings = getLinksFoundAt(records ?? []);
  const isFoundElsewhere = (link: string) => isFoundSince(findings.get(link), getReadAt(link));
  const reset = [...labels].flatMap(
    ([link, { isRevealed, isShownAlong, foundAt, revealedAt, goneAt: notedAt = 0 }]) => {
      const isAgain = labelled.includes(link) || isFoundElsewhere(link);
      if (!isRevealed || isShownAlong || !(isAgain || without.includes(link))) return [];
      const at = Math.max(emptiedAt[link] ?? 0, isAgain && (getReadAt(link) ?? Infinity) > notedAt ? notedAt : 0);
      return at > 0 && isRevealOver(isAgain ? (revealedAt ?? foundAt) : revealedAt, at) ? [[link, at] as const] : [];
    },
  );
  for (const [link] of reset) labels.set(link, { ...labels.get(link)!, isShownAlong: true });
  // One whose label is gone by such a stored answer is over for every card but the one that waits for its other links
  for (const [link, { isRevealed, isShownAlong, goneAt: notedAt }] of labels) {
    if (!isRevealed || isShownAlong || notedAt === undefined) continue;
    if (isOver || !answered.includes(link)) labels.delete(link);
  }
  const isGone = (link: string) =>
    without.includes(link) &&
    !isFoundElsewhere(link) &&
    !isFoundSince(labels.get(link)?.foundAt, getReadAt(link) ?? Infinity);
  // The links known to have the label only by that: nothing is stored of it for the resource yet
  const noted = [...findings.keys()].filter((link) => !labels.has(link) && !labelled.includes(link) && !isGone(link));

  const isUnread = (link: string) => TagController.hasUnreadResourceTags({ uri: link, viewerId });
  const getKept = (link: string) => TagController.getCachedResourceTags({ uri: link, viewerId });
  const reading = isOn ? links.filter((link) => TagController.isReadingResourceTags({ uri: link, viewerId })) : [];
  // A link is being read, with an answer kept from before or none, or its answer was cut: the label may be on it by now.
  const isOutdated =
    reading.length > 0 || (isOn && links.some((link) => getKept(link) !== undefined && isUnread(link)));

  const [revealed, setRevealed] = useState<TTap | null>(null);
  const tapBefore = revealed && revealed.uri === uri ? revealed : null;
  const tap =
    tapBefore &&
    getTapLeft(tapBefore, {
      labels,
      labelled,
      answered,
      goneAt,
      isGone,
      records: isStored ? records : null,
      isOver,
      isDecided: isOver && !isOutdated && isStored && records !== null,
      getReadAt,
    });
  if (tap !== revealed) setRevealed(tap);
  const isTapped = (link: string) => tap !== null && Object.hasOwn(tap.links, link);
  /** By a tap, on this card or before; not only shown with another label. */
  const isOwnReveal = (link: string) =>
    isRevealStored(link) || (isTapped(link) && !(records === null && tap?.links[link].isEnded));
  const isRevealStored = (link: string) => {
    const label = labels.get(link);
    return label?.isRevealed === true && !label.isShownAlong;
  };
  // What lets another label be shown along is the reveal as stored, or a tap not known to have ended (not read back yet,
  // or the store cannot be read): once another reader has ended it, a tap still holds for its own link's unchanged
  // answer, and for no other.
  const isSupport = (link: string) => isRevealStored(link) || (isTapped(link) && !tap?.links[link].isEnded);
  const isTapAlong = (link: string) => tap?.along.includes(link) === true && Object.keys(tap.links).some(isSupport);
  // The links this card has read the label on, less the ones it is gone from: a later read that fails or is cut does not
  // take away what plays.
  const [read, setRead] = useState<{ uri: string | null; links: string[] }>({ uri, links: [] });
  const seen = [...new Set([...(read.uri === uri ? read.links : []), ...labelled])].filter((link) => !isGone(link));
  if (read.uri !== uri || read.links.join('\n') !== seen.join('\n')) setRead({ uri, links: seen });
  /** A label shown along is, on a card that has read one the viewer revealed. */
  const isAnswered = (link: string) =>
    isOwnReveal(link) ||
    (labels.get(link)?.isRevealed === true && (isOver ? seen : [...links, ...seen]).some(isOwnReveal));
  const isRevealed = (link: string) => isAnswered(link) || isTapAlong(link);
  /** Shown by a reveal that still stands, its own or the one it is shown along with; not by a tap that has ended. */
  const isStanding = (link: string) => isSupport(link) || (labels.get(link)?.isRevealed === true && isAnswered(link));
  /** Of a label not revealed itself: whether another's reveal answers it, or may until the read is over. */
  const isCovered = (link: string) => {
    if (!links.includes(link) && link !== ownLink) return links.some((other) => isStanding(other) && !isGone(other));
    if (labels.has(link)) return false;
    // Found by another reader: not beside the ones this card has read
    if (noted.includes(link)) return false;
    return (isOver ? labelled : [...labels.keys()]).some(isSupport);
  };
  const waiting = [...new Set([...labels.keys(), ...labelled, ...noted])].filter(
    (link) => !isGone(link) && !isRevealed(link),
  );
  /** The links whose label holds the media. */
  const held = waiting.filter((link) => !isCovered(link));

  // The records follow the tags as last read. A label found is stored once per answer, a revealed one too, so that no
  // other reader's older answer ends it with the reveal; but not again one whose reveal by this card's tap was written
  // before: the store has it, or another tab's newer answer was without it, and a reveal is only ever stored for a tap,
  // not for what the tap still shows. Nor one known to be gone since this card's answer. One found beside a reveal is stored as shown along with it at once, whatever is
  // still read, cut or fails: it is known to be there when the reveal ends.
  /** This read has found a label the viewer revealed: the ones beside it are shown along. */
  const isRevealFound = labelled.some((link) => isSupport(link) && !isUnread(link));
  const found: TResourceLabelFound[] = [...labelled, ...noted].flatMap((link) => {
    // A tag of the viewer's own is put into an answer from before it
    const label = {
      link,
      foundAt: noted.includes(link) ? findings.get(link) : (getOwnTagAt(link) ?? getReadAt(link)),
    };
    if (isLabelGone(goneAt.get(link), label.foundAt)) return [];
    const reveal = tap?.links[link];
    const isWritten = reveal?.isStored || reveal?.isWritten;
    if (isWritten && (label.foundAt ?? 0) <= (reveal?.foundAt ?? 0)) return [];
    if (reveal && !isWritten) return [{ ...label, isRevealed: true, revealedAt: reveal.foundAt }];
    if (labels.has(link) || !(isRevealed(link) || isCovered(link))) return [label];
    return [{ ...label, isRevealed: true, isShownAlong: true }];
  });
  const wanted = new Map([...labels].filter(([link]) => !isGone(link)));
  for (const { link, ...label } of found) {
    wanted.set(link, mergeResourceLabels(wanted.get(link), { ...label, goneAt: goneAt.get(link) }));
  }
  const missing = isOn && isStored && records ? getMissingResourceRecords(resources, wanted, records) : [];
  const missingKey =
    missing.length > 0
      ? JSON.stringify(missing.map((record) => ({ ...record, created_at: 0, gone_at: undefined })))
      : null;
  const foundKey = JSON.stringify(found);
  useEffect(() => {
    if (!missingKey) return;
    // A failed write was reported, and is tried once more at once, as another tab knows of the label only by it, then on
    // the next answer. No two cards or tabs write in turn: a write only adds to what is stored, and each answer ends a
    // label once.
    const sync = () =>
      ModerationController.syncResource(
        parseLinks(resourcesKey),
        parseLinks(linksKey),
        JSON.parse(foundKey) as typeof found,
      );
    sync()
      .catch(sync)
      .catch(() => {});
  }, [missingKey, foundKey, resourcesKey, linksKey]);
  // The label ends on a link that has answered without it, for every resource: once per answer. So does the reveal of one
  // that is there again since, also where that answer was told before the reveal was stored; what was found of it is
  // stored before (the effect above).
  // Once more where an older answer with the label, another tab's, comes to the store only after that.
  const withoutAt = without.map((link) => [link, emptiedAt[link] ?? getReadAt(link)] as const);
  const late = getLinksGoneSince(records ?? [], new Map(withoutAt));
  const gone = [
    ...withoutAt.map(([link, at]) => [link, at, late.includes(link)] as const),
    ...reset.filter(([link]) => !without.includes(link)),
  ];
  const withoutKey = gone.length > 0 ? JSON.stringify(gone) : null;
  useEffect(() => {
    if (!withoutKey) return;
    const answers = JSON.parse(withoutKey) as [string, number | null][];
    ModerationController.endResourceLabels(
      answers.map(([link, answeredAt]) => ({ link, ...(answeredAt !== null && { answeredAt }) })),
    ).catch(() => {});
  }, [withoutKey]);
  // Where the card goes while a link of it is read, nobody is there to store the label it answers with: the read itself does
  const readLeft = useRef<Parameters<typeof TagController.keepResourceRead>[0] | null>(null);
  useEffect(() => {
    readLeft.current = isOn ? { links, resources, viewerId } : null;
  });
  useEffect(
    () => () => {
      if (readLeft.current) TagController.keepResourceRead(readLeft.current);
    },
    [uri],
  );

  const reveal = () => {
    if (!uri) return;
    // Of the moderation account's own tag that Nexus does not have yet no answer without it says that it is gone
    const getFoundAt = (link: string) =>
      getOwnTagAt(link) !== undefined
        ? Date.now()
        : Math.max(getReadAt(link) ?? 0, labels.get(link)?.foundAt ?? 0, findings.get(link) ?? 0);
    // With every known label revealed (one was held blurred while a link is read again), the tap is of those: a label
    // found later is shown along with them.
    const tapped = held.length > 0 ? held : [...labels.keys()].filter(isRevealStored);
    const taps = tapped.map((link) => {
      return [link, { isStored: held.length === 0, readAt: getReadAt(link), foundAt: getFoundAt(link) }] as const;
    });
    // With no label known it is of one there now, on a link not read in full, not of one set later on another
    const along = [...new Set([...links, ...resources])].filter(
      (link) => !tapped.includes(link) && (tapped.length > 0 || isUnread(link)),
    );
    const before = Object.entries(tap?.links ?? {}).filter(([, { isEnded }]) => records || !isEnded);
    setRevealed({ uri, links: Object.fromEntries([...before, ...taps]), along });
    if (held.length === 0) return;
    // A label this card has not read itself is revealed only while it is stored, not after a read has ended it.
    ModerationController.revealResource(
      resources,
      held.map((link) =>
        labelled.includes(link) || noted.includes(link)
          ? { link, foundAt: getFoundAt(link) }
          : { link, isStoredOnly: true as const, foundAt: labels.get(link)?.foundAt },
      ),
    )
      .then(() =>
        setRevealed((now) => {
          if (now?.uri !== uri) return now;
          const written = Object.entries(now.links).map(
            ([link, each]) => [link, held.includes(link) ? { ...each, isWritten: true } : each] as const,
          );
          return { ...now, links: Object.fromEntries(written) };
        }),
      )
      .catch(() => {});
  };

  // The link this card was last blurred for, while it is.
  const [blurred, setBlurred] = useState<string | null>(null);
  // What the tags and the records say now; `pending` while either is being read.
  const status = ((): TResourceModerationStatus => {
    if (!isOn) return 'clear';
    // Until the records under both links are read the label may be revealed there.
    if (held.length > 0) return isResourceRead ? 'blurred' : 'pending';
    // A tap made before that is of the links the card had then.
    if (!isStored) return tap && [...links, ...resources].every(isRevealed) ? 'clear' : 'pending';
    if (!isOver) {
      // With a revealed label this read has found, what the other links still answer is shown along. Else each link's own
      // reveal, or the tap, but where a label shown along waits for one to be found. Not over a stored blur.
      const isAlong = [...labels.keys()].some((link) => !isOwnReveal(link) && !isTapAlong(link));
      const isShown = isRevealFound || (!isAlong && links.every((link) => isOwnReveal(link) || isTapAlong(link)));
      return isShown && !waiting.some((link) => labels.has(link)) ? 'clear' : 'pending';
    }
    // One that has ended says nothing more where the records cannot be read, but by another reveal
    const isEndedAlone = ([link, { isEnded }]: [string, TTapReveal]) => isEnded === true && !isRevealed(link);
    if (tap && (records || !Object.entries(tap.links).some(isEndedAlone))) return 'clear';
    // No record can be read: only a full answer of every link says that there is no label.
    if (!records && !links.every(isGone)) return 'blurred';
    if (isOutdated && blurred === uri) return 'blurred';
    // A link this card does not ask for (no `by_ids`), read by another reader now and with no answer kept: it may have the
    // label. With one kept the card goes by that, as it is not told of a read that ends without a newer one
    return reading.some((link) => getKept(link) === undefined) ? 'pending' : 'clear';
  })();
  const nextBlurred = status === 'blurred' || (status === 'pending' && blurred === uri) ? uri : null;
  if (blurred !== nextBlurred) setBlurred(nextBlurred);
  // A link found clear stays clear while its tags or its records are read again (the viewer signed in or out), so what
  // it loaded is not taken away and put back: only a label found, or a record of it, blurs it. With a label found that
  // is not known to be revealed it is not kept, also while the records are still read. Another link starts again,
  // pending, as does this one with a link the clear answer was not read on (its card's other links and own link, `links`
  // and `own`); links that go away (the card is read again) tell nothing new.
  const [clear, setClear] = useState<{ uri: string; own: string | null; links: string[] } | null>(null);
  const wasClear = status === 'pending' && held.length === 0 && clear !== null && clear.uri === uri;
  const cleared = clear?.uri === uri ? clear.links : [];
  const newLinks = links.filter((link) => !cleared.includes(link));
  const isNew = newLinks.length > 0 || (ownLink !== null && ownLink !== clear?.own);
  const known = wasClear && !isNew ? 'clear' : status;
  const keepsLoaded = wasClear && isNew;
  const foundClear =
    isOn && uri && known === 'clear'
      ? {
          uri,
          own: ownLink ?? (wasClear ? clear.own : null),
          links: newLinks.length > 0 ? [...cleared, ...newLinks] : cleared,
        }
      : null;
  const nextClear = foundClear ?? (keepsLoaded ? clear : null);
  if (clear?.uri !== nextClear?.uri || clear?.own !== nextClear?.own || clear?.links !== nextClear?.links) {
    setClear(nextClear);
  }

  return { status: blurCensored ? known : 'clear', ...(blurCensored && keepsLoaded && { keepsLoaded }), reveal };
}
