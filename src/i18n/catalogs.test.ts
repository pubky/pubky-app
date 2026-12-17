import { type MessageFormatElement, parse, TYPE } from '@formatjs/icu-messageformat-parser';
import { renderHook } from '@testing-library/react';
import { createTranslator, useTranslations } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { BROWSER_KEY_DELETION_DATE } from '@/config/auth';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import indonesian from '../../messages/id.json';
import brazilian from '../../messages/pt-BR.json';
import portuguese from '../../messages/pt-PT.json';
import turkish from '../../messages/tr.json';
import { LANGUAGES } from './locales';

type Catalog = Record<string, Record<string, string>>;
// pt-BR is not offered yet but its catalog is kept complete.
const catalogs: Record<keyof typeof LANGUAGES | 'pt-BR', typeof english> = {
  'en-US': english,
  'pt-BR': brazilian,
  'pt-PT': portuguese,
  es: spanish,
  tr: turkish,
  id: indonesian,
};

type ArgumentFormats = Map<string, Set<string>>;

function argumentsOf(elements: MessageFormatElement[], source?: ArgumentFormats, result: ArgumentFormats = new Map()) {
  for (const element of elements) {
    if (element.type === TYPE.literal || element.type === TYPE.pound) continue;
    const name = element.value;
    let format: string = TYPE[element.type];
    if ('style' in element && element.style) format += ' ' + JSON.stringify(element.style);
    if (element.type === TYPE.plural) format = `${element.pluralType}:${element.offset}`;

    // A language without a distinct noun form after a count can print a cardinal directly.
    const sourceFormats = source?.get(name);
    if (
      sourceFormats?.size === 1 &&
      sourceFormats.has('cardinal:0') &&
      (format === 'argument' || format === 'number')
    ) {
      format = 'cardinal:0';
    }
    const formats = result.get(name) ?? new Set<string>();
    formats.add(format);
    result.set(name, formats);
    if (element.type === TYPE.tag) argumentsOf(element.children, source, result);
    if (element.type === TYPE.plural || element.type === TYPE.select) {
      for (const option of Object.values(element.options)) argumentsOf(option.value, source, result);
    }
  }
  return result;
}

describe('published catalogs', () => {
  it.each([
    ['{value, date, long}', '{value}'],
    ['{value, date, long}', '{value, number}'],
    ['{value, date, long}', '{value, date, short}'],
    ['{value, number, ::percent}', '{value, number}'],
    ['{value, time, short}', '{value, date, short}'],
  ])('detects a formatting change from %s to %s', (source, translation) => {
    const expected = argumentsOf(parse(source));
    expect(argumentsOf(parse(translation), expected)).not.toEqual(expected);
  });

  it('renders a single Turkish suffix apostrophe in the Ring help and download titles', () => {
    const t = createTranslator({ locale: 'tr', messages: turkish, timeZone: 'UTC' });
    expect(t('DialogDownloadPubkyRing.downloadPubkyRing')).toBe('Pubky Ring’i indirin');
    expect(t('HelpContent.howDoIUsePubkyRingWithThe')).toBe('Pubky Ring’i web uygulaması ile nasıl kullanırım?');
  });

  it('uses the production time zone after switching a hook test to Spanish', () => {
    switchTestTranslationsToSpanish();
    const { result } = renderHook(() => useTranslations('AlertBackup'));
    expect(result.current('browserKeyDeletionWarning', { date: BROWSER_KEY_DELETION_DATE })).toContain(
      '11 de enero de 2027',
    );
  });

  it.each(Object.entries(catalogs))(
    'shows the browser key deletion date in %s on all three backup surfaces',
    (locale, messages) => {
      const t = createTranslator({ locale, messages, timeZone: 'UTC' });
      const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
        BROWSER_KEY_DELETION_DATE,
      );
      for (const key of [
        'AlertBackup.browserKeyDeletionWarning',
        'DialogBackup.pubkyAppNowSignsInWithPubkyRing',
        'HelpContent.ifYouSignedUpWithPubkyRingSign',
      ] as const) {
        expect(t(key, { date: BROWSER_KEY_DELETION_DATE })).toContain(date);
      }
    },
  );

  it.each(Object.entries(catalogs))(
    'has every English message and preserves its ICU arguments in %s',
    (_, catalog: Catalog) => {
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
      for (const [section, messages] of Object.entries(english)) {
        expect(Object.keys(catalog[section]).sort(), section).toEqual(Object.keys(messages).sort());
        for (const [key, source] of Object.entries(messages)) {
          const translation = catalog[section][key];
          expect(translation.trim(), section + '.' + key).not.toBe('');
          expect(translation, section + '.' + key).not.toMatch(/\p{L}(?:’'|'’)\p{L}/u);
          const sourceFormats = argumentsOf(parse(source));
          expect(argumentsOf(parse(translation), sourceFormats), section + '.' + key).toEqual(sourceFormats);
        }
      }
    },
  );
});
