import { describe, expect, it } from 'vitest';
import { isLanguage, resolveLanguage } from './locales';

describe('language selection', () => {
  it('uses the deployment language when the browser and cookie have no supported preference', () => {
    expect(resolveLanguage(undefined, 'fr', 'es_ES')).toBe('es');
    expect(resolveLanguage(undefined, null, 'pt_PT')).toBe('pt-PT');
    expect(resolveLanguage(undefined, 'fr', '  pt_PT ')).toBe('pt-PT');
    expect(resolveLanguage('tr', 'es', 'pt_PT')).toBe('tr');
    expect(resolveLanguage(undefined, 'id', 'es_ES')).toBe('id');
  });

  it('never selects the withheld Brazilian Portuguese catalog', () => {
    expect(isLanguage('pt-BR')).toBe(false);
    expect(resolveLanguage('pt-BR', null)).toBe('en-US');
    expect(resolveLanguage('pt-BR', 'pt-BR, en;q=0.8')).toBe('pt-PT');
    expect(resolveLanguage(undefined, 'de', 'pt_BR')).toBe('pt-PT');
  });

  it.each([
    ['pt-PT', 'es', 'pt-PT'],
    ['pt-BR', 'es', 'es'],
    [undefined, 'fr, tr;q=0.7, es;q=0.9', 'es'],
    ['unsupported', 'pt-PT, pt;q=0.8', 'pt-PT'],
    [undefined, 'pt, en;q=0.8', 'pt-PT'],
    [undefined, 'pt-BR', 'pt-PT'],
    [undefined, 'id-ID', 'id'],
    [undefined, 'TR-tr', 'tr'],
    [undefined, 'de, tr;q=0, es;q=invalid', 'en-US'],
    ['constructor', null, 'en-US'],
  ])('resolves preference %s and browser languages %s to %s', (saved, browser, expected) => {
    expect(resolveLanguage(saved ?? undefined, browser ?? null)).toBe(expected);
  });
});
