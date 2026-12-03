import type { Metadata as NextMetadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getCollectionRoute } from '@/app/routes';
import { localizedMetadata } from '@/i18n/metadata';
import { normalizePostIds } from '@/libs/og/routeIds';
import { parseCollectionContent } from '@/libs/post/collectionContent';
import { fetchUserAndPostForMetadata } from '@/libs/post/postMetadata';
import { isPostDeleted, resolveDisplayName } from '@/libs/utils/utils';
import { buildCompositeId } from '@/models/models.utils';
import { Collection } from '@/templates/Collection/Collection';

export interface CollectionPageProps {
  params: Promise<{
    userId: string;
    postId: string;
  }>;
}

export async function generateMetadata({ params }: CollectionPageProps): Promise<NextMetadata> {
  const ui = await getTranslations('RouteCollectionsUserIdPostIdPage');
  try {
    const { userId, postId } = await params;

    // Crawl-mangled ids never reach Nexus (PUBKY-APP-1E/9Z/A0/BQ).
    const ids = normalizePostIds(userId, postId);
    if (!ids) return {};

    const result = await fetchUserAndPostForMetadata(ids.userId, ids.postId);
    if (!result) return {};

    const { user, post } = result;
    if (post.kind !== 'collection') return {};

    const username = resolveDisplayName(user);
    const { content } = post;

    const description = isPostDeleted(post)
      ? ui('thisCollectionHasBeenDeletedByItsAuthor')
      : (parseCollectionContent(content)?.name ?? content);

    const title = ui('usernameOnPubky', { username: String(username) });

    // Static OG/Twitter images are omitted so the dynamic `opengraph-image` /
    // `twitter-image` route is the single source of truth for the preview image.
    // `alternates` carries the canonical built from `url` — without it the page
    // would inherit the root layout's site-wide canonical (https://pubky.app).
    const { openGraph, twitter, alternates } = await localizedMetadata({
      title,
      description,
      url: getCollectionRoute(ids.userId, ids.postId),
      preview: 'collection',
    });

    return username && description
      ? {
          title,
          description,
          openGraph,
          twitter,
          alternates,
        }
      : {};
  } catch {
    return {};
  }
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { userId, postId } = await params;
  // Malformed ids never reach Nexus; render with them as-is so the client-side
  // not-found state handles them as before.
  const compositeId = buildCompositeId({ pubky: userId, id: postId });

  return <Collection postId={compositeId} />;
}
