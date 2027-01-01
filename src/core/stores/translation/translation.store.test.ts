import { beforeEach, describe, expect, it } from 'vitest';
import { PERSISTED_STORE_KEYS, TRANSLATION_PERSIST_KEY } from '../persistedKeys';
import { useTranslationStore } from './translation.store';

describe('useTranslationStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useTranslationStore.setState({ targetLanguage: 'en' });
  });

  it('defaults to English and persists locally under its own logout-surviving key', () => {
    expect(useTranslationStore.getState().targetLanguage).toBe('en');
    expect(PERSISTED_STORE_KEYS).not.toContain(TRANSLATION_PERSIST_KEY);

    useTranslationStore.getState().setTargetLanguage('sw');
    expect(useTranslationStore.getState().targetLanguage).toBe('sw');

    const raw = localStorage.getItem(TRANSLATION_PERSIST_KEY);
    expect(raw).toContain('"targetLanguage":"sw"');
  });

  it('ignores invalid persisted target language values on rehydration', async () => {
    // 'mt' is source-only and 'zz' is unknown
    localStorage.setItem(TRANSLATION_PERSIST_KEY, JSON.stringify({ state: { targetLanguage: 'mt' }, version: 0 }));
    await useTranslationStore.persist.rehydrate();
    expect(useTranslationStore.getState().targetLanguage).toBe('en');

    localStorage.setItem(TRANSLATION_PERSIST_KEY, JSON.stringify({ state: { targetLanguage: 'ja' }, version: 0 }));
    await useTranslationStore.persist.rehydrate();
    expect(useTranslationStore.getState().targetLanguage).toBe('ja');
  });
});
