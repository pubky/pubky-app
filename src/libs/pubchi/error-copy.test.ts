import { describe, expect, it } from 'vitest';
import { AppError } from '@/libs/error/error';
import {
  AuthErrorCode,
  type ErrorCodeByCategory,
  NetworkErrorCode,
  ServerErrorCode,
  TimeoutErrorCode,
  ValidationErrorCode,
} from '@/libs/error/error.codes';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import messages from '../../../messages/en-US.json';
import {
  pubchiErrorCopy,
  type PubchiErrorMessageKey,
  type PubchiFailureCode,
  pubchiQueryErrorCode,
} from './error-copy';
import { RUNTIME_ERROR_CODES } from './errors';
import { ERROR_CODES } from './schemas/codes';

/** Written out in full, so a new code does not compile until someone decides what the user reads. */
const EXPECTED_KEYS = {
  // The service refused this browser or this request.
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
  TENANT_NOT_ENROLLED: 'notEnrolled',
  AUDIENCE_MISMATCH: 'siteNotConfigured',
  VERSION_UNSUPPORTED: 'appOutdated',
  // No answer, or an answer that could not be finished.
  CONNECTION_FAILED: 'offline',
  REQUEST_TIMEOUT: 'timeout',
  PUBCHI_UNAVAILABLE: 'unavailable',
  UPSTREAM_UNAVAILABLE: 'unfinished',
  HOMESERVER_UNAVAILABLE: 'homeserver',
  // Limits, models and requests that are not supported.
  BUDGET_EXCEEDED: 'budget',
  RATE_LIMITED: 'rateLimited',
  BRAIN_FORBIDDEN: 'modelForbidden',
  BRAIN_UNAVAILABLE: 'modelUnavailable',
  PURPOSE_UNSUPPORTED: 'purposeUnsupported',
  FEED_DISABLED: 'feedDisabled',
  FEED_SPECS_INVALID: 'feedInvalid',
  FEED_UNSUPPORTED_LIKES: 'feedLikes',
  FEED_UNSUPPORTED_REACH: 'feedReach',
  // An approval that the App refuses or could not finish.
  PUBCHI_READ_ONLY: 'readOnly',
  PROPOSAL_EXPIRED: 'expired',
  TARGET_CHANGED: 'targetChanged',
  TAGS_NOT_ADDED: 'tagsNotAdded',
  // A question about "this" post or profile without one.
  TAG_POST_MISSING: 'tagPostMissing',
  TAG_PROFILE_MISSING: 'tagProfileMissing',
  // Faults the user can do nothing about.
  SCHEMA_INVALID: 'unexpected',
  DOCUMENT_TOO_LARGE: 'unexpected',
  UNKNOWN_FIELD: 'unexpected',
  FORBIDDEN_SECRET: 'unexpected',
  FORBIDDEN_PRIVATE: 'unexpected',
  FORBIDDEN_FINANCIAL: 'unexpected',
  FORBIDDEN_SENSITIVE: 'unexpected',
  FORBIDDEN_SURVEILLANCE: 'unexpected',
  FORBIDDEN_INTERNAL: 'unexpected',
  FORBIDDEN_ARBITRARY: 'unexpected',
  INVALID_PUBKY: 'unexpected',
  TIER_UNSUPPORTED: 'unexpected',
  BUDGET_NOT_FIXED: 'unexpected',
  REQUEST_MALFORMED: 'unexpected',
  PATH_FORBIDDEN: 'unexpected',
  URI_FORBIDDEN: 'unexpected',
} satisfies Record<PubchiFailureCode, PubchiErrorMessageKey>;

type Failure = { [C in ErrorCategory]: { category: C; code: ErrorCodeByCategory[C] } }[ErrorCategory];
const appError = (failure: Failure, service: ErrorService, context: Record<string, unknown> = {}) =>
  new AppError({ ...failure, message: 'private detail', service, operation: 'query', context });

