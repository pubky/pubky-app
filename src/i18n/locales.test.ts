import { describe, expect, it } from 'vitest';
import { resolveLanguage } from './locales';

describe('language selection', () => {
  it('uses the deployment language when the browser and cookie have no supported preference', () => {
    expect(resolveLanguage(undefined, 'fr', 'es_ES')).toBe('es');
    expect(resolveLanguage(undefined, null, 'pt_PT')).toBe('pt-PT');
    expect(resolveLanguage(undefined, 'fr', '  pt_PT ')).toBe('pt-PT');
    expect(resolveLanguage('tr', 'es', 'pt_PT')).toBe('tr');
    expect(resolveLanguage(undefined, 'id', 'es_ES')).toBe('id');
  });

  it.each([
    ['pt-PT', 'es', 'pt-PT'],
    ['pt-BR', 'pt-PT', 'pt-BR'],
    [undefined, 'fr, tr;q=0.7, es;q=0.9', 'es'],
    ['unsupported', 'pt-PT, pt;q=0.8', 'pt-PT'],
    [undefined, 'pt, en;q=0.8', 'pt-BR'],
    [undefined, 'id-ID', 'id'],
    [undefined, 'TR-tr', 'tr'],
    [undefined, 'de, tr;q=0, es;q=invalid', 'en-US'],
    ['constructor', null, 'en-US'],
  ])('resolves preference %s and browser languages %s to %s', (saved, browser, expected) => {
    expect(resolveLanguage(saved ?? undefined, browser ?? null)).toBe(expected);
  });
});
