'use client';

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { detectModerationFromTags } from '@/application/moderation/moderation.utils';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import {
  coversModerationResourceScope,
  isNarrowerModerationResourceScope,
  toModerationResourceScope,
} from '@/models/moderation/moderation.helpers';
import type { ModerationResourceScope } from '@/models/moderation/moderation.schema';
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
 * removes nothing: the label may be past the labels Nexus returned. The record is followed reactively, so
 * a reveal on one card shows on every card of the resource; a reveal writes the record itself
 * (`revealResource`), so a tap before its first write stays revealed.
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
 * record says otherwise.
 *
 * @param uri - The URI the tags are read on (`getResourceTarget`'s `uri`; a file's URI as tagged); `null` is `clear`
 * @param tags - Its tags (`useResourceTags`); `isLoading` while they are read
 * @param read - What that read covers besides `uri`: the spellings read along, and `spellingsByUri`
 */
export function useResourceModeration(
  uri: string | null,
  tags: TResourceModerationTags,
  { spellings, spellingsByUri = false }: TResourceModerationRead = {},
): UseResourceModerationResult {
  const blurCensored = useSettingsStore((state) => state.privacy.blurCensored);
  const isOn = Boolean(uri) && isResourceModerationConfigured();
  // What this read covers; as one value too, so effects follow its content, not the spellings array's identity.
  const scope = uri ? toModerationResourceScope(uri, spellings, spellingsByUri) : null;
  const scopeKey = JSON.stringify(scope);
  // A tap shows the media at once, before the record's write is read back.
  const [revealedUri, setRevealedUri] = useState<string | null>(null);
  const isRead = !tags.isLoading && !tags.isError;
  const detected = isOn && isRead ? detectModerationFromTags(tags.tags) : null;
  // Read without the label: proof it is gone, unless the answer was cut at Nexus' limit.
  const isCleared = detected === false && !tags.isAtReadLimit;

  // The stored record, tagged with its `uri`: Dexie keeps the last answer while the next one is read.
  const stored = useLiveQuery(async () => {
    if (!isOn || !uri) return { uri, record: null };
    try {
      return { uri, record: await ModerationController.getResourceRecord(uri) };
    } catch {
      // Reported by the service (`Err.*`): read as no record.
      return { uri, record: null };
    }
  }, [isOn, uri]);
  // `undefined` until the record of this `uri` was read.
  const record = stored?.uri === uri ? stored.record : undefined;
  // This read covers the one that found the label: without the label here, it is gone.
  const isCovered = Boolean(record && scope && coversModerationResourceScope(scope, record.scope));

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
  // Without the label, on a read that covers the record's: removed, asked once while this read stays
  // without it. A card whose older answer still has the label may write it again; this read then leaves it.
  const needsRemoval = isCleared && isCovered;
  const removedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isCleared) removedFor.current = null;
    if (!uri || !needsRemoval || removedFor.current === scopeKey) return;
    removedFor.current = scopeKey;
    ModerationController.syncResource(uri, false, parseScope(scopeKey)).catch(() => {});
  }, [uri, isCleared, needsRemoval, scopeKey]);

  const reveal = () => {
    if (!uri) return;
    setRevealedUri(uri);
    ModerationController.revealResource(uri).catch(() => {});
  };

  const status = ((): TResourceModerationStatus => {
    if (!isOn || !blurCensored || revealedUri === uri) return 'clear';
    if (detected) return record && !record.is_blurred ? 'clear' : 'blurred';
    // Read without the label on at least the links it was found on: gone, whatever the record still says.
    if (isCleared && isCovered) return 'clear';
    // The tags are not read (yet, or the read failed), cut without the label, or read on fewer links than
    // the label was found on: the record says what is known.
    if (record) return record.is_blurred ? 'blurred' : 'clear';
    if (record === undefined) return 'pending';
    return isRead || tags.isError ? 'clear' : 'pending';
  })();

  return { status, reveal };
}
