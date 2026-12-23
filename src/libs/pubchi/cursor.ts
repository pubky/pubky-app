import { idMicros, microsToDate, ValidationError } from 'pubky-social-specs';
import { z } from 'zod';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { parsePublicSocialUri } from '@/libs/pubchi/uri';

const cursorTimestamp = z.iso.datetime({ offset: true });

/** Match continuation timestamps before using stored text in a signed question. */
export function parsePubchiCursor(value: unknown): string | null {
  const parsed = cursorTimestamp.safeParse(value);
  return parsed.success && Number.isFinite(Date.parse(parsed.data)) ? parsed.data : null;
}

type CatchUpAnswer = Pick<PubchiAnswerV1, 'continuation' | 'evidence' | 'tool_trace_summary'>;

/** How many posts and replies one catch-up answer lists. The service can have read more of them. */
const LISTED_PER_SECTION = { followed_posts: 15, replies_to_you: 10 } as const;

/**
 * More events were waiting than the service reads at once, so it answered with the oldest ones. A lookup can have
 * failed as well: the answer does not tell the two apart.
 */
export function isCutCatchUp({ continuation, tool_trace_summary: trace }: CatchUpAnswer): boolean {
  return continuation !== undefined && !continuation.complete && trace.truncated;
}

/**
 * Where to go on after a cut answer: the creation time of the last post or reply it lists. The service lists each
 * section in the order it received the events, so the last item is safer than the largest time, which one clock that
 * runs fast can move ahead. A full section can hide later events that were read, so the place never passes its last
 * item. Tags have no time in the answer. Null when the place would not move forward.
 */
export function nextCatchUpPosition(answer: CatchUpAnswer): string | null {
  const { continuation, evidence } = answer;
  if (!continuation || !isCutCatchUp(answer)) return null;
  const since = Date.parse(continuation.since);
  const until = Date.parse(continuation.until);
  const sections = Object.entries(LISTED_PER_SECTION).map(([section, limit]) => {
    const items = evidence.filter((item) => item.section === section);
    // An old post that was edited is listed among the new ones. Its creation time says nothing about its place there.
    const times = items.map(({ uri }) => postCreatedAt(uri)).filter((time) => time > since && time <= until);
    return { full: items.length >= limit, last: times.at(-1) ?? -Infinity };
  });
  const position = Math.min(
    Math.max(...sections.map(({ last }) => last)),
    ...sections.filter(({ full }) => full).map(({ last }) => last),
  );
  return position > since ? new Date(position).toISOString() : null;
}

/** `NaN` for anything but a post with a real creation time in its id. */
function postCreatedAt(uri: string): number {
  const parsed = parsePublicSocialUri(uri);
  if (parsed?.kind !== 'post') return NaN;
  try {
    return microsToDate(idMicros(parsed.id)).getTime();
  } catch (error) {
    if (error instanceof ValidationError) return NaN;
    throw error;
  }
}
