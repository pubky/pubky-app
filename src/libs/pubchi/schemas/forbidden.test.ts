import { describe, expect, it } from 'vitest';
import secretTextVerdicts from './__fixtures__/secret-text-verdicts.json';
import { parsePubchiBotV1 } from './bot';
import { scanForbiddenPublicState, validatePublicRootReferences } from './forbidden';

const fixtures = import.meta.glob('./__fixtures__/forbidden/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

describe('scanForbiddenPublicState', () => {
  // The verdicts are those of `scanForbiddenPublicState` in pubky/pubky-ai-bot at `cbca398`. Text that only one
  // side accepts is either refused while the user types it, or stored here and dropped by the service.
  it.each(secretTextVerdicts)('decides like the service about $name', ({ text, accepted }) => {
    const verdict = accepted ? { ok: true, value: undefined } : { ok: false, code: 'FORBIDDEN_SECRET' };
    expect(scanForbiddenPublicState(text)).toEqual(verdict);
    expect(scanForbiddenPublicState({ nested: [{ about: text }] })).toEqual(verdict);
  });

  it('matches the service verdict encoded by every shared fixture filename', () => {
    for (const [path, fixture] of Object.entries(fixtures)) {
      const expected = path.match(/__([A-Z_]+)__/)?.[1];
      expect(expected, path).toBeTruthy();
      const result = scanForbiddenPublicState(fixture);
      expect(result.ok ? undefined : result.code, path).toBe(expected);
      if (path.includes('/bot__')) {
        expect(parsePubchiBotV1(fixture).ok, path).toBe(false);
      }
    }
  });

  it('rejects objects deeper than the service scan limit', () => {
    let value: unknown = 'safe';
    for (let depth = 0; depth <= 64; depth += 1) value = { nested: value };

    expect(scanForbiddenPublicState(value)).toEqual({ ok: false, code: 'SCHEMA_INVALID' });
  });
});

describe('validatePublicRootReferences', () => {
  it('accepts public references', () => {
    expect(validatePublicRootReferences({ uri: 'pubky://owner/pub/app.pubchi/v1/config.json' })).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('rejects private references in public documents', () => {
    expect(validatePublicRootReferences({ uri: 'pubky://owner/priv/app.pubchi/v1/context.json' })).toEqual({
      ok: false,
      code: 'URI_FORBIDDEN',
    });
  });
});
