'use client';

import { usePostTranslation } from '@/hooks/usePostTranslation/usePostTranslation';
import { PostLinkEmbeds } from '@/molecules/PostLinkEmbeds/PostLinkEmbeds';
import { PostText } from '@/molecules/PostText/PostText';
import { PostTranslationBar } from '@/molecules/PostTranslation/PostTranslationBar';
import { PostAttachments } from '../PostAttachments/PostAttachments';
import type { PostBodyProps } from './PostBody.types';

/**
 * Shared post-body renderer: text + link embeds + attachments.
 *
 * The single place that decides how a (non-article) post body renders, so the
 * normal-post and lock-teaser paths never drift apart. Used by `PostContentBase`
 * for both normal posts (→ `content`) and the lock teaser (→ `teaser_description`).
 */
export function PostBody({
  content,
  attachments,
  localAttachments,
  textClassName,
  mediaVariant,
  collapseMedia,
  pendingAttachments,
}: PostBodyProps) {
  const hasContent = content.trim().length > 0;
  const translation = usePostTranslation({ content, enabled: hasContent });
  const displayContent = translation.translatedContent ?? content;

  return (
    <>
      {hasContent && <PostText content={displayContent} className={textClassName} />}
      {hasContent && <PostTranslationBar translation={translation} />}
      {hasContent && <PostLinkEmbeds content={content} />}
      <PostAttachments
        attachments={attachments}
        localAttachments={localAttachments}
        {...(mediaVariant ? { mediaVariant } : {})}
        {...(collapseMedia ? { collapseMedia } : {})}
        pendingAttachments={pendingAttachments}
      />
    </>
  );
}
