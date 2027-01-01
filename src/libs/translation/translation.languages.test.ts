import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRANSLATION_TARGET_LANGUAGE,
  getLanguageDisplayName,
  getLanguageNativeName,
  isTranslationLanguageCode,
  isTranslationTargetLanguageCode,
  normalizeLanguageCode,
  resolveTranslationLegs,
  TRANSLATION_LANGUAGES,
  TRANSLATION_SOURCE_LANGUAGES,
  TRANSLATION_TARGET_LANGUAGES,
} from './translation.languages';

describe('translation.languages', () => {
  it('defines all 60 QVAC Bergamot languages in one data-driven list with no duplicate codes', () => {
    expect(DEFAULT_TRANSLATION_TARGET_LANGUAGE).toBe('en');
    expect(TRANSLATION_LANGUAGES.length).toBe(60);
    expect(TRANSLATION_SOURCE_LANGUAGES.length).toBe(60);
    // Maltese (mt) and Norwegian Nynorsk (nn) are source-only (xx->en).
    expect(TRANSLATION_TARGET_LANGUAGES.length).toBe(58);

    const codes = TRANSLATION_LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);

    // Every EuroNano language
    for (const code of ['cs', 'de', 'es', 'fi', 'fr', 'it', 'nl', 'pt', 'sv']) {
      const entry = TRANSLATION_LANGUAGES.find((l) => l.code === code);
      expect(entry?.family).toBe('euronano');
    }

    // Every AfriNano language
    for (const code of ['am', 'ha', 'ig', 'ln', 'so', 'sw', 'yo', 'zu']) {
      const entry = TRANSLATION_LANGUAGES.find((l) => l.code === code);
      expect(entry?.family).toBe('afrinano');
    }

    // Source-only languages are excluded from targets
    expect(isTranslationLanguageCode('mt')).toBe(true);
    expect(isTranslationTargetLanguageCode('mt')).toBe(false);
    expect(isTranslationLanguageCode('nn')).toBe(true);
    expect(isTranslationTargetLanguageCode('nn')).toBe(false);
  });

  it('normalises regional tags and legacy ISO aliases cleanly', () => {
    expect(normalizeLanguageCode('es-MX')).toBe('es');
    expect(normalizeLanguageCode('pt-BR')).toBe('pt');
    expect(normalizeLanguageCode('zh-Hans-CN')).toBe('zh');
    expect(normalizeLanguageCode('no')).toBe('nb');
    expect(normalizeLanguageCode('iw')).toBe('he');
    expect(normalizeLanguageCode('tl')).toBeNull();
    expect(normalizeLanguageCode('')).toBeNull();
  });

  it('resolves direct legs for English pairs and pivots non-English pairs through English', () => {
    expect(resolveTranslationLegs('en', 'en')).toEqual([]);
    expect(resolveTranslationLegs('es', 'en')).toEqual([{ from: 'es', to: 'en' }]);
    expect(resolveTranslationLegs('en', 'sw')).toEqual([{ from: 'en', to: 'sw' }]);

    // Non-English -> Non-English pivots through English
    expect(resolveTranslationLegs('es', 'de')).toEqual([
      { from: 'es', to: 'en' },
      { from: 'en', to: 'de' },
    ]);
    expect(resolveTranslationLegs('sw', 'ja')).toEqual([
      { from: 'sw', to: 'en' },
      { from: 'en', to: 'ja' },
    ]);
    // Source-only language (mt) can translate to any target via English pivot
    expect(resolveTranslationLegs('mt', 'fr')).toEqual([
      { from: 'mt', to: 'en' },
      { from: 'en', to: 'fr' },
    ]);
    // Unsupported target returns null
    expect(resolveTranslationLegs('en', 'mt')).toBeNull();
  });

  it('formats display and native names across supported UI locales', () => {
    expect(getLanguageDisplayName('es', 'en-US')).toBe('Spanish');
    expect(getLanguageDisplayName('sw', 'en-US')).toBe('Swahili');
    expect(getLanguageDisplayName('de', 'es').toLowerCase()).toBe('alemán');
    expect(getLanguageNativeName('ja')).toBe('日本語');
    expect(getLanguageNativeName('am')).toBe('አማርኛ');
  });
});
