'use client';

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { detectModerationFromTags } from '@/application/moderation/moderation.utils';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { TagController } from '@/controllers/tag/tag';
import {
  coversModerationResourceScope,
  isNarrowerModerationResourceScope,
  toModerationResourceScope,
} from '@/models/moderation/moderation.helpers';
import type { ModerationResourceScope } from '@/models/moderation/moderation.schema';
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
 * `pending` too while the record, or the one under `own`, is not read yet,
 * whatever the tags say: `blurred` is a settled answer, so a resource the viewer revealed is never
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
  const isOn = Boolean(uri) && isResourceModerationConfigured();
  // What this read covers; as one value too, so effects follow its content, not the spellings array's identity.
  const scope = uri ? toModerationResourceScope(uri, spellings, spellingsByUri) : null;
  const scopeKey = JSON.stringify(scope);
  // The resource's own link, where this card reads its tags on another: a reveal is shared through it.
  const ownLink = own && own !== uri ? own : null;
  // A tap shows the media at once, before the record's write is read back; `held` once a record of the
  // resource is read while it lasts, so that record's removal ends it.
  const [revealed, setRevealed] = useState<{ uri: string; held: boolean } | null>(null);
  const isTapped = revealed?.uri === uri;
  const isRead = !tags.isLoading && !tags.isError;
  // While they load, a label in an answer read before is known: it blurs at once, and its absence says nothing.
  const isKnown = isOn && tags.isLoading && detectModerationFromTags(tags.kept);
  const detected = isKnown || (isOn && isRead ? detectModerationFromTags(tags.tags) : null);
  // Read without the label: proof it is gone, unless the answer was cut at Nexus' limit, or a link of the read has
  // not answered it in full (`partial`: still being read, also where an older answer is kept, failed, not asked
  // for, or with a moderated label some of whose taggers are not listed).
  const isCleared = detected === false && !tags.isAtReadLimit && !tags.partial;

  // The stored record, tagged with its `uri`, and the one of the resource's own link (tagged with it):
  // Dexie keeps the last answer while the next one is read.
  const stored = useLiveQuery(async () => {
    if (!isOn || !uri) return { uri, own: ownLink, record: null, ownRecord: null };
    try {
      // Both reads are issued at once, in the live query's own turn: a read issued after another has come
      // back may not be observed (docs/local-first.md, "a dependent read"), and the reveal would not follow.
      const [record, ownRecord] = await Promise.all([
        ModerationController.getResourceRecord(uri),
        ownLink ? ModerationController.getResourceRecord(ownLink) : null,
      ]);
      return { uri, own: ownLink, record, ownRecord };
    } catch {
      // Reported by the service (`Err.*`): read as no record.
      return { uri, own: ownLink, record: null, ownRecord: null };
    }
  }, [isOn, uri, ownLink]);
  // `undefined` until the record of this `uri` was read.
  const record = stored?.uri === uri ? stored.record : undefined;
  // The record and the one under the own link are both read: only then is a blur known.
  const isStored = stored?.uri === uri && stored.own === ownLink;
  const ownRecord = isStored ? stored.ownRecord : undefined;
  const isRevealedOnOwn = ownRecord?.is_blurred === false;
  // This read covers the one that found the label: without the label here, it is gone.
  const isCovered = Boolean(record && scope && coversModerationResourceScope(scope, record.scope));
  // The label was found on the own link (its page, another card), and this read does not say it is gone: not
  // where it has no answer for a link it was found on, as a feed card on a Nexus without `by_ids`. A full answer
  // of those links does, also where the page read them by link; that record is then the page's to remove.
  const isOwnBlurGone = Boolean(
    isCleared &&
    scope &&
    ownRecord?.is_blurred &&
    coversModerationResourceScope({ ...scope, by_uri: true }, ownRecord.scope),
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
  } else if (isTapped && !revealed.held && (record || ownRecord)) setRevealed({ uri: revealed.uri, held: true });

  // The record follows the tags as last read, written only where the two disagree. With the label: written
  // when there is none, or to keep the narrowest read that found it (a failed write was reported and is
  // tried on the next read).
  const needsRecord =
    detected === true &&
    record !== undefined &&
    scope !== null &&
    (record === null || !record.scope || isNarrowerModerationResourceScope(scope, record.scope));
  useEffect(() => {
    if (!uri || !needsRecord) return;
    ModerationController.syncResource(uri, true, parseScope(scopeKey)).catch(() => {});
  }, [uri, needsRecord, scopeKey]);
  // The label is the resource's: a blur found here is kept under its own link too, so a card on that link
  // knows it where Nexus is not asked for this one (no `by_ids`), also after a reload. Only where nothing is
  // stored there: a reveal, or what a read of the own link found, stands. Its scope is the links the label is
  // on, not all this card read: the own link's page may not know the link as written here (cleaned of its
  // tracking), and its answer without the label ends the blur all the same. So it waits for the read to be over:
  // the label may be on a link that answers last too.
  const needsOwnRecord =
    isRead &&
    tags.partial !== 'reading' &&
    detected === true &&
    isStored &&
    ownLink !== null &&
    ownRecord === null &&
    !isTapped &&
    record?.is_blurred !== false;
  useEffect(() => {
    if (!ownLink || !needsOwnRecord) return;
    const read = parseScope(scopeKey);
    const viewerId = useAuthStore.getState().currentUserPubky;
    const labelled = read.links.filter((link) =>
      detectModerationFromTags(TagController.getCachedResourceTags({ uri: link, viewerId }) ?? []),
    );
    const links = labelled.length > 0 ? labelled : read.links;
    ModerationController.syncResource(ownLink, true, { ...read, links }).catch(() => {});
  }, [ownLink, needsOwnRecord, scopeKey]);
  // Without the label, on a read that covers the record's: removed, asked once while this read stays
  // without it. A card whose older answer still has the label may write it again; this read then leaves it.
  // Any linked reveals in this read's `scope` (and `ownLink`, where not already in `scope.links`)
  // go with it when covered, so a label set again later blurs again; a record a wider read wrote
  // there (the page's, by link) is that read's to remove.
  // So does a reveal under the own link alone, with nothing under this one. But not a reveal here while the own
  // link's blur, of a wider read, stays: it is that blur's answer, copied to it below first.
  const isOwnRevealGone =
    isRevealedOnOwn && record === null && Boolean(scope && coversModerationResourceScope(scope, ownRecord?.scope));
  const answersOwnBlur = record?.is_blurred === false && isBlurredOnOwn;
  const needsRemoval = (isCleared && ((isCovered && !answersOwnBlur) || isOwnRevealGone)) || isOwnBlurGone;
  const removedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isCleared) removedFor.current = null;
    const read = `${scopeKey} ${ownLink}`;
    if (!uri || !needsRemoval || removedFor.current === read) return;
    removedFor.current = read;
    const removalScope = parseScope(scopeKey);
    ModerationController.syncResource(uri, false, removalScope).catch(() => {});
    if (ownLink && !removalScope.links.includes(ownLink)) {
      ModerationController.syncResource(ownLink, false, removalScope).catch(() => {});
    }
  }, [uri, ownLink, isCleared, needsRemoval, scopeKey]);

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
    setRevealed({ uri, held: false });
    // Blurred by a stored record alone, this link's or the own link's (this read without the label, cut or not
    // answered): the reveal is written only while one is stored, not after a covering read removed it.
    ModerationController.revealResource(uri, ownLink, detected === true).catch(() => {});
  };

  // What the tags and the stored answers say now; `pending` while either is being read.
  const found = ((): TResourceModerationStatus => {
    if (!isOn || isTapped || isRevealedOnOwn) return 'clear';
    // Blurred once the stored answers are read: until then a reveal may still be found.
    const blurred = isStored ? 'blurred' : 'pending';
    if (record && !record.is_blurred) return 'clear';
    if (detected || isBlurredOnOwn) return blurred;
    // Either stored answer may still say it is moderated, also with the tags read.
    if (!isStored) return 'pending';
    // Read without the label on at least the links it was found on: gone, whatever the record still says.
    if (isCleared && isCovered) return 'clear';
    // The tags are not read (yet, or the read failed), cut without the label, or read on fewer links than
    // the label was found on: the record says what is known.
    if (record) return blurred;
    return (isRead && tags.partial !== 'reading') || tags.isError ? 'clear' : 'pending';
  })();
  // A link found clear stays clear while its tags or its stored answers are read again (the viewer signed in
  // or out), so what it loaded is not taken away and put back: only a read that finds the label, or a record
  // of it, blurs it. With the label found it is not kept, also while the reveal on the own link is still
  // read. Another link starts again, pending, as does this one with a link the clear answer was not read on
  // (its card's other links and own link, `links` and `own`); links that go away (the card is read again)
  // tell nothing new.
  const [clear, setClear] = useState<{ uri: string; own: string | null; links: string[] } | null>(null);
  const wasClear = found === 'pending' && !detected && clear !== null && clear.uri === uri;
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
