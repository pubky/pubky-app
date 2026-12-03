'use client';

import { useState, useSyncExternalStore } from 'react';
import { useSettingsStore } from '@/stores/settings/settings.store';
import { orderAlsoOnLanguages, type TAlsoOnEdition } from './ResourceAlsoOn.utils';

function subscribe(onChange: () => void) {
  window.addEventListener('languagechange', onChange);
  return () => window.removeEventListener('languagechange', onChange);
}

/** The viewer's languages as one string, a stable snapshot (`navigator.languages` is a new array). */
function getLanguages(): string {
  return (navigator.languages?.length ? navigator.languages : [navigator.language]).filter(Boolean).join(',');
}

/** No languages on the server: it shows the largest Wikipedia's edition, then the browser's once hydrated. */
function getServerLanguages(): string {
  return '';
}

/**
 * The edition a row of editions shows and links to, and the editions its language switcher lists
 * (`choices`; with fewer than two there is no switcher), in `orderAlsoOnLanguages`' order: the
 * editions in the Wikipedia languages set in Links and Media, else in the browser's languages, else
 * every edition, largest Wikipedia first, the rest by code. The first choice shows. The viewer's pick
 * is kept as long as the row is mounted and the pick is a choice.
 */
export function useAlsoOnEdition(editions: TAlsoOnEdition[]) {
  const languages = useSyncExternalStore(subscribe, getLanguages, getServerLanguages);
  const chosen = useSettingsStore((state) => state.media.languages);
  const [picked, setPicked] = useState<string | null>(null);
  const order = orderAlsoOnLanguages(
    editions.map((edition) => edition.lang),
    { chosen, browser: languages ? languages.split(',') : [] },
  );
  // Editions are one per language (`groupAlsoOn`): each language is one edition.
  const choices = order.flatMap((lang) => editions.find((edition) => edition.lang === lang) ?? []);
  const edition = choices.find((choice) => choice.lang === picked) ?? choices[0] ?? editions[0];
  return { edition, choices, setLang: setPicked };
}
