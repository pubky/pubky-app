'use client';

import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Textarea } from '@/atoms/Textarea/Textarea';
import { POST_MAX_CHARACTER_LENGTH } from '@/config/posts';
import { MentionPopover } from '@/molecules/MentionPopover/MentionPopover';
import type { QuickReplyContentProps } from './QuickReply.types';

interface QuickReplyComposerRowProps extends Pick<
  QuickReplyContentProps,
  | 'textareaRef'
  | 'content'
  | 'displayPlaceholder'
  | 'isSubmitting'
  | 'isAuthenticated'
  | 'onChange'
  | 'onFocus'
  | 'onKeyDown'
  | 'onSelect'
  | 'onPaste'
  | 'mentionIsOpen'
  | 'mentionUsers'
  | 'mentionSelectedIndex'
  | 'onMentionSelect'
  | 'onMentionHover'
> {
  textareaClassName?: string;
}

/** Textarea (+ mention popover) row shared by every QuickReply layout. */
export function QuickReplyComposerRow({
  textareaRef,
  textareaClassName,
  content,
  displayPlaceholder,
  isSubmitting,
  isAuthenticated,
  onChange,
  onFocus,
  onKeyDown,
  onSelect,
  onPaste,
  mentionIsOpen,
  mentionUsers,
  mentionSelectedIndex,
  onMentionSelect,
  onMentionHover,
}: QuickReplyComposerRowProps) {
  const ui = useTranslations('QuickReplyComposerRow');
  return (
    <Container overrideDefaults className="relative">
      <Textarea
        ref={textareaRef}
        aria-label={ui('reply')}
        placeholder={displayPlaceholder}
        variant="inline"
        className={textareaClassName}
        value={content}
        onChange={onChange}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onKeyUp={onSelect}
        onSelect={onSelect}
        onPaste={onPaste}
        maxLength={POST_MAX_CHARACTER_LENGTH}
        rows={1}
        disabled={isSubmitting}
        readOnly={!isAuthenticated}
        data-testid="quick-reply-textarea"
        data-cy="quick-reply-textarea"
        aria-haspopup="listbox"
      />

      {mentionIsOpen && (
        <MentionPopover
          anchorRef={textareaRef}
          users={mentionUsers}
          selectedIndex={mentionSelectedIndex}
          onSelect={onMentionSelect}
          onHover={onMentionHover}
        />
      )}
    </Container>
  );
}
