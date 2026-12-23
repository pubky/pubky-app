import { SETTINGS_ROUTES } from '@/app/routes';
import { AppError } from '@/libs/error/error';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { isPubchiErrorCode, type PubchiErrorCode } from './errors';

/** Failures the App names itself, next to the codes the service returns. */
type LocalFailure =
  | 'BROWSER_NOT_SET_UP'
  | 'CONNECTION_FAILED'
  | 'REQUEST_TIMEOUT'
  | 'PUBCHI_UNAVAILABLE'
  | 'HOMESERVER_UNAVAILABLE'
  | 'TAGS_NOT_ADDED'
  | 'TAG_POST_MISSING'
  | 'TAG_PROFILE_MISSING';
export type PubchiFailureCode = PubchiErrorCode | LocalFailure;

/** Keys of the `PubchiErrors` namespace. */
export type PubchiErrorMessageKey =
  | 'unexpected'
  | 'notAuthorized'
  | 'browserNotSetUp'
  | 'clock'
  | 'replayed'
  | 'offline'
  | 'timeout'
  | 'unavailable'
  | 'unfinished'
  | 'homeserver'
  | 'readOnly'
  | 'expired'
  | 'targetChanged'
  | 'tagsNotAdded'
  | 'tagPostMissing'
  | 'tagProfileMissing'
  | 'feedInvalid'
  | 'feedLikes'
  | 'feedReach'
  | 'feedDisabled'
  | 'purposeUnsupported'
  | 'budget'
  | 'rateLimited'
  | 'modelForbidden'
  | 'modelUnavailable'
  | 'notEnrolled'
  | 'appOutdated'
  | 'siteNotConfigured';

export type PubchiErrorCopy = {
  messageKey: PubchiErrorMessageKey;
  supportCode?: string;
  settingsLink?: string;
};

const MESSAGE_KEYS: Partial<Record<PubchiFailureCode, PubchiErrorMessageKey>> = {
  UNAUTHORIZED: 'notAuthorized',
  SIGNATURE_INVALID: 'notAuthorized',
  BODY_HASH_MISMATCH: 'notAuthorized',
  ASKER_MISMATCH: 'notAuthorized',
  BOT_MISMATCH: 'notAuthorized',
  DELEGATION_NOT_FOUND: 'notAuthorized',
  DELEGATION_INVALID: 'notAuthorized',
  DELEGATION_EXPIRED: 'notAuthorized',
  DELEGATION_PURPOSE_FORBIDDEN: 'notAuthorized',
  DELEGATION_OWNER_MISMATCH: 'notAuthorized',
  BROWSER_NOT_SET_UP: 'browserNotSetUp',
  REQUEST_EXPIRED: 'clock',
  CLOCK_SKEW: 'clock',
  NONCE_REPLAY: 'replayed',
  CONNECTION_FAILED: 'offline',
  REQUEST_TIMEOUT: 'timeout',
  PUBCHI_UNAVAILABLE: 'unavailable',
  UPSTREAM_UNAVAILABLE: 'unfinished',
  HOMESERVER_UNAVAILABLE: 'homeserver',
  PUBCHI_READ_ONLY: 'readOnly',
  PROPOSAL_EXPIRED: 'expired',
  TARGET_CHANGED: 'targetChanged',
  TAGS_NOT_ADDED: 'tagsNotAdded',
  TAG_POST_MISSING: 'tagPostMissing',
  TAG_PROFILE_MISSING: 'tagProfileMissing',
  FEED_SPECS_INVALID: 'feedInvalid',
  FEED_UNSUPPORTED_LIKES: 'feedLikes',
  FEED_UNSUPPORTED_REACH: 'feedReach',
  FEED_DISABLED: 'feedDisabled',
  PURPOSE_UNSUPPORTED: 'purposeUnsupported',
  BUDGET_EXCEEDED: 'budget',
  RATE_LIMITED: 'rateLimited',
  BRAIN_FORBIDDEN: 'modelForbidden',
  BRAIN_UNAVAILABLE: 'modelUnavailable',
  TENANT_NOT_ENROLLED: 'notEnrolled',
  VERSION_UNSUPPORTED: 'appOutdated',
  AUDIENCE_MISMATCH: 'siteNotConfigured',
};

/** The user cannot act on these alone, so the code helps whoever they ask. */
const WITH_SUPPORT_CODE = new Set<PubchiErrorMessageKey>([
  'notAuthorized',
  'offline',
  'timeout',
  'unavailable',
  'unfinished',
  'siteNotConfigured',
]);
const SETTINGS_LINKS: Partial<Record<PubchiErrorMessageKey, string>> = {
  notAuthorized: SETTINGS_ROUTES.PUBCHI,
  browserNotSetUp: SETTINGS_ROUTES.PUBCHI,
  notEnrolled: SETTINGS_ROUTES.PUBCHI,
  readOnly: `${SETTINGS_ROUTES.PUBCHI}#tier`,
};

/** Maps structured failures to public copy without exposing transport or backend messages. */
export function pubchiQueryErrorCode(error: unknown): PubchiFailureCode {
  if (!(error instanceof AppError)) return 'SCHEMA_INVALID';
  if (isPubchiErrorCode(error.context?.pubchiCode)) return error.context.pubchiCode;
  const transport =
    error.category === ErrorCategory.Network ||
    error.category === ErrorCategory.Timeout ||
    error.category === ErrorCategory.Server;
  // A question can also fail while reading the owner's own data, before anything is sent to Pubchi.
  if (transport && error.service === ErrorService.Homeserver) return 'HOMESERVER_UNAVAILABLE';
  if (error.category === ErrorCategory.Network) return 'CONNECTION_FAILED';
  if (error.category === ErrorCategory.Timeout) return 'REQUEST_TIMEOUT';
  if (error.category === ErrorCategory.Server && error.code === ServerErrorCode.SERVICE_UNAVAILABLE) {
    return 'PUBCHI_UNAVAILABLE';
  }
  return 'SCHEMA_INVALID';
}

export function pubchiErrorCopy(code: string | undefined): PubchiErrorCopy {
  const messageKey = MESSAGE_KEYS[code as PubchiFailureCode] ?? 'unexpected';
  const settingsLink = SETTINGS_LINKS[messageKey];
  return {
    messageKey,
    ...(code && WITH_SUPPORT_CODE.has(messageKey) ? { supportCode: code } : {}),
    ...(settingsLink ? { settingsLink } : {}),
  };
}
