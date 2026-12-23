import { describe, expect, it } from 'vitest';
import { extractPubchiErrorCode, isPubchiErrorCode, RUNTIME_ERROR_CODES } from './errors';
import { ERROR_CODES } from './schemas/codes';

describe('extractPubchiErrorCode', () => {
  it('accepts runtime codes in a string error field', () => {
    expect(extractPubchiErrorCode({ error: 'BUDGET_EXCEEDED' })).toBe('BUDGET_EXCEEDED');
  });

  it('accepts runtime codes in a nested error object', () => {
    expect(extractPubchiErrorCode({ error: { code: 'UPSTREAM_UNAVAILABLE' } })).toBe('UPSTREAM_UNAVAILABLE');
  });

  it.each([null, 'BUDGET_EXCEEDED', [], {}, { error: 'private backend detail' }, { error: { code: 42 } }])(
    'returns nothing for a body without a known code: %j',
    (body) => {
      expect(extractPubchiErrorCode(body)).toBeUndefined();
    },
  );
});

describe('isPubchiErrorCode', () => {
  it('knows every service code and the reasons the App itself refuses an approval', () => {
    for (const code of [...ERROR_CODES, ...RUNTIME_ERROR_CODES]) expect(isPubchiErrorCode(code)).toBe(true);
    for (const code of ['PUBCHI_READ_ONLY', 'PROPOSAL_EXPIRED', 'TARGET_CHANGED']) {
      expect(isPubchiErrorCode(code)).toBe(true);
    }
    expect(isPubchiErrorCode('NEW_SERVICE_CODE')).toBe(false);
  });
});
