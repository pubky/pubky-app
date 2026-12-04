'use client';

import { useLocale, useTranslations } from 'next-intl';
import { getResourceRoute } from '@/app/routes';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { useResourceRowCounts } from '@/hooks/useResourceRowCounts/useResourceRowCounts';
import {
  getAlsoOnEditionNote,
  getLanguageName,
  getLanguageTag,
  type TAlsoOnEdition,
} from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import { getAlsoOnLink, getAlsoOnName, getHttpUrl, isMaybeAlsoOn } from '@/molecules/ResourceCard/ResourceCard.utils';
import { ResourceListRow } from '@/molecules/ResourceCard/ResourceListRow';
import { useAlsoOnEdition } from '@/molecules/ResourceCard/useAlsoOnEdition';
import { getAlsoOnSource } from './ResourceAlsoOnList.utils';

interface ResourceAlsoOnLanguagesRowProps {
  /** The service's name without a language (`Wikipedia`). */
  name: string;
  /** Its editions, two or more, in the order Also on lists them. */
  editions: TAlsoOnEdition[];
  testId: string;
}

/**
 * One service in several languages: a row opening the Pubky page of the edition in the viewer's
 * language (else the largest Wikipedia's), with a `Select` of the languages that changes where the
 * row and its ↗ link. The Select lists the viewer's languages the service has (`useAlsoOnEdition`);
 * with only one of them, the row shows that edition and there is no Select. The language shown is
 * in the row's tooltip, not on a line of its own; with no Select to say it, the row is named as a
 * service in one language is, by the edition's own name (`Wikipedia (de)`, as in the ⋯ menu).
 */
export function ResourceAlsoOnLanguagesRow({ name, editions, testId }: ResourceAlsoOnLanguagesRowProps) {
  const ui = useTranslations('ResourceAlsoOnLanguagesRow');
  const alsoOnText = useTranslations('ResourceAlsoOnList');
  const cardText = useTranslations('ResourceCard');
  const locale = useLocale();
  const { edition, choices, setLang } = useAlsoOnEdition(editions);
  // The chosen edition's link (an edition is a web link, its own or the one an identifier stands for).
  const uri = getAlsoOnLink(edition.entry);
  // The chosen edition's counts, as its row opens it.
  const counts = useResourceRowCounts(uri);
  const hasSelect = choices.length > 1;

  return (
    <ResourceListRow
      uri={uri}
      // The chosen edition's page on Pubky, as every Also on row opens.
      href={getResourceRoute(uri)}
      externalHref={getHttpUrl(uri)}
      name={hasSelect ? name : getAlsoOnName(edition.entry)}
      note={getAlsoOnEditionNote(edition, locale, cardText)}
      // A match by metadata shows no label: its note is in the tooltip and name only.
      hint={isMaybeAlsoOn(edition.entry) ? cardText('matchedByTitleAndLength') : null}
      source={[hasSelect && getLanguageName(edition.lang), getAlsoOnSource(edition.entry, alsoOnText)]
        .filter(Boolean)
        .join(' · ')}
      counts={counts}
      testId={testId}
      trailing={
        hasSelect && (
          <Select value={edition.lang} onValueChange={setLang}>
            <SelectTrigger
              size="sm"
              aria-label={ui('nameLanguageLanguage', { name, language: getLanguageName(edition.lang) })}
              data-testid={`${testId}-language`}
              className="max-w-32 min-w-0 shrink-0 gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground focus-visible:text-foreground"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end" className="max-h-72">
              {choices.map(({ lang }) => (
                <SelectItem key={lang} value={lang} className="text-sm">
                  <span lang={getLanguageTag(lang)}>{getLanguageName(lang)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      }
    />
  );
}
