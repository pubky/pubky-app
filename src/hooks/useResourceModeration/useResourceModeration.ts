'use client';

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { detectModerationFromTags } from '@/application/moderation/moderation.utils';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
import {
  answersModerationLabel,
  coversModerationResourceScope,
  getLinksFoundSince,
  type TModerationAnswerTimes,
  toModerationFoundAt,
  toModerationResourceScope,
  withModerationFinding,
} from '@/models/moderation/moderation.helpers';
import type { ModerationModelSchema, ModerationResourceScope } from '@/models/moderation/moderation.schema';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type {
  TResourceModerationRead,
  TResourceModerationStatus,
  TResourceModerationTags,
  UseResourceModerationResult,
} from './useResourceModeration.types';

/** The read's scope back from the one value effects follow (`scopeKey`). */
const parseScope = (key: string): ModerationResourceScope => JSON.parse(key) as ModerationResourceScope;
const parseLinks = (key: string): string[] => JSON.parse(key) as string[];
const parseTimes = (key: string): TModerationAnswerTimes => JSON.parse(key) as TModerationAnswerTimes;

type TTap = { uri: string; own: string | null; held: boolean; labelled: string[] };
type TStoredRecord = Pick<ModerationModelSchema, 'is_blurred' | 'labelled' | 'found_at'>;

/** When each of `links` last answered, for the ones that have. */
function getAnswerTimes(links: readonly string[], viewerId: string | null): TModerationAnswerTimes {
  return Object.fromEntries(
    links.flatMap((link) => {
      const readAt = TagController.getResourceTagsReadAt({ uri: link, viewerId });
      return readAt === undefined ? [] : [[link, readAt]];
    }),
  );
}

/**
 * The links of a read that carry the moderator's label by their last answers, where its `tags` have it: `tags` are
 * all of them merged. Empty where the label is on none that is kept.
 */
function getLabelledLinks(
  tags: TResourceModerationTags['tags'],
  links: readonly string[],
  viewerId: string | null,
): string[] {
  if (!detectModerationFromTags(tags)) return [];
  return links.filter((link) =>
    detectModerationFromTags(TagController.getCachedResourceTags({ uri: link, viewerId }) ?? []),
  );
}

/**
 * The links of a read that is over which have each answered it in full without the moderator's label, also where
 * another has not (`partial`): a link not asked for (another spelling on a Nexus without `by_ids`), whose read failed
 * or whose answer was cut is none of them.
 */
function getLinksWithout(
  uri: string,
  { links, by_uri }: ModerationResourceScope,
  labelled: readonly string[],
  viewerId: string | null,
): string[] {
  return links.filter((link) => {
    // Its newest answer too: the read's own tags stand still while a tag of the viewer's is written
    const newest = TagController.getCachedResourceTags({ uri: link, viewerId }) ?? [];
    if (labelled.includes(link) || detectModerationFromTags(newest)) return false;
    const spellings = link === uri ? [] : [link];
    return !TagController.hasUnreadResourceTags({ uri: link, viewerId, spellings, spellingsByUri: by_uri });
  });
}

/**
 * Whether `blur` is stored for a label the `reveal` beside it does not answer, not found gone from all its links since
 * that label was found (`answeredAt`).
 */
function isHeldByBlur(
  blur: TStoredRecord | null | undefined,
  reveal: TStoredRecord | null | undefined,
  without: readonly string[],
  answeredAt?: TModerationAnswerTimes,
): boolean {
  if (!blur?.is_blurred || reveal?.is_blurred !== false || answersModerationLabel(reveal, blur.labelled)) return false;
  const since = getLinksFoundSince(blur, answeredAt);
  return !blur.labelled?.every((link) => without.includes(link) && !since.includes(link));
}

/** A moderation id and moderated labels are configured: without them no resource is moderated, nor its tags read for it. */
export function isResourceModerationConfigured(): boolean {
  return Boolean(getModerationId()) && getModeratedTags().length > 0;
}

