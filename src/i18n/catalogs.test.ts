import { type MessageFormatElement, parse, TYPE } from '@formatjs/icu-messageformat-parser';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { BROWSER_KEY_DELETION_DATE } from '@/config/auth';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import indonesian from '../../messages/id.json';
import brazilian from '../../messages/pt-BR.json';
import portuguese from '../../messages/pt-PT.json';
import turkish from '../../messages/tr.json';
import { LANGUAGES } from './locales';

type Catalog = Record<string, Record<string, string>>;
const catalogs: Record<keyof typeof LANGUAGES, typeof english> = {
  'en-US': english,
  'pt-BR': brazilian,
  'pt-PT': portuguese,
  es: spanish,
  tr: turkish,
  id: indonesian,
};

function argumentsOf(elements: MessageFormatElement[], names = new Set<string>()): string[] {
  for (const element of elements) {
    if (element.type === TYPE.literal || element.type === TYPE.pound) continue;
    names.add(element.value);
    if (element.type === TYPE.tag) argumentsOf(element.children, names);
    if (element.type === TYPE.plural || element.type === TYPE.select) {
      for (const option of Object.values(element.options)) argumentsOf(option.value, names);
    }
  }
  return [...names].sort();
}

describe('published catalogs', () => {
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
          expect(argumentsOf(parse(translation)), section + '.' + key).toEqual(argumentsOf(parse(source)));
        }
      }
    },
  );
});
