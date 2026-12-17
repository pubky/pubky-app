import { z } from 'zod';

const cursorTimestamp = z.iso.datetime({ offset: true });

/** Match continuation timestamps before using stored text in a signed question. */
export function parsePubchiCursor(value: unknown): string | null {
  const parsed = cursorTimestamp.safeParse(value);
  return parsed.success && Number.isFinite(Date.parse(parsed.data)) ? parsed.data : null;
}
