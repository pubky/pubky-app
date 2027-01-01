import type {
  TranslationLanguageCode,
  TranslationLanguageDefinition,
  TranslationLeg,
  TranslationTargetLanguageCode,
} from './translation.types';

/**
 * Single data-driven list of every Bergamot translation language QVAC publishes:
 * - English (`en`, pivot language & default target)
 * - TranslatePsy-EuroNano (9 European languages, shared Hugging Face pack)
 * - TranslatePsy-AfriNano (8 African languages, shared Hugging Face pack)
 * - QVAC bilingual Bergamot pairs (42 languages from `@qvac/sdk` / `@qvac/inference`
 *   `BERGAMOT_LANGUAGES`, matching Mozilla Firefox Translations Bergamot models)
 *
 * Adding a language here automatically exposes it in the target-language setting
 * (when `canTranslateTo` is true), the per-post source-language override picker,
 * the local language detector allow-list, and the English-pivot planner.
 */
export const TRANSLATION_LANGUAGES = [
  // Pivot language (default target)
  {
    code: 'en',
    iso639_3: 'eng',
    fallbackName: 'English',
    nativeName: 'English',
    family: 'pivot',
    canTranslateFrom: true,
    canTranslateTo: true,
  },

  // TranslatePsy-EuroNano (qvac/TranslatePsy-EuroNano)
  {
    code: 'cs',
    iso639_3: 'ces',
    fallbackName: 'Czech',
    nativeName: 'čeština',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'de',
    iso639_3: 'deu',
    fallbackName: 'German',
    nativeName: 'Deutsch',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'es',
    iso639_3: 'spa',
    fallbackName: 'Spanish',
    nativeName: 'español',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'fi',
    iso639_3: 'fin',
    fallbackName: 'Finnish',
    nativeName: 'suomi',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'fr',
    iso639_3: 'fra',
    fallbackName: 'French',
    nativeName: 'français',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'it',
    iso639_3: 'ita',
    fallbackName: 'Italian',
    nativeName: 'italiano',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'nl',
    iso639_3: 'nld',
    fallbackName: 'Dutch',
    nativeName: 'Nederlands',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'pt',
    iso639_3: 'por',
    fallbackName: 'Portuguese',
    nativeName: 'português',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sv',
    iso639_3: 'swe',
    fallbackName: 'Swedish',
    nativeName: 'svenska',
    family: 'euronano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },

  // TranslatePsy-AfriNano (qvac/TranslatePsy-AfriNano)
  {
    code: 'am',
    iso639_3: 'amh',
    fallbackName: 'Amharic',
    nativeName: 'አማርኛ',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ha',
    iso639_3: 'hau',
    fallbackName: 'Hausa',
    nativeName: 'Hausa',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ig',
    iso639_3: 'ibo',
    fallbackName: 'Igbo',
    nativeName: 'Igbo',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ln',
    iso639_3: 'lin',
    fallbackName: 'Lingala',
    nativeName: 'lingála',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'so',
    iso639_3: 'som',
    fallbackName: 'Somali',
    nativeName: 'Soomaali',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sw',
    iso639_3: 'swh',
    fallbackName: 'Swahili',
    nativeName: 'Kiswahili',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'yo',
    iso639_3: 'yor',
    fallbackName: 'Yoruba',
    nativeName: 'Èdè Yorùbá',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'zu',
    iso639_3: 'zul',
    fallbackName: 'Zulu',
    nativeName: 'isiZulu',
    family: 'afrinano',
    canTranslateFrom: true,
    canTranslateTo: true,
  },

  // QVAC bilingual Bergamot languages (`@qvac/sdk` / `@qvac/inference` BERGAMOT_*)
  {
    code: 'ar',
    iso639_3: 'arb',
    fallbackName: 'Arabic',
    nativeName: 'العربية',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'az',
    iso639_3: 'azj',
    fallbackName: 'Azerbaijani',
    nativeName: 'azərbaycan',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'be',
    iso639_3: 'bel',
    fallbackName: 'Belarusian',
    nativeName: 'беларуская',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'bg',
    iso639_3: 'bul',
    fallbackName: 'Bulgarian',
    nativeName: 'български',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'bn',
    iso639_3: 'ben',
    fallbackName: 'Bengali',
    nativeName: 'বাংলা',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'bs',
    iso639_3: 'bos',
    fallbackName: 'Bosnian',
    nativeName: 'bosanski',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ca',
    iso639_3: 'cat',
    fallbackName: 'Catalan',
    nativeName: 'català',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'da',
    iso639_3: 'dan',
    fallbackName: 'Danish',
    nativeName: 'dansk',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'el',
    iso639_3: 'ell',
    fallbackName: 'Greek',
    nativeName: 'Ελληνικά',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'et',
    iso639_3: 'ekk',
    fallbackName: 'Estonian',
    nativeName: 'eesti',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'fa',
    iso639_3: 'pes',
    fallbackName: 'Persian',
    nativeName: 'فارسی',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'gu',
    iso639_3: 'guj',
    fallbackName: 'Gujarati',
    nativeName: 'ગુજરાતી',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'he',
    iso639_3: 'heb',
    aliases: ['iw'],
    fallbackName: 'Hebrew',
    nativeName: 'עברית',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'hi',
    iso639_3: 'hin',
    fallbackName: 'Hindi',
    nativeName: 'हिन्दी',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'hr',
    iso639_3: 'hrv',
    fallbackName: 'Croatian',
    nativeName: 'hrvatski',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'hu',
    iso639_3: 'hun',
    fallbackName: 'Hungarian',
    nativeName: 'magyar',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'id',
    iso639_3: 'ind',
    aliases: ['in'],
    fallbackName: 'Indonesian',
    nativeName: 'Indonesia',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'is',
    iso639_3: 'isl',
    fallbackName: 'Icelandic',
    nativeName: 'íslenska',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ja',
    iso639_3: 'jpn',
    fallbackName: 'Japanese',
    nativeName: '日本語',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'kn',
    iso639_3: 'kan',
    fallbackName: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ko',
    iso639_3: 'kor',
    fallbackName: 'Korean',
    nativeName: '한국어',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'lt',
    iso639_3: 'lit',
    fallbackName: 'Lithuanian',
    nativeName: 'lietuvių',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'lv',
    iso639_3: 'lvs',
    fallbackName: 'Latvian',
    nativeName: 'latviešu',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ml',
    iso639_3: 'mal',
    fallbackName: 'Malayalam',
    nativeName: 'മലയാളം',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ms',
    iso639_3: 'zlm',
    fallbackName: 'Malay',
    nativeName: 'Melayu',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'mt',
    iso639_3: 'mlt',
    fallbackName: 'Maltese',
    nativeName: 'Malti',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: false,
  },
  {
    code: 'nb',
    iso639_3: 'nob',
    aliases: ['no'],
    fallbackName: 'Norwegian Bokmål',
    nativeName: 'norsk bokmål',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'nn',
    iso639_3: 'nno',
    fallbackName: 'Norwegian Nynorsk',
    nativeName: 'norsk nynorsk',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: false,
  },
  {
    code: 'pl',
    iso639_3: 'pol',
    fallbackName: 'Polish',
    nativeName: 'polski',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ro',
    iso639_3: 'ron',
    fallbackName: 'Romanian',
    nativeName: 'română',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ru',
    iso639_3: 'rus',
    fallbackName: 'Russian',
    nativeName: 'русский',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sk',
    iso639_3: 'slk',
    fallbackName: 'Slovak',
    nativeName: 'slovenčina',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sl',
    iso639_3: 'slv',
    fallbackName: 'Slovenian',
    nativeName: 'slovenščina',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sq',
    iso639_3: 'als',
    fallbackName: 'Albanian',
    nativeName: 'shqip',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'sr',
    iso639_3: 'srp',
    fallbackName: 'Serbian',
    nativeName: 'српски',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'ta',
    iso639_3: 'tam',
    fallbackName: 'Tamil',
    nativeName: 'தமிழ்',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'te',
    iso639_3: 'tel',
    fallbackName: 'Telugu',
    nativeName: 'తెలుగు',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'th',
    iso639_3: 'tha',
    fallbackName: 'Thai',
    nativeName: 'ไทย',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'tr',
    iso639_3: 'tur',
    fallbackName: 'Turkish',
    nativeName: 'Türkçe',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'uk',
    iso639_3: 'ukr',
    fallbackName: 'Ukrainian',
    nativeName: 'українська',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'vi',
    iso639_3: 'vie',
    fallbackName: 'Vietnamese',
    nativeName: 'Tiếng Việt',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
  {
    code: 'zh',
    iso639_3: 'cmn',
    aliases: ['zh-hans', 'zh-hant', 'zh-cn', 'zh-sg', 'zh-tw', 'zh-hk'],
    fallbackName: 'Chinese',
    nativeName: '中文',
    family: 'bilingual',
    canTranslateFrom: true,
    canTranslateTo: true,
  },
] as const satisfies readonly (TranslationLanguageDefinition & { code: TranslationLanguageCode })[];

export const DEFAULT_TRANSLATION_TARGET_LANGUAGE: TranslationTargetLanguageCode = 'en';

export const TRANSLATION_SOURCE_LANGUAGES = TRANSLATION_LANGUAGES.filter((lang) => lang.canTranslateFrom);

export const TRANSLATION_TARGET_LANGUAGES = TRANSLATION_LANGUAGES.filter(
  (lang): lang is (typeof TRANSLATION_LANGUAGES)[number] & { code: TranslationTargetLanguageCode } =>
    lang.canTranslateTo,
);

const LANGUAGE_BY_CODE = new Map<string, (typeof TRANSLATION_LANGUAGES)[number]>(
  TRANSLATION_LANGUAGES.map((lang) => [lang.code, lang]),
);

const ALIAS_TO_CODE = new Map<string, TranslationLanguageCode>();
for (const lang of TRANSLATION_LANGUAGES) {
  ALIAS_TO_CODE.set(lang.code, lang.code);
  if ('aliases' in lang) {
    for (const alias of lang.aliases) {
      ALIAS_TO_CODE.set(alias.toLowerCase(), lang.code);
    }
  }
}

export const ISO639_3_TO_LANGUAGE_CODE = new Map<string, TranslationLanguageCode>(
  TRANSLATION_LANGUAGES.map((lang) => [lang.iso639_3, lang.code]),
);

export const ALL_ISO639_3_CODES: readonly string[] = TRANSLATION_LANGUAGES.map((lang) => lang.iso639_3);

export function isTranslationLanguageCode(value: unknown): value is TranslationLanguageCode {
  return typeof value === 'string' && LANGUAGE_BY_CODE.has(value);
}

export function isTranslationTargetLanguageCode(value: unknown): value is TranslationTargetLanguageCode {
  if (!isTranslationLanguageCode(value)) return false;
  return LANGUAGE_BY_CODE.get(value)?.canTranslateTo === true;
}

/**
 * Normalizes any BCP-47 tag (e.g. 'pt-BR', 'zh-Hans', 'no', 'iw', 'es-MX') to
 * a canonical supported `TranslationLanguageCode`, or `null` if unsupported.
 */
export function normalizeLanguageCode(tag: string | null | undefined): TranslationLanguageCode | null {
  if (!tag || typeof tag !== 'string') return null;
  const cleaned = tag.trim().toLowerCase().replace(/_/g, '-');
  if (!cleaned || cleaned === 'und') return null;

  const exact = ALIAS_TO_CODE.get(cleaned);
  if (exact) return exact;

  const primary = cleaned.split('-')[0];
  return ALIAS_TO_CODE.get(primary) ?? null;
}

export function getLanguageDefinition(code: TranslationLanguageCode) {
  return LANGUAGE_BY_CODE.get(code)!;
}

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function getDisplayNamesFormatter(locale: string): Intl.DisplayNames | null {
  if (displayNamesCache.has(locale)) {
    return displayNamesCache.get(locale) ?? null;
  }
  try {
    const formatter = new Intl.DisplayNames([locale], { type: 'language' });
    displayNamesCache.set(locale, formatter);
    return formatter;
  } catch {
    displayNamesCache.set(locale, null);
    return null;
  }
}

/**
 * Localized language label (e.g. "Spanish" in en-US, "español" in es, "İspanyolca" in tr).
 * Falls back cleanly to the static English name from `TRANSLATION_LANGUAGES`.
 */
export function getLanguageDisplayName(code: TranslationLanguageCode, displayLocale = 'en-US'): string {
  const def = getLanguageDefinition(code);
  const formatter = getDisplayNamesFormatter(displayLocale);
  try {
    const resolved = formatter?.of(code);
    if (resolved && resolved.toLowerCase() !== code.toLowerCase()) {
      return resolved;
    }
  } catch {
    // Fall through to static fallback name
  }
  return def.fallbackName;
}

/** Native endonym (e.g. "Español", "Kiswahili", "日本語"). */
export function getLanguageNativeName(code: TranslationLanguageCode): string {
  return getLanguageDefinition(code).nativeName;
}

/**
 * Resolves the Bergamot translation legs from `source` to `target`:
 * - Empty array when `source === target`.
 * - Single direct leg when either side is English (`en`).
 * - Two legs pivoting through English (`source -> en`, `en -> target`) otherwise.
 * - `null` when `source` cannot translate from or `target` cannot translate into.
 */
export function resolveTranslationLegs(
  source: TranslationLanguageCode,
  target: TranslationLanguageCode,
): TranslationLeg[] | null {
  if (source === target) return [];

  const sourceDef = LANGUAGE_BY_CODE.get(source);
  const targetDef = LANGUAGE_BY_CODE.get(target);
  if (!sourceDef?.canTranslateFrom || !targetDef?.canTranslateTo) {
    return null;
  }

  if (source === 'en' || target === 'en') {
    return [{ from: source, to: target }];
  }

  return [
    { from: source, to: 'en' },
    { from: 'en', to: target },
  ];
}
