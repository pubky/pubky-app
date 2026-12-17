export const LANGUAGES = {
  'en-US': 'English (US)',
  // Brazilian Portuguese (messages/pt-BR.json) is kept translated but is not offered yet.
  'pt-PT': 'Português (Portugal)',
  es: 'Español',
  tr: 'Türkçe',
  id: 'Bahasa Indonesia',
} as const;

export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_COOKIE = 'pubky-language';

export function isLanguage(value: string | undefined): value is Language {
  return value !== undefined && Object.hasOwn(LANGUAGES, value);
}

export function resolveLanguage(
  preference: string | undefined,
  acceptLanguage: string | null,
  fallback?: string,
): Language {
  if (isLanguage(preference)) return preference;
  const candidates = (acceptLanguage ?? '')
    .split(',')
    .map((item) => {
      const [tag, quality] = item.trim().split(/\s*;\s*/);
      return { tag: tag.toLowerCase(), weight: quality === undefined ? 1 : Number(quality.replace(/^q=/i, '')) };
    })
    .filter(({ weight }) => weight > 0 && weight <= 1)
    .sort((a, b) => b.weight - a.weight);

  for (const { tag } of [...candidates, { tag: fallback?.trim().replaceAll('_', '-').toLowerCase() ?? '' }]) {
    const exact = Object.keys(LANGUAGES).find((code) => code.toLowerCase() === tag);
    if (isLanguage(exact)) return exact;
    const [base] = tag.split('-');
    if (base === 'en') return 'en-US';
    if (base === 'pt') return 'pt-PT';
    if (isLanguage(base)) return base;
  }
  return 'en-US';
}
