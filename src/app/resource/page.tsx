import { redirect, RedirectType } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getPubkyAppPageRoute, getResourceRoute, RESOURCE_ROUTES } from '@/app/routes';
import { localizedMetadata } from '@/i18n/metadata';
import { getPubkyAppTarget } from '@/libs/pubkyApp/pubkyAppTarget';
import { ResourcePage } from '@/templates/Resource/ResourcePage';

export interface ResourceRoutePageProps {
  searchParams: Promise<{ uri?: string | string[] }>;
}

/** The link in `?uri=` (the first when repeated), or `null` without one. */
async function readUri(searchParams: ResourceRoutePageProps['searchParams']): Promise<string | null> {
  const { uri } = await searchParams;
  const value = Array.isArray(uri) ? uri[0] : uri;
  return value?.trim() || null;
}

export async function generateMetadata({ searchParams }: ResourceRoutePageProps) {
  const ui = await getTranslations('RouteResourcePage');
  const uri = await readUri(searchParams);
  // A pubky.app file is shown as a file, no external resource.
  const isFile = uri !== null && getPubkyAppTarget(uri)?.kind === 'file';
  return localizedMetadata({
    title: isFile ? ui('filePubkyApp') : ui('externalResourcePubkyApp'),
    description: ui('aLinkSharedOnPubkyWhereElseIt'),
    url: uri ? getResourceRoute(uri) : RESOURCE_ROUTES.RESOURCE,
    // The page takes any link and its content comes from Pinakes in the browser: not for search engines.
    robots: false,
  });
}

/**
 * Public: reachable signed out (`isDynamicPublicRoute`), the link in `?uri=`. A pubky.app post or
 * profile has its own page: a link to it as a resource lands there, in place of this page in the
 * history (`getPubkyAppPageRoute`).
 */
export default async function ResourceRoutePage({ searchParams }: ResourceRoutePageProps) {
  const uri = await readUri(searchParams);
  const ownPage = uri ? getPubkyAppPageRoute(uri) : null;
  if (ownPage) redirect(ownPage, RedirectType.replace);
  return <ResourcePage uri={uri} />;
}
