'use client';

import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { detectModerationFromTags } from '@/application/moderation/moderation.utils';
import { getModeratedTags, getModerationId } from '@/config/moderation';
import { ModerationController } from '@/controllers/moderation/moderation';
import { ModerationType } from '@/models/moderation/moderation.schema';
import { useSettingsStore } from '@/stores/settings/settings.store';
import type {
  TResourceModerationStatus,
  TResourceModerationTags,
  UseResourceModerationResult,
} from './useResourceModeration.types';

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
 * `pending` while the tags are not read yet and no record says more, so a card asks for none of its
 * media before it knows; with no moderation id or no moderated labels configured, or the viewer's
 * "blur censored" off (`shouldBlur`), it is `clear` at once. A failed tag read is `clear` unless a
 * record says otherwise.
 *
 * @param uri - The URI the tags are read on (`getResourceTarget`'s `uri`; a file's URI as tagged); `null` is `clear`
 * @param tags - Its tags (`useResourceTags`, or a stream row's); `isLoading` while they are read
 */
export function useResourceModeration(uri: string | null, tags: TResourceModerationTags): UseResourceModerationResult {
  const blurCensored = useSettingsStore((state) => state.privacy.blurCensored);
  const isOn = Boolean(uri) && isResourceModerationConfigured();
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
      return { uri, record: await ModerationController.getModerationStatus(uri, ModerationType.RESOURCE) };
    } catch {
      // Reported by the service (`Err.*`): read as no record.
      return { uri, record: null };
    }
  }, [isOn, uri, blurCensored]);
  // `undefined` until the record of this `uri` was read.
  const record = stored?.uri === uri ? stored.record : undefined;
  const hasRecord = record === undefined ? null : Boolean(record?.is_moderated);

  // The record follows the tags as last read, written only where the two disagree: `true` writes it
  // (blurred), `false` removes it. A failed write was reported and is tried on the next read.
  const sync = hasRecord === null ? null : detected && !hasRecord ? true : isCleared && hasRecord ? false : null;
  useEffect(() => {
    if (!uri || sync === null) return;
    ModerationController.syncResource(uri, sync).catch(() => {});
  }, [uri, sync]);

  const reveal = () => {
    if (!uri) return;
    setRevealedUri(uri);
    ModerationController.revealResource(uri).catch(() => {});
  };

  const status = ((): TResourceModerationStatus => {
    if (!isOn || !blurCensored || revealedUri === uri) return 'clear';
    if (detected) return record?.is_moderated && !record.is_blurred ? 'clear' : 'blurred';
    if (isCleared) return 'clear';
    // The tags are not read (yet, or the read failed), or cut without the label: the record says what is known.
    if (record?.is_moderated) return record.is_blurred ? 'blurred' : 'clear';
    if (record === undefined) return 'pending';
    return isRead || tags.isError ? 'clear' : 'pending';
  })();

  return { status, reveal };
}
