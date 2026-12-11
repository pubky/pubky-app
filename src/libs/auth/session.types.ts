import { z } from 'zod';
import type { Pubky } from '@/models/models.types';

export const sessionReferenceSchema = z.object({
  kind: z.literal('grant'),
  sessionStoreId: z.string().min(1),
  clientId: z.string().min(1),
  grantId: z.string().min(1),
  grantExpiresAt: z.number().finite(),
  tokenExpiresAt: z.number().finite(),
  /** Milliseconds; only used for queued cleanup whose SDK restore was rejected. */
  retirementRetryAt: z.number().finite().optional(),
});

/** Grant secrets stay in the SDK's IndexedDB; this record contains only public metadata. */
export type SessionReference = z.infer<typeof sessionReferenceSchema>;
/**
 * What the app knows of a signed-in session. The credential stays with the service that opened it; each session
 * has one view object, so comparing views compares sessions.
 */
export interface SessionView {
  pubky: Pubky;
  capabilities: readonly string[];
  clientId: string;
  grantId: string | null;
}

/** Identity of the active session that made a request; never persisted or sent across tabs. */
export type ActiveSessionFailure = { session: SessionView; generation: string };

/**
 * `social-migration`: the account must pass the social v1 migration gate before its session may
 * enter the store (ADR-0026); the session stays `null` and nothing acts as the account meanwhile.
 */
export type SessionRestoreStatus =
  'idle' | 'restoring' | 'ready' | 'temporary-error' | 'reauth-required' | 'social-migration';

export const persistedAuthSchema = z.object({
  currentUserPubky: z.string().nullable(),
  sessionReference: sessionReferenceSchema.nullable(),
  hasProfile: z.boolean().nullable(),
  generation: z.string(),
  /** Public cleanup boundary for Shop credentials; survives logout and same-account reauthorization. */
  shopCleanupEpoch: z.string().optional(),
  retiringSession: sessionReferenceSchema.nullable().default(null),
  /** All outstanding revocations, including those retained after local sign-out. */
  pendingRetirements: z.array(sessionReferenceSchema).optional(),
  /** A committed account switch must finish shared database cleanup before bootstrap. */
  needsAccountPreparation: z.boolean().optional(),
});
export type PersistedAuth = z.infer<typeof persistedAuthSchema>;

/** Include the single predecessor saved by earlier builds of the grant migration. */
export function pendingRetirements(record: {
  retiringSession?: SessionReference | null;
  pendingRetirements?: SessionReference[];
}): SessionReference[] {
  const references = [record.retiringSession, ...(record.pendingRetirements ?? [])];
  return [...new Map(references.filter((ref) => ref != null).map((ref) => [ref.sessionStoreId, ref])).values()];
}