/**
 * Whether an external resource or a pubky.app file is moderated, as a post is: its Nexus resource tags
 * (the rows its footer shows, `useResourceTags`, on the same link and spellings, so no read of its own)
 * carry a moderated label (`getModeratedTags`) set by the moderation id (`detectModerationFromTags`).
 *
 * The answer is kept as the post's is, a moderation record (`ModerationType.RESOURCE`) keyed by `uri`:
 * written (blurred) once the tags carry the label and none exists, so an earlier reveal stays revealed;
 * removed once they no longer do. Only a record that disagrees with the tags is written, so a card whose
 * record already says what its tags say opens no write. A full answer (`isAtReadLimit`) without the label
 * removes nothing: the label may be past the labels Nexus returned. Nor does the answer of only some of the
 * read's links (`partial`): the label may be on one without an answer. The record is followed reactively, so
 * a reveal on one card shows on every card of the resource; a reveal writes the record itself
 * (`revealResource`), so a tap before its first write stays revealed. The card that was tapped shows at
 * once, before that write is read back, and forgets the tap once the label is read as gone (by a read
 * that covers the record, or with the record already removed), or once a record it showed is removed
 * while its own read, cut or failed, is without the label (another card's read found it gone): a label
 * set again later blurs it again. A read that still carries the label, or is still loading, keeps the tap.
 * A tap on a card blurred by the record alone writes no reveal once that record is removed.
 *
 * A reveal is the resource's, not one link's: it is written under `uri` and the resource's own link
 * (`own`, the link its page reads) and read from both, so a card on the link as a post wrote it and the
 * resource page show the same. A reveal found on `own` is kept on `uri` too, for the cards that read
 * `uri` alone. No other link read along carries a reveal: two links that only share a spelling keep
 * their own. A blur found on `own` counts here too until every link it was found on answers without the label: a card
 * on a new share link may get no answer for `own` (a Nexus without `by_ids`), and is revealed by a tap as
 * any other. And a blur found on `uri` is kept under `own` too, where nothing is stored there yet: a card on the
 * own link then knows of it the same way. Any linked reveals in the removing read's `scope` (such as `own`, or a
 * share link when the resource's own page removes the record) are removed together where that read covers them, a reveal kept
 * under `own` alone too: a label set again later is not met by it. A reveal is not removed while a blur of a
 * wider read is left under `own`, which it still answers: it is kept there first.
 *
 * A reveal answers the label on the links it was on when it was made (`labelled`). Once a read is over, each of these
 * links that answered without the label is taken off every reveal made for it (`endResourceLabel`), whichever link the
 * reveal is under and whether or not the two cards know of each other; a reveal with none left is gone. It is taken off
 * a blur that is of other links too: a read of those alone then says that blur is gone. So a label
 * set again blurs again, and so does one on another link: a reveal that does not answer it counts as none
 * (`answersModerationLabel`), here, under `own`, and where a reveal would be copied over a blur. A blur stored under
 * one of the two links for a label the other's reveal does not answer holds the media until it is known to be gone
 * (`isHeldByBlur`). A tap is of every label the card was blurred by, and ends on the mounted card by the same rule; also
 * once all of them are gone and a blur is left that it was not of.
 *
 * An answer says nothing of a label found on that link since (`getLinksFoundSince`, by the times its record carries,
 * `found_at`): another tab reads the tags on its own. Such a record is neither removed nor taken for gone before its
 * links answer again.
 *
 * Cards of one resource read its tags on different links: a card with the card's other links, a link in
 * a post's text on the written link alone, the resource page by link on any Nexus. The record keeps the
 * narrowest read that found the label (`scope`), and only a read that covers it says the label is gone
 * (`coversModerationResourceScope`): a narrower read without the label keeps the record, shows what it
 * says, and removes nothing, so two cards never write and remove the record in turn. A read asks for the
 * removal once while it stays without the label, so reads that disagree for a while settle too.
 *
 * `pending` while the tags are not read yet and no record says more, so a card asks for none of its
 * media before it knows; with no moderation id or no moderated labels configured, or the viewer's
 * "blur censored" off (`shouldBlur`), it is `clear` at once. A failed tag read is `clear` unless a
 * record says otherwise, and so is one that is over without an answer for every link; while a link is still
 * being read, the others' answers without the label leave it `pending`.
 * `pending` too while the record, or the one under `own`, is not read yet (also where the own link arrives with the
 * card, beside a reveal already read), whatever the tags say: `blurred` is a settled answer, so a resource the viewer revealed is never
 * `blurred` for a moment when a card of it mounts (what is loaded for it is unloaded on `blurred`).
 *
 * A settled `clear` stays while the same links' tags or stored answers are read again (the viewer signed in
 * or out): what a clear link loaded is never held
 * again for a re-read, and only a read that finds the label, or a record of it, moves it to `blurred`
 * (through `pending` while a reveal on the own link is still read).
 * The kept answer is the one of the links it was read on: another `uri` starts again, `pending`, and so does a
 * link that arrives with the card (another spelling, the own link), whose tags, and the own link's record, are not
 * read yet. The card's media waits for them. What the link had loaded before is not new: a place that shows
 * it goes on (`keepsLoaded`, `useResourceMediaReveal`), as a loaded player does (`pending` unloads none).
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
  // What this read covers; as one value too, so effects follow its content, not the spellings array's identity.
  const scope = uri ? toModerationResourceScope(uri, spellings, spellingsByUri) : null;
  const scopeKey = JSON.stringify(scope);
  // The resource's own link, where this card reads its tags on another: a reveal is shared through it.
  const ownLink = own && own !== uri ? own : null;
  // A tap shows the media at once, before the record's write is read back; `held` once a record of the
  // resource is read while it lasts, so that record's removal ends it.
  // It is of what the card knew: once the card names the own link, whose stored blur may be of another label, the
  // stored answers decide.
  const [revealed, setRevealed] = useState<TTap | null>(null);
  const isTapped = revealed?.uri === uri && revealed.own === ownLink;
  const isRead = !tags.isLoading && !tags.isError;
  // While they load, a label in an answer read before is known: it blurs at once, and its absence says nothing.
  const isKnown = isOn && tags.isLoading && detectModerationFromTags(tags.kept);
  const detected = isKnown || (isOn && isRead ? detectModerationFromTags(tags.tags) : null);
  // Read without the label: proof it is gone, unless the answer was cut at Nexus' limit, or a link of the read has
  // not answered it in full (`partial`: still being read, also where an older answer is kept, failed, not asked
  // for, or with a moderated label some of whose taggers are not listed).
  const isCleared = detected === false && !tags.isAtReadLimit && !tags.partial;
  // The links the label is on, as far as known: what a reveal has to answer. One value too, for the effects.
  const labelled = detected
    ? getLabelledLinks((isKnown ? tags.kept : tags.tags) ?? [], scope?.links ?? [], viewerId)
    : [];
  const labelledKey = JSON.stringify(labelled);
  // The read is over, also where a link did not answer: only then is a stored reveal known to be of another label
  // than the ones found, as the link it was made for may answer last.
  const isOver = isRead && tags.partial !== 'reading';

  // The stored record, tagged with its `uri`, and the one of the resource's own link (tagged with it):
  // Dexie keeps the last answer while the next one is read.
  const stored = useLiveQuery(async () => {
    if (!isOn || !uri) return { uri, own: ownLink, record: null, ownRecord: null };
    // A failure is reported by the service (`Err.*`) and read as no record; the other link's record stands.
    const read = (link: string) => ModerationController.getResourceRecord(link).catch(() => null);
    // Both reads are issued at once, in the live query's own turn: a read issued after another has come
    // back may not be observed (docs/local-first.md, "a dependent read"), and the reveal would not follow.
    const [record, ownRecord] = await Promise.all([read(uri), ownLink ? read(ownLink) : null]);
    return { uri, own: ownLink, record, ownRecord };
  }, [isOn, uri, ownLink]);
  // `undefined` until the record of this `uri` was read. A reveal of another label counts as none.
  const read = stored?.uri === uri ? stored.record : undefined;
  const record = read?.is_blurred === false && isOver && !answersModerationLabel(read, labelled) ? null : read;
  // The links this read, once over, has found without the label.
  const without = uri && scope && isOver ? getLinksWithout(uri, scope, labelled, viewerId) : [];
  // When they answered: they say nothing of a label found since, by another tab.
  const answeredAt = getAnswerTimes(scope?.links ?? [], viewerId);
  const answeredAtKey = JSON.stringify(answeredAt);
  // The record and the one under the own link are both read: only then is either answer whole.
  const isStored = stored?.uri === uri && stored.own === ownLink;
  const ownRecord = isStored ? stored.ownRecord : undefined;
  const isRevealedOnOwn = ownRecord?.is_blurred === false && (!isOver || answersModerationLabel(ownRecord, labelled));
  // This read covers the one that found the label: without the label here, it is gone.
  const isCovered = Boolean(
    record &&
    scope &&
    coversModerationResourceScope(scope, record.scope) &&
    getLinksFoundSince(record, answeredAt).length === 0,
  );
  // The label was found on the own link (its page, another card), and this read does not say it is gone: not
  // where it has no answer for a link it was found on, as a feed card on a Nexus without `by_ids`. A full answer
  // of those links does, also where the page read them by link; that record is then the page's to remove.
  const isOwnBlurGone = Boolean(
    isCleared &&
    scope &&
    ownRecord?.is_blurred &&
    coversModerationResourceScope({ ...scope, by_uri: true }, ownRecord.scope) &&
    getLinksFoundSince(ownRecord, answeredAt).length === 0,
  );
  const isBlurredOnOwn = ownRecord?.is_blurred === true && !isOwnBlurGone;
  // The tap's answer ends with the label it revealed: once this read is without it and no record of a
  // wider read's finding is left (covered here, or already removed), the record alone decides again, so
  // a label set again later blurs this card as it does every other. So does the removal of a record it
  // showed, where this read is answered without the label (cut) or failed: another card's covering read
  // found it gone. A read still loading waits for its answer, and a record not written yet at the tap is
  // no removal: the tap holds until its write is read back.
  const isRemoved =
    revealed?.held === true && record === null && ownRecord === null && (detected === false || tags.isError);
  if (isTapped && ((isCleared && !isBlurredOnOwn && (isCovered || record === null)) || isRemoved)) {
    setRevealed(null);
  } else if (isTapped && !revealed.held && (record || ownRecord)) {
    setRevealed({ ...revealed, held: true });
  } else if (isTapped && isOver && revealed.labelled.length > 0) {
    // The tap was of the label on these links, as a stored reveal is: each is taken off once it answers without it,
    // and moved to another link, the label is another one, also where no read in between was without any.
    const left = revealed.labelled.filter((link) => !without.includes(link));
    const isOfAnother = labelled.length > 0 && !answersModerationLabel({ labelled: left }, labelled);
    // All of them gone, a stored blur the tap was not of decides, found on a link this card may not even ask for.
    const isOther = (found: typeof record) =>
      found?.is_blurred === true && !answersModerationLabel(revealed, found.labelled);
    const isTapOver = left.length === 0 && (labelled.length > 0 || isOther(record) || isOther(ownRecord));
    if (isOfAnother || isTapOver) setRevealed(null);
    else if (left.length > 0 && left.length < revealed.labelled.length) setRevealed({ ...revealed, labelled: left });
  }

  // The record follows the tags as last read, written only where the two disagree. With the label: written
  // when there is none, or where it says more than the record: a narrower read, and for a blur another link or a
  // later answer (a failed write was reported and is tried on the next read).
  const needsRecord =
    detected === true &&
    record !== undefined &&
    scope !== null &&
    (record === null ||
      ((isOver || record.is_blurred) && withModerationFinding(record, scope, labelled, answeredAt) !== null));
  useEffect(() => {
    if (!uri || !needsRecord) return;
    ModerationController.syncResource(
      uri,
      true,
      parseScope(scopeKey),
      parseLinks(labelledKey),
      parseTimes(answeredAtKey),
    ).catch(() => {});
  }, [uri, needsRecord, scopeKey, labelledKey, answeredAtKey]);
  // The label is the resource's: a blur found here is kept under its own link too, so a card on that link
  // knows it where Nexus is not asked for this one (no `by_ids`), also after a reload. Only where nothing is
  // stored there: a reveal, or what a read of the own link found, stands. Its scope is the links the label is
  // on, not all this card read: the own link's page may not know the link as written here (cleaned of its
  // tracking), and its answer without the label ends the blur all the same. So it waits for the read to be over:
  // the label may be on a link that answers last too.
  const needsOwnRecord =
    isOver &&
    detected === true &&
    isStored &&
    ownLink !== null &&
    ownRecord === null &&
    !isTapped &&
    record?.is_blurred !== false;
  useEffect(() => {
    if (!ownLink || !needsOwnRecord) return;
    const read = parseScope(scopeKey);
    const on = parseLinks(labelledKey);
    const links = on.length > 0 ? on : read.links;
    ModerationController.syncResource(ownLink, true, { ...read, links }, on, parseTimes(answeredAtKey)).catch(() => {});
  }, [ownLink, needsOwnRecord, scopeKey, labelledKey, answeredAtKey]);
  // Without the label, on a read that covers the record's: removed, asked once while this read stays
  // without it. A card whose older answer still has the label may write it again; this read then leaves it.
  // Any linked reveals in this read's `scope` (and `ownLink`, where not already in `scope.links`)
  // go with it when covered, so a label set again later blurs again; a record a wider read wrote
  // there (the page's, by link) is that read's to remove.
  // So does a reveal under the own link alone, with nothing under this one. But not a reveal here while the own
  // link's blur, of a wider read, stays: it is that blur's answer, copied to it below first.
  const isOwnRevealGone =
    isRevealedOnOwn &&
    record === null &&
    Boolean(scope && coversModerationResourceScope(scope, ownRecord?.scope)) &&
    getLinksFoundSince(ownRecord!, answeredAt).length === 0;
  const answersOwnBlur =
    record?.is_blurred === false && isBlurredOnOwn && answersModerationLabel(record, ownRecord?.labelled);
  const needsRemoval = (isCleared && ((isCovered && !answersOwnBlur) || isOwnRevealGone)) || isOwnBlurGone;
  const removedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isCleared) removedFor.current = null;
    const read = `${scopeKey} ${ownLink} ${answeredAtKey}`;
    if (!uri || !needsRemoval || removedFor.current === read) return;
    removedFor.current = read;
    const removalScope = parseScope(scopeKey);
    const times = parseTimes(answeredAtKey);
    ModerationController.syncResource(uri, false, removalScope, [], times).catch(() => {});
    if (ownLink && !removalScope.links.includes(ownLink)) {
      ModerationController.syncResource(ownLink, false, removalScope, [], times).catch(() => {});
    }
  }, [uri, ownLink, isCleared, needsRemoval, scopeKey, answeredAtKey]);

  // A blur that held the media for a label the other link's reveal does not answer is removed once this read has found
  // that label gone: else it would hold the media again whenever its links are read again.
  const isBlurAnswered = (blur: typeof record, reveal: typeof record) =>
    isHeldByBlur(blur, reveal, []) && !isHeldByBlur(blur, reveal, without, answeredAt);
  const answeredKey = JSON.stringify([
    ...(uri && isBlurAnswered(record, ownRecord) ? [uri] : []),
    ...(ownLink && isBlurAnswered(ownRecord, record) ? [ownLink] : []),
  ]);
  const withoutKey = JSON.stringify(without);
  // Once per answer: another tab whose older answer still has the label stores it again, and this one leaves it then.
  const endedFor = useRef<Record<string, string>>({});
  useEffect(() => {
    const links = parseLinks(withoutKey);
    const read = `${withoutKey} ${answeredAtKey}`;
    for (const link of parseLinks(answeredKey)) {
      if (endedFor.current[link] === read) continue;
      endedFor.current[link] = read;
      ModerationController.endResourceBlur(link, links, parseTimes(answeredAtKey)).catch(() => {});
    }
  }, [answeredKey, withoutKey, answeredAtKey]);

  // The label ends on a link that has answered without it, in the records under any link: once per answer.
  const foundWithout = isOn && isOver && (!detected || labelled.length > 0) ? tags.tags : null;
  useEffect(() => {
    if (!uri || !foundWithout) return;
    const gone = getLinksWithout(uri, parseScope(scopeKey), parseLinks(labelledKey), viewerId);
    if (gone.length > 0) ModerationController.endResourceLabel(gone, parseTimes(answeredAtKey)).catch(() => {});
  }, [uri, foundWithout, scopeKey, labelledKey, viewerId, answeredAtKey]);

  // A reveal made on the resource's own link is kept on this one too: a card that reads this link
  // alone (a link in a post's text) follows it. Not where this read removes the record with its label,
  // and only while the reveal copied is still stored (checked in the copy's write): a reveal removed
  // with the label never comes back through the other link.
  const needsReveal = isRevealedOnOwn && record?.is_blurred === true && !needsRemoval;
  useEffect(() => {
    if (uri && ownLink && needsReveal) ModerationController.copyResourceReveal(ownLink, uri).catch(() => {});
  }, [uri, ownLink, needsReveal]);
  // And the other way: a reveal made on this link before the resource's own link was known (its card
  // not read yet) is kept on the own link too, so the resource's page follows it; on the same terms.
  const needsOwnReveal =
    ownLink !== null && stored?.own === ownLink && !isRevealedOnOwn && record?.is_blurred === false && !needsRemoval;
  useEffect(() => {
    if (uri && ownLink && needsOwnReveal) ModerationController.copyResourceReveal(uri, ownLink).catch(() => {});
  }, [uri, ownLink, needsOwnReveal]);

  const reveal = () => {
    if (!uri) return;
    // Of every label it was blurred by: the ones found, and those of the blurs stored under both links.
    const blurs = [record, ownRecord].flatMap((found) => (found?.is_blurred && found.labelled) || []);
    const covered = [...new Set([...labelled, ...blurs])];
    setRevealed({ uri, own: ownLink, held: false, labelled: covered });
    // Blurred by a stored record alone, this link's or the own link's (this read without the label, cut or not
    // answered): the reveal is written only while one is stored, not after a covering read removed it.
    // What it was blurred by may be a label this read has already found gone: such a reveal ends at once.
    const gone = scope && foundWithout ? getLinksWithout(uri, scope, labelled, viewerId) : [];
    const { found_at } = toModerationFoundAt(
      covered,
      toModerationFoundAt(labelled, answeredAt).found_at,
      record?.found_at,
      ownRecord?.found_at,
    );
    ModerationController.revealResource(uri, ownLink, detected === true, covered, found_at)
      .then(() => (gone.length > 0 ? ModerationController.endResourceLabel(gone, answeredAt) : undefined))
      .catch(() => {});
  };

  // What the tags and the stored answers say now; `pending` while either is being read.
  const found = ((): TResourceModerationStatus => {
    if (!isOn || isTapped) return 'clear';
    // Until both stored answers are read either may still be a reveal, or a blur the other's reveal does not answer.
    if (!isStored) return 'pending';
    // One link's blur is of a label the other's reveal does not answer: it holds, whatever else is read, until each
    // link it was found on has answered without the label.
    if (isHeldByBlur(record, ownRecord, without, answeredAt) || isHeldByBlur(ownRecord, record, without, answeredAt)) {
      return isOver || tags.isError ? 'blurred' : 'pending';
    }
    const reveals = [isRevealedOnOwn ? ownRecord : null, record].filter((found) => found?.is_blurred === false);
    if (reveals.length > 0) {
      // One that names no link found labelled so far, nor one still to answer that this card asks for (its spellings
      // only where the page reads them by link, as another Nexus may not be asked for them), may not answer the
      // label: known at the end.
      const asked = (spellingsByUri ? scope?.links : uri ? [uri] : []) ?? [];
      const isOpen = (link: string) => TagController.hasUnreadResourceTags({ uri: link, viewerId });
      const mayAnswer = labelled.length > 0 ? [...labelled, ...asked.filter(isOpen)] : asked;
      const isAnswer = isOver || tags.isError || reveals.some((found) => answersModerationLabel(found!, mayAnswer));
      return isAnswer ? 'clear' : 'pending';
    }
    if (detected || isBlurredOnOwn) return 'blurred';
    // Read without the label on at least the links it was found on: gone, whatever the record still says.
    if (isCleared && isCovered) return 'clear';
    // The tags are not read (yet, or the read failed), cut without the label, or read on fewer links than
    // the label was found on: the record says what is known.
    if (record) return 'blurred';
    return (isRead && tags.partial !== 'reading') || tags.isError ? 'clear' : 'pending';
  })();
  // A link found clear stays clear while its tags or its stored answers are read again (the viewer signed in
  // or out), so what it loaded is not taken away and put back: only a read that finds the label, or a record
  // of it, blurs it. With the label found it is not kept, also while the reveal on the own link is still
  // read. Another link starts again, pending, as does this one with a link the clear answer was not read on
  // (its card's other links and own link, `links` and `own`); links that go away (the card is read again)
  // tell nothing new.
  const [clear, setClear] = useState<{ uri: string; own: string | null; links: string[] } | null>(null);
  // Nor past a tap, unless the card has named its own link since: what plays goes on until the stored answers are
  // read, also where it was revealed before (the record of this link).
  const wasTapped = revealed?.uri === uri && !isTapped;
  if (wasTapped && found !== 'pending') setRevealed(null);
  const isKept = !detected || wasTapped || record?.is_blurred === false;
  const wasClear = found === 'pending' && isKept && clear !== null && clear.uri === uri;
  const cleared = clear?.uri === uri ? clear.links : [];
  const newLinks = (scope?.links ?? []).filter((link) => !cleared.includes(link));
  const isNew = newLinks.length > 0 || (ownLink !== null && ownLink !== clear?.own);
  const known = wasClear && !isNew ? 'clear' : found;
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
