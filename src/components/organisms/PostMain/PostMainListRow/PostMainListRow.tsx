'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getUserProfileUrl } from '@/app/routes';
import { TagKind } from '@/application/tag/tag.types';
import { CardContent } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { useAvatarUrl } from '@/hooks/useAvatarUrl/useAvatarUrl';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { usePostDetails } from '@/hooks/usePostDetails/usePostDetails';
import { usePostHeaderVisibility } from '@/hooks/usePostHeaderVisibility/usePostHeaderVisibility';
import { getInteractionPostId } from '@/hooks/usePostHeaderVisibility/usePostHeaderVisibility.utils';
import { useRelativeTime } from '@/hooks/useRelativeTime/useRelativeTime';
import { useRepostInfo } from '@/hooks/useRepostInfo/useRepostInfo';
import { useUserDetails } from '@/hooks/useUserDetails/useUserDetails';
import { parseCollectionContent } from '@/libs/post/collectionContent';
import { getLockContentDisplay, type PostPreviewTranslator } from '@/libs/post/lockContentKind';
import { parseLockTeaserContent } from '@/libs/post/lockTeaser';
import { cn, formatPublicKey, isPostDeleted, resolveUserDisplayName } from '@/libs/utils/utils';
import { LockTitle } from '@/molecules/LockTitle/LockTitle';
import { PostHeaderTimestamp } from '@/molecules/PostHeaderTimestamp/PostHeaderTimestamp';
import { PostListMediaThumbnail } from '@/molecules/PostListMediaThumbnail/PostListMediaThumbnail';
import { truncateAtWordBoundary } from '@/molecules/PostText/PostText.utils';
import { PostUnavailable } from '@/molecules/PostUnavailable/PostUnavailable';
import { UserInfoPopover } from '@/molecules/UserInfoPopover/UserInfoPopover';
import { AvatarWithFallback } from '@/organisms/AvatarWithFallback/AvatarWithFallback';
import { useAuthStore } from '@/stores/auth/auth.store';
import { ClickableTagsList } from '../../ClickableTagsList/ClickableTagsList';
import { PostActionsBar } from '../../PostActionsBar/PostActionsBar';
import { PostContent } from '../../PostContent/PostContent';
import { PostContentBlurred } from '../../PostContentBlurred/PostContentBlurred';
import { PostTagsPanel } from '../../PostTagsPanel/PostTagsPanel';
import type { PostTagsPanelHandle } from '../../PostTagsPanel/PostTagsPanel.types';
import { LIST_POST_BODY_TEXT_CLASS } from '../PostMainTypography';
import { PostMainListRowSkeleton } from './PostMainListRow.skeleton';

const LIST_SNIPPET_MAX_CHARS = 120;

const stopCardPropagation = (event: React.MouseEvent) => event.stopPropagation();

interface ListPostSnippet {
  text: string;
  /** The text is a lock title, whose mentions render as display names (#2681). */
  isLockTitle: boolean;
}

function getListPostSnippet(
  content: string,
  kind: string,
  lock: string | null,
  translate: PostPreviewTranslator,
): ListPostSnippet {
  const trimmed = content.trim();
  if (!trimmed) {
    return { text: '', isLockTitle: false };
  }

  // A lock announcement's `kind` is the teaser's own, so only the `lock` url identifies the
  // envelope. Title only, as `LockedPostCard` labels it — the teaser body belongs to the card.
  if (lock) {
    const teaser = parseLockTeaserContent(trimmed);
    if (teaser) {
      return {
        text: teaser.lock_title.trim() || getLockContentDisplay(teaser.content_kind, translate).title,
        isLockTitle: true,
      };
    }
  }

  if (kind === 'long') {
    try {
      const parsed = JSON.parse(trimmed) as { title?: unknown; body?: unknown };
      const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
      const body = typeof parsed.body === 'string' ? parsed.body.trim() : '';
      return { text: title || body, isLockTitle: false };
    } catch {
      return { text: trimmed, isLockTitle: false };
    }
  }

  if (kind === 'collection') {
    const collection = parseCollectionContent(trimmed);
    if (!collection) {
      return { text: trimmed, isLockTitle: false };
    }

    const name = collection.name.trim();
    const description = collection.description?.trim() ?? '';
    return { text: name || description, isLockTitle: false };
  }

  return { text: trimmed, isLockTitle: false };
}

