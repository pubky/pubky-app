import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { LANGUAGE_COOKIE, LANGUAGES, resolveLanguage } from './locales';

const html = readFileSync(resolve('public/offline.html'), 'utf8');
function renderOffline(saved: string | undefined, languages: string[]) {
  const document = new DOMParser().parseFromString(html, 'text/html');
  Object.defineProperty(document, 'cookie', { value: saved ? LANGUAGE_COOKIE + '=' + saved : '' });
  const context = { document, navigator: { languages }, window: new EventTarget() };
  for (const script of document.scripts) runInNewContext(script.textContent ?? '', context);
  return document;
}

describe('precached offline page', () => {
  it.each(Object.keys(LANGUAGES))('renders the four catalog strings for the saved language %s', (locale) => {
    const { Offline } = JSON.parse(readFileSync(resolve('messages', locale + '.json'), 'utf8'));
    const document = renderOffline(locale, ['de-DE']);
    expect(document.documentElement.lang).toBe(locale);
    expect(document.title).toBe(Offline.title);
    expect(document.querySelector('h1')?.textContent).toBe(Offline.heading);
    expect(document.querySelector('p')?.textContent).toBe(Offline.detail);
    expect(document.querySelector('button')?.textContent).toBe(Offline.retry);
  });

  it.each([
    { saved: 'pt-PT', languages: ['pt-BR'] },
    { saved: 'pt-BR', languages: ['pt-BR', 'pt'] },
    { saved: 'missing', languages: ['de', 'pt-PT', 'es'] },
    { saved: undefined, languages: ['pT-AO', 'es'] },
    { saved: undefined, languages: ['id-ID'] },
    { saved: undefined, languages: ['constructor', 'tr-TR'] },
    { saved: undefined, languages: [] },
  ])('matches app negotiation for $saved and $languages', ({ saved, languages }) => {
    expect(renderOffline(saved, languages).documentElement.lang).toBe(resolveLanguage(saved, languages.join(',')));
  });

  it('serves European Portuguese to Brazilian browsers and a saved Brazilian choice', () => {
    expect(renderOffline('pt-BR', ['pt-BR']).documentElement.lang).toBe('pt-PT');
    expect(renderOffline(undefined, ['pt']).documentElement.lang).toBe('pt-PT');
    expect(html).not.toContain('"pt-BR"');
  });
});
