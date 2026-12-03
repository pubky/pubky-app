import type { useTranslations } from 'next-intl';
import { groupAlsoOn, pickAlsoOn, type TAlsoOnRow } from '@/molecules/ResourceCard/ResourceAlsoOn.utils';
import { getHttpUrl, getLinkHost, getResourceLinks } from '@/molecules/ResourceCard/ResourceCard.utils';
import type { TPinakesAlsoOn, TPinakesCard, TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';

type TGroupMember = Pick<TPinakesCard, 'id' | 'uri' | 'site' | 'occurrence'> & Partial<Pick<TPinakesCard, 'refs'>>;

export type TResourceAlsoOnListTranslator = ReturnType<typeof useTranslations<'ResourceAlsoOnList'>>;

/**
 * Where the row's link came from, for its tooltip only: shared on Pubky (a tagged member) or the
 * source Pinakes found it through, named as Pinakes names it. The list shows the service alone.
 */
export function getAlsoOnSource(entry: TPinakesAlsoOn, ui: TResourceAlsoOnListTranslator): string | null {
  if (entry.id) return ui('sharedOnPubky');
  if (!entry.derived) return null;
  const source = entry.via?.trim();
  return source ? ui('foundViaSource', { source }) : ui('foundAutomatically');
}

/**
 * A link compared as the same link however it is written: an `http(s)` link by its host without
 * `www.` (`http` and `https` alike), its path without a trailing slash, and its query (not its
 * fragment); any other URI as written, case-folded (`ISBN:…`, `doi:…`).
 */
export function getLinkKey(uri: string): string {
  const href = getHttpUrl(uri);
  if (!href) return uri.trim().toLowerCase();
  const { pathname, search } = new URL(href);
  return `${getLinkHost(href)}${pathname.replace(/\/+$/, '')}${search}`;
}

/**
 * The resource page's Also on, one row per service (`pickAlsoOn`, `groupAlsoOn`): Pinakes' entries
 * first, then the group members shared on Pubky for a service Pinakes has no link for, then Pinakes'
 * matches by metadata (no label; `ResourceCard.matchedByTitleAndLength` in the row's tooltip and name) for a service no
 * exact link is on. Never the card's own link (`getLinkKey`), the service its header opens, or a feed's
 * date of its group.
 *
 * @param members - The group's members (`GET /v1/groups/{id}`), the card among them; absent while
 *   read, when the read failed, or for a card outside a group (then Also on alone)
 */
export function mergeAlsoOn(
  card: Pick<TPinakesResourceDetail, 'uri' | 'site' | 'refs' | 'also_on' | 'open_in'>,
  members: TGroupMember[] | null | undefined,
): TAlsoOnRow[] {
  const own = getLinkKey(card.uri);
  // A feed's date in the group is this date as its calendar lists it (a date page joined with the
  // feed's date of it), not the thing on another service: neither it nor the card's entry for it shows.
  const feedDates = new Set(
    (members ?? []).filter((member) => member.occurrence).map((member) => getLinkKey(member.uri)),
  );
  const shared = (members ?? []).map((member): TPinakesAlsoOn => ({
    uri: member.uri,
    id: member.id,
    site: member.site,
    // An identifier's row is its first web link's (`getAlsoOnLink`), as an entry of Pinakes' is.
    refs: member.refs,
  }));
  const entries = [...card.also_on, ...shared].filter((entry) => {
    const key = getLinkKey(entry.uri);
    return key !== own && !feedDates.has(key);
  });
  // The service left out is the one the card's header opens, by name or host (any spelling on it).
  // Other services stay, also when their link is the card's: the links people wrote (`refs`: an
  // ISBN reached through Goodreads and Open Library) and the ones Pinakes resolved to it (`aliases`:
  // every explorer's link to a Bitcoin transaction is an alias of the one `btc:` card).
  const { linkUrl, siteName } = getResourceLinks(card);
  return groupAlsoOn(pickAlsoOn(entries, { site: siteName, uris: [card.uri, linkUrl] }));
}