interface PostMainListRowProps {
  postId: string;
  savePostId?: string;
  showFullContent: boolean;
  shouldShowPostHeader: boolean;
  onReplyClick: (postId: string) => void;
  onRepostClick: (postId: string) => void;
}

export function PostMainListRow({
  postId,
  savePostId = postId,
  showFullContent,
  shouldShowPostHeader,
  onReplyClick,
  onRepostClick,
}: PostMainListRowProps) {
  const previewText = useTranslations('PostPreview');
  const postUnavailableText = useTranslations('PostUnavailable');
  const { postDetails } = usePostDetails(postId);
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const { isRepost, isReply, originalPostId } = useRepostInfo(postId);
  const { postDetails: originalPostDetails } = usePostDetails(originalPostId);
  const ownContentSnippet = getListPostSnippet(
    postDetails?.content ?? '',
    postDetails?.kind ?? '',
    postDetails?.lock ?? null,
    previewText,
  ).text;
  const hasOwnAttachments = (postDetails?.attachments?.length ?? 0) > 0;
  const shouldPreviewOriginal =
    !showFullContent &&
    isRepost &&
    !ownContentSnippet &&
    !hasOwnAttachments &&
    !!originalPostId &&
    !!originalPostDetails;
  // An embedded reply keeps its own author/actions while previewing the embed.
  const shouldUseOriginalPost = shouldPreviewOriginal && !isReply;
  const previewPostId = shouldPreviewOriginal ? originalPostId : postId;
  const previewPostDetails = shouldPreviewOriginal ? originalPostDetails : postDetails;
  const displayPostId = shouldUseOriginalPost ? originalPostId : postId;
  // Tags, replies and reposts of a contentless repost target the original whichever card renders;
  // tags already stored on the repost id are merged into the panel. A missing original (settled
  // `null`) leaves the row on the repost it falls back to.
  const headerVisibility = usePostHeaderVisibility(postId);
  const interactionPostId = originalPostDetails === null ? postId : getInteractionPostId(postId, headerVisibility);
  const tagsMergePostId = interactionPostId !== postId ? postId : undefined;
  const displayUserId = displayPostId.split(':')[0];
  const { userDetails } = useUserDetails(displayUserId);
  const avatarUrl = useAvatarUrl(userDetails);
  const { formatRelativeTime } = useRelativeTime();
  const tagsPanelRef = useRef<PostTagsPanelHandle>(null);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const isMobile = useIsMobile();

  // The panel mounts on expand. On mobile its reveal must not focus the input, so the scroll that
  // `focus()` used to perform has to happen here, after the panel exists.
  useEffect(() => {
    if (isMobile && tagsExpanded) tagsPanelRef.current?.reveal();
  }, [isMobile, tagsExpanded]);

  const displayPostDetails = shouldUseOriginalPost ? originalPostDetails : postDetails;

  if (!postDetails || !displayPostDetails || !previewPostDetails) {
    return <PostMainListRowSkeleton />;
  }

  if (isPostDeleted(displayPostDetails) || isPostDeleted(previewPostDetails)) {
    return <PostUnavailable message={postUnavailableText('deleted')} />;
  }

  if (!userDetails) {
    return <PostMainListRowSkeleton />;
  }

  const indexedAt = new Date(displayPostDetails.indexed_at);
  const timeAgo = formatRelativeTime(indexedAt);
  const formattedPublicKey = formatPublicKey({ key: displayUserId });
  const authorName = resolveUserDisplayName(userDetails);
  const contentSnippet = getListPostSnippet(
    previewPostDetails.content,
    previewPostDetails.kind,
    previewPostDetails.lock ?? null,
    previewText,
  );
  const snippet = showFullContent ? '' : truncateAtWordBoundary(contentSnippet.text, LIST_SNIPPET_MAX_CHARS);
  // A lock title (at most 100 characters, under the snippet cap, so never cut through a key) shows
  // its mentions as display names, as the lock card does (#2681).
  const isLockTitleSnippet = contentSnippet.isLockTitle;
  const profileUrl = getUserProfileUrl(displayUserId, currentUserPubky);
  const shouldShowDisplayHeader = shouldShowPostHeader || shouldUseOriginalPost;
  const shouldShowCompactBlur = !showFullContent && (displayPostDetails.is_blurred || previewPostDetails.is_blurred);

  const handleTagClick = () => {
    setTagsExpanded((previousValue) => !previousValue);
    // The tag button only reveals the tags. On mobile that reveal must not focus the input and pop
    // the soft keyboard: the `[+]` add control owns autofocus. The reveal still scrolls the panel
    // into view, from the effect below, once it has mounted.
    if (!isMobile) tagsPanelRef.current?.focus();
  };

  return (
    <CardContent className="flex min-w-0 flex-col gap-4 p-6">
      <Container overrideDefaults data-testid="post-main-list-row-header" className="flex min-w-0 items-center gap-3">
        {shouldShowDisplayHeader ? (
          <UserInfoPopover
            userId={displayUserId}
            userName={authorName}
            avatarUrl={avatarUrl}
            formattedPublicKey={formattedPublicKey}
          >
            <Link href={profileUrl} onClick={stopCardPropagation} className="shrink-0">
              <AvatarWithFallback avatarUrl={avatarUrl} name={authorName} fallbackSeed={displayUserId} size="md" />
            </Link>
          </UserInfoPopover>
        ) : null}

        <Container overrideDefaults className="min-w-0 flex-1">
          <Container overrideDefaults className="flex min-w-0 items-center gap-2">
            {shouldShowDisplayHeader ? (
              <Link
                href={profileUrl}
                onClick={stopCardPropagation}
                className={cn(showFullContent ? 'max-w-full' : 'max-w-[40%]', 'shrink-0')}
              >
                <Typography className="truncate text-base font-bold text-foreground" overrideDefaults>
                  {authorName}
                </Typography>
              </Link>
            ) : null}
            {shouldShowCompactBlur ? (
              <PostContentBlurred
                postId={displayPostDetails.is_blurred ? displayPostId : previewPostId}
                variant="compact"
                className="min-w-0 flex-1"
              />
            ) : snippet ? (
              <Typography
                className={cn('min-w-0 flex-1 truncate text-secondary-foreground', LIST_POST_BODY_TEXT_CLASS)}
                overrideDefaults
                data-cy="post-list-snippet"
              >
                {isLockTitleSnippet ? <LockTitle title={snippet} interactive={false} /> : snippet}
              </Typography>
            ) : null}
          </Container>

          {shouldShowDisplayHeader ? (
            <Container overrideDefaults className="flex min-w-0 items-center gap-2">
              <Typography
                className="truncate text-xs font-medium tracking-[0.075rem] text-muted-foreground uppercase"
                overrideDefaults
              >
                {formattedPublicKey}
              </Typography>
              <PostHeaderTimestamp timeAgo={timeAgo} indexedAt={indexedAt} />
            </Container>
          ) : null}
        </Container>

        <Container
          overrideDefaults
          onClick={stopCardPropagation}
          onAuxClick={stopCardPropagation}
          className="flex shrink-0 items-center gap-3"
        >
          {!tagsExpanded ? (
            <ClickableTagsList
              taggedId={interactionPostId}
              mergeTaggedId={tagsMergePostId}
              taggedKind={TagKind.POST}
              maxTags={1}
              showCount={true}
              showInput={false}
              showAddButton={false}
              addMode={true}
              className="hidden min-w-0 md:flex"
            />
          ) : null}
          <PostActionsBar
            postId={interactionPostId}
            savePostId={savePostId}
            onTagClick={handleTagClick}
            onReplyClick={() => onReplyClick(interactionPostId)}
            onRepostClick={() => onRepostClick(interactionPostId)}
            className="shrink-0"
          />
        </Container>

        {!showFullContent && !shouldShowCompactBlur ? <PostListMediaThumbnail postId={previewPostId} /> : null}
      </Container>

      {showFullContent ? (
        <Container overrideDefaults className="min-w-0">
          <PostContent postId={postId} textClassName={LIST_POST_BODY_TEXT_CLASS} mediaVariant="list" />
        </Container>
      ) : null}

      {tagsExpanded ? (
        <Container overrideDefaults onClick={stopCardPropagation} onAuxClick={stopCardPropagation}>
          <PostTagsPanel
            ref={tagsPanelRef}
            postId={interactionPostId}
            mergePostId={tagsMergePostId}
            widthMode="fit"
            autoFocusInput={!isMobile}
            enableLoadingSkeleton={false}
          />
        </Container>
      ) : null}
    </CardContent>
  );
}