describe('pubchiErrorCopy', () => {
  it.each(Object.entries(EXPECTED_KEYS))('explains %s with the message %s', (code, messageKey) => {
    expect(pubchiErrorCopy(code).messageKey).toBe(messageKey);
  });

  it('covers every code the service can return', () => {
    expect(Object.keys(EXPECTED_KEYS)).toEqual(expect.arrayContaining([...ERROR_CODES, ...RUNTIME_ERROR_CODES]));
  });

  it('uses only messages that exist, and leaves none unused', () => {
    const catalog: Record<string, string> = messages.PubchiErrors;
    expect(Object.keys(catalog).sort()).toEqual([...new Set(Object.values(EXPECTED_KEYS))].sort());
    for (const text of Object.values(catalog)) expect(text.trim()).not.toBe('');
  });

  it.each([undefined, 'NEW_SERVICE_CODE', 'Failed to fetch https://private.example', 'private backend detail'])(
    'does not repeat unknown text: %s',
    (code) => {
      expect(pubchiErrorCopy(code)).toEqual({ messageKey: 'unexpected' });
    },
  );

  it('gives a support code only for a failure the user cannot solve alone', () => {
    expect(pubchiErrorCopy('UPSTREAM_UNAVAILABLE').supportCode).toBe('UPSTREAM_UNAVAILABLE');
    expect(pubchiErrorCopy('AUDIENCE_MISMATCH').supportCode).toBe('AUDIENCE_MISMATCH');
    expect(pubchiErrorCopy('BUDGET_EXCEEDED')).toEqual({ messageKey: 'budget' });
    expect(pubchiErrorCopy('CLOCK_SKEW')).toEqual({ messageKey: 'clock' });
  });

  it('links to the setting that solves the problem', () => {
    expect(pubchiErrorCopy('SIGNATURE_INVALID').settingsLink).toBe('/settings/pubchi');
    expect(pubchiErrorCopy('TENANT_NOT_ENROLLED').settingsLink).toBe('/settings/pubchi');
    expect(pubchiErrorCopy('PUBCHI_READ_ONLY').settingsLink).toBe('/settings/pubchi#tier');
    expect(pubchiErrorCopy('REQUEST_TIMEOUT').settingsLink).toBeUndefined();
  });
});

describe('pubchiQueryErrorCode', () => {
  it.each(Object.values(NetworkErrorCode))('maps network code %s without relying on its message', (code) => {
    const error = appError({ category: ErrorCategory.Network, code }, ErrorService.Pubchi);
    expect(pubchiQueryErrorCode(error)).toBe('CONNECTION_FAILED');
  });

  it.each(Object.values(TimeoutErrorCode))('maps timeout code %s to retry guidance', (code) => {
    const error = appError({ category: ErrorCategory.Timeout, code }, ErrorService.Pubchi);
    expect(pubchiQueryErrorCode(error)).toBe('REQUEST_TIMEOUT');
  });

  // "What did I miss?" and the saved context are read from the homeserver before Pubchi is asked.
  it.each<Failure>([
    { category: ErrorCategory.Network, code: NetworkErrorCode.CONNECTION_FAILED },
    { category: ErrorCategory.Timeout, code: TimeoutErrorCode.REQUEST_TIMEOUT },
    { category: ErrorCategory.Server, code: ServerErrorCode.SERVICE_UNAVAILABLE },
    { category: ErrorCategory.Server, code: ServerErrorCode.INTERNAL_ERROR },
  ])('does not blame Pubchi for a homeserver $category failure ($code)', (failure) => {
    expect(pubchiQueryErrorCode(appError(failure, ErrorService.Homeserver))).toBe('HOMESERVER_UNAVAILABLE');
  });

  it('keeps a homeserver refusal generic, because waiting does not solve it', () => {
    const refused = appError({ category: ErrorCategory.Auth, code: AuthErrorCode.FORBIDDEN }, ErrorService.Homeserver);
    expect(pubchiQueryErrorCode(refused)).toBe('SCHEMA_INVALID');
  });

  it('prefers the code the service sent over the transport category', () => {
    const error = appError(
      { category: ErrorCategory.Server, code: ServerErrorCode.SERVICE_UNAVAILABLE },
      ErrorService.Pubchi,
      {
        pubchiCode: 'BUDGET_EXCEEDED',
      },
    );
    expect(pubchiQueryErrorCode(error)).toBe('BUDGET_EXCEEDED');
  });

  it('uses only closed protocol metadata and never classifies an arbitrary message as a protocol code', () => {
    const error = new AppError({
      category: ErrorCategory.Validation,
      code: ValidationErrorCode.INVALID_INPUT,
      message: 'UNAUTHORIZED',
      service: ErrorService.Pubchi,
      operation: 'query',
      context: { pubchiCode: 'unknown backend detail' },
    });
    expect(pubchiQueryErrorCode(error)).toBe('SCHEMA_INVALID');
  });

  it('keeps unknown structured failures generic', () => {
    expect(
      pubchiQueryErrorCode(
        appError({ category: ErrorCategory.Server, code: ServerErrorCode.UNKNOWN_ERROR }, ErrorService.Pubchi),
      ),
    ).toBe('SCHEMA_INVALID');
    expect(pubchiQueryErrorCode(new Error('private browser detail'))).toBe('SCHEMA_INVALID');
  });
});
