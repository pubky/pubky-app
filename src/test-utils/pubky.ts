import type { Keypair, Session } from '@synonymdev/pubky';
import { getAuthClientId } from '@/config/auth';
import type { SessionReference, SessionView } from '@/libs/auth/session.types';
import type { Pubky } from '@/models/models.types';
import { asOpaque } from './type-assertions';

/**
 * The app's view of a signed-in session. Root, like a grant saved by the former keypair sign-in: a test that wants a
 * narrow Ring session overrides `capabilities` (see {@link mockRingSession}).
 */
export const mockSession = (partial: Partial<SessionView> = {}): SessionView => ({
  pubky: 'mock-session-pubky',
  capabilities: ['/:rw'],
  clientId: getAuthClientId(),
  grantId: 'test-grant',
  ...partial,
});

/** A Pubky Ring session view granted exactly `capabilities` (a keypair session is root, see above). */
export const mockRingSession = (capabilities: string[], pubky = 'mock-session-pubky'): SessionView =>
  mockSession({ capabilities, pubky });

/**
 * Minimal `@synonymdev/pubky` `Session` double, for tests of the service that holds it. `Session` has a private
 * constructor, so tests supply a partial shape and the cast lives here. It carries a grant, as every app session does.
 */
export const mockSdkSession = (partial: Partial<Session> = {}): Session =>
  asOpaque<Session>({
    info: {
      publicKey: {
        z32: () => 'mock-session-pubky',
      },
      capabilities: ['/:rw'],
    },
    grant: {
      sessionInfo: async () => ({ clientId: getAuthClientId(), grantId: 'test-grant' }),
    },
    ...partial,
  });

/**
 * Minimal `@synonymdev/pubky` `Keypair` double.
 *
 * Same rationale as {@link mockSession} — `Keypair` cannot be instantiated
 * outside the SDK, so tests supply a partial shape through a single cast.
 */
export const mockKeypair = (partial: Partial<Keypair> = {}): Keypair => asOpaque<Keypair>({ ...partial });

/**
 * Tag a plain string as a `Pubky`. `Pubky` is currently a string
 * alias, but wrapping the construction in a helper keeps test call sites
 * self-documenting and future-proofs us against branding the type later.
 */
export const mockPubky = (id: string): Pubky => id as Pubky;

/** Staging-shaped valid pubky (52 × [a-z0-9]) for route / composite-id tests */
export const PUBKY_52_STAGING_FIXTURE = '68rkfi1d78baobycj6w4b7dga43o8qtnuhubban5at6qywrieb5y';

/** Valid-looking post id segment from the same environment */
export const POST_ID_STAGING_FIXTURE = '00353GZ1H40WG';

export const PUBKY_INVALID_TOO_LONG = `${PUBKY_52_STAGING_FIXTURE}x`;

/** 52 chars but invalid (uppercase breaks pubky identifier rules) */
export const PUBKY_INVALID_BAD_CHAR = `${PUBKY_52_STAGING_FIXTURE.slice(0, 51)}O`;

/** Public metadata for a durable app grant; contains no signing material. */
export const mockGrantReference = (id = 'test-grant'): SessionReference => ({
  kind: 'grant',
  sessionStoreId: id,
  grantId: id,
  clientId: getAuthClientId(),
  grantExpiresAt: 3_000_000_000,
  tokenExpiresAt: 2_000_000_000,
});
