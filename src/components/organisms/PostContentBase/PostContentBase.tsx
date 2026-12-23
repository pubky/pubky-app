'use client';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { isArticleContent } from '@/libs/post/articleContent';
import { getShownEmbedUrl } from '@/libs/post/postEmbedUrl';
import { getFirstLinkUrl } from '@/libs/post/postLinkUrl';
import { getAppLinkReference } from '@/libs/pubkyApp/appLink';
import { cn, isPostDeleted } from '@/libs/utils/utils';
import { parseCompositeId } from '@/models/models.utils';
import { PostLinkEmbeds } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds';
import { PostText } from '@/molecules/PostText/PostText';
import { PostUnavailable } from '@/molecules/PostUnavailable/PostUnavailable';
import { PlayerFrom } from '@/molecules/ResourcePlayer/PlayerHost';
import { CollectionCard } from '@/organisms/Collections/CollectionCard/CollectionCard';
import { useLocalFilesStore } from '@/stores/localFiles/localFiles.store';
import { LockedPostContent } from '../LockedPostContent/LockedPostContent';
import { PostArticle } from '../PostArticle/PostArticle';
import { PostAttachments } from '../PostAttachments/PostAttachments';
import { PostBody } from '../PostBody/PostBody';
import { PostContentBlurred } from '../PostContentBlurred/PostContentBlurred';
import { PostContentBaseSkeleton } from './PostContentBase.skeleton';
import type { PostContentBaseProps } from './PostContentBase.types';

/**
 * PostContentBase - Base component that renders post content without repost handling.
 *
 * Used internally by `PostContent` and `PostPreviewCard`. Renders text, link embeds,
 * and attachments for regular posts; delegates `kind=collection` posts to
 * `CollectionCard` with `presentation="embed"`.
 */
export function PostContentBase({
  postId,
  className,
  textClassName,
  mediaVariant = 'default',
  embedUrl,
  quotedPostId,
}: PostContentBaseProps) {
  const postUnavailableText = useTranslations('PostUnavailable');
  const localAttachments = useLocalFilesStore((s) => s.posts[postId]);
  const localArticleCover = useLocalFilesStore((s) => s.articleCovers[postId]);

  // Fetch post details for content
  const { postDetails, isLoading } = usePostDetails(postId);

  if (!postDetails) {
    // `undefined`/in-flight → skeleton; a settled `null` means the post 404'd,
    // so show the terminal "not found" message instead of skeletoning forever.
    return isLoading ? <PostContentBaseSkeleton /> : <PostUnavailable message={postUnavailableText('notFound')} />;
  }

  const isDeleted = isPostDeleted(postDetails);
  const hasContent = postDetails.content.trim().length > 0;
  const isBlurred = postDetails.is_blurred;
  const isArticle = postDetails.kind === 'long' && isArticleContent(postDetails.content);
  const hasAttachments =
    (postDetails.attachments?.length ?? 0) > 0 || (localAttachments?.length ?? 0) > 0 || Boolean(localArticleCover);
  const isCollection = postDetails.kind === 'collection';
  // Lock detection is by the top-level `lock` URL (points at the public lock.json), not by `kind`
  // (which now holds the teaser's real type). Nexus delivers `lock` (see NexusPostDetails.lock).
  const isLock = !!postDetails.lock;

  if (isDeleted) return <PostUnavailable message={postUnavailableText('deleted')} />;

  if (isBlurred) return <PostContentBlurred postId={postId} className={className} />;

  if (isLock)
    return (
      <LockedPostContent
        key={postDetails.lock}
        content={postDetails.content}
        lock={postDetails.lock}
        postId={postId}
        attachments={postDetails.attachments}
        localAttachments={localAttachments}
        className={className}
        textClassName={textClassName}
      />
    );

  if (isArticle)
    return (
      <PostArticle
        content={postDetails.content}
        attachments={postDetails.attachments}
        localAttachments={localAttachments}
        localCover={localArticleCover}
        {...(mediaVariant === 'cards' ? { presentation: 'cards' as const } : {})}
        className={className}
      />
    );

  if (isCollection) {
    const { pubky, id } = parseCompositeId(postId);
    // Embed cards skip their own TTL subscription — the enclosing surface
    // (`PostMain` / `PostPreviewCard`) already subscribes this composite id.
    return <CollectionCard authorPubky={pubky} postId={id} presentation="embed" className={className} />;
  }

  // An edit can drop the embedded link from the text: then the text's own first link is previewed
  const shownEmbedUrl = getShownEmbedUrl(embedUrl, postDetails.content);
  // A post written with a link to a post on this host quotes that post (`usePost`): the quoted post
  // shows under the text, so its link there is not previewed again.
  const firstLink = quotedPostId ? getAppLinkReference(getFirstLinkUrl(postDetails.content) ?? '') : null;
  const showLinkPreview = !(firstLink?.kind === 'post' && firstLink.compositeId === quotedPostId);

  if (!hasContent && !hasAttachments && !shownEmbedUrl) return null;

  // A card player in the post leads back here from the dock on another page.
  if (mediaVariant === 'cards') {
    return (
      <PlayerFrom postId={postId}>
        <PostAttachments
          attachments={postDetails.attachments}
          localAttachments={localAttachments}
          mediaVariant="cards"
          className={cn('min-w-0', className)}
        >
          {hasContent && <PostText content={postDetails.content} className={textClassName} />}
          {showLinkPreview && (hasContent || shownEmbedUrl) && (
            <PostLinkEmbeds content={postDetails.content} url={shownEmbedUrl} indexedAt={postDetails.indexed_at} />
          )}
        </PostAttachments>
      </PlayerFrom>
    );
  }

  return (
    <PlayerFrom postId={postId}>
      <Container className={cn('min-w-0 gap-3', className)}>
        <PostBody
          content={postDetails.content}
          attachments={postDetails.attachments}
          localAttachments={localAttachments}
          textClassName={textClassName}
          embedUrl={shownEmbedUrl}
          showLinkPreview={showLinkPreview}
          indexedAt={postDetails.indexed_at}
          {...(mediaVariant !== 'default' ? { mediaVariant } : {})}
        />
      </Container>
    </PlayerFrom>
  );
}
