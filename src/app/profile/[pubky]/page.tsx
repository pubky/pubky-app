import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { localizedMetadata } from '@/i18n/metadata';
import { fetchProfileForMetadata } from '@/libs/og/ogData';
import { normalizeProfileId } from '@/libs/og/routeIds';
import { resolveMentionsForMetadata } from '@/libs/post/postMetadata';
import { truncateByGraphemes } from '@/libs/utils/truncate';
import { resolveDisplayName } from '@/libs/utils/utils';
import { ProfilePostsPage } from '@/templates/Profile/Posts/ProfilePostsPage';

/** Grapheme cap for the `<meta>` description. */
const DESCRIPTION_MAX_GRAPHEMES = 200;

interface DynamicProfilePageProps {
  params: Promise<{ pubky: string }>;
}

/**
 * Dynamic metadata for the profile route.
 *
 * Fetches the profile server-side (deduped by the Data Cache with the
 * `opengraph-image` route) to emit a rich title/description plus OpenGraph /
 * Twitter text. The preview image itself is supplied by the dynamic
 * `opengraph-image` / `twitter-image` file convention, so the static images are
 * omitted here (`omitImages`).
 *
 * `alternates.canonical` points at `/profile/[pubky]` so search engines and link
 * previewers consolidate the legacy `/profile/[pubky]/posts` URL (which
 * 308-redirects here via `next.config.ts`) onto this canonical URL. Falls back to
 * canonical-only metadata when the profile fetch fails.
 */
export async function generateMetadata({ params }: DynamicProfilePageProps): Promise<Metadata> {
  const ui = await getTranslations('RouteProfilePubkyPage');
  const { pubky } = await params;

  // Crawl-mangled ids (trailing dots, bad percent-encoding) are rejected at the
  // boundary: null falls back to the parent metadata without a Nexus round-trip
  // or a Sentry event (PUBKY-APP-1E/9Z/A0/BQ). No canonical is emitted for an
  // invalid id — pointing crawlers at the mangled URL would consolidate onto junk.
  const profileId = normalizeProfileId(pubky);
  if (!profileId) return {};

  const canonical = `/profile/${profileId}`;

  try {
    const result = await fetchProfileForMetadata(profileId);
    if (!result) return { alternates: { canonical } };

    const { user } = result;
    const title = ui('value1OnPubky', { value1: String(resolveDisplayName(user)) });
    // Raw `pk:` / `pubky` mentions in the bio become display names, as the app
    // renders them (`ProfilePageHeader` → `PostText`).
    const description = truncateByGraphemes(
      await resolveMentionsForMetadata(user.bio ?? '', DESCRIPTION_MAX_GRAPHEMES),
      DESCRIPTION_MAX_GRAPHEMES,
    );

    const { openGraph, twitter } = await localizedMetadata({ title, description, url: canonical, preview: 'profile' });

    return {
      title,
      // `null` (not the parent's generic description) when the profile has no bio.
      description: description || null,
      openGraph,
      twitter,
      alternates: { canonical },
    };
  } catch {
    return { alternates: { canonical } };
  }
}

/**
 * Default page for /profile/[pubky]/ route
 *
 * Canonical posts view for other users on every viewport.
 * Mobile-only profile summary is injected by ProfilePageLayout using the
 * already-loaded profile header data.
 */
export default function DynamicProfilePage() {
  return <ProfilePostsPage />;
}
