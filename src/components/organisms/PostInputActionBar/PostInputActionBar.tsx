'use client';

import * as React from 'react';
import { Expand, Image, Info, Loader2, Lock, LockOpen, Newspaper, Send, Shrink, Smile } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Switch } from '@/atoms/Switch/Switch';
import { Typography } from '@/atoms/Typography/Typography';
import { useIsMobile } from '@/hooks/useIsMobile/useIsMobile';
import { cn } from '@/libs/utils/utils';
import { LocksRegionNotice } from '@/molecules/LocksRegionNotice/LocksRegionNotice';
import type { PostInputActionBarProps } from './PostInputActionBar.types';

const COMMON_BUTTON_PROPS = { variant: 'secondary', size: 'sm' } as const;

interface ActionButtonContentProps {
  Icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
  }>;
  iconClassName?: string;
}
function ActionButtonContent({ Icon, iconClassName }: ActionButtonContentProps) {
  return <Icon className={cn('size-4 text-secondary-foreground', iconClassName)} strokeWidth={2} />;
}
export function PostInputActionBar({
  onEmojiClick,
  onImageClick,
  onArticleClick,
  onPostClick,
  isPostDisabled = false,
  isSubmitting = false,
  submitMode = 'post',
  postButtonLabel,
  postButtonAriaLabel,
  postButtonIcon,
  hideArticleButton,
  isArticle,
  lockSwitch,
  leadingContent,
  fullscreen,
  draftsMenu,
}: PostInputActionBarProps) {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('PostInputActionBar');
  const isMobile = useIsMobile();
  const composerText = useTranslations('PostComposer');
  const PostButtonIconComponent = isSubmitting ? Loader2 : (postButtonIcon ?? Send);
  const postButtonText = isSubmitting ? ui('posting') : (postButtonLabel ?? composerText('submitPost'));
  const postButtonAriaText = isSubmitting ? postButtonText : (postButtonAriaLabel ?? postButtonText);
  const postButtonIconClassName = isSubmitting ? 'animate-spin' : undefined;
  return (
    <Container className="flex w-full flex-wrap items-center gap-x-2 gap-y-4" overrideDefaults>
      <Container className="flex items-center gap-2" overrideDefaults>
        {leadingContent}
        {!isArticle ? (
          <Button
            data-cy="post-input-action-bar-add-emoji"
            {...COMMON_BUTTON_PROPS}
            onClick={onEmojiClick}
            disabled={!onEmojiClick || isSubmitting}
            aria-label={ui('addEmoji')}
          >
            <ActionButtonContent Icon={Smile} />
          </Button>
        ) : null}
        {!isArticle ? (
          <Button
            data-cy="post-input-action-bar-add-image"
            {...COMMON_BUTTON_PROPS}
            onClick={onImageClick}
            disabled={!onImageClick || isSubmitting}
            aria-label={ui('addImage')}
          >
            <ActionButtonContent Icon={Image} />
          </Button>
        ) : null}
        {!hideArticleButton ? (
          <Button
            data-cy="post-input-action-bar-add-article"
            {...COMMON_BUTTON_PROPS}
            onClick={onArticleClick}
            disabled={!onArticleClick || isSubmitting}
            aria-label={ui('addArticle')}
          >
            <ActionButtonContent Icon={Newspaper} />
          </Button>
        ) : null}
        {draftsMenu}
        {fullscreen ? (
          <Button
            data-cy="post-input-action-bar-fullscreen"
            {...COMMON_BUTTON_PROPS}
            onClick={fullscreen.onToggle}
            disabled={isSubmitting}
            aria-label={fullscreen.isFullscreen ? ui('exitFullscreen') : ui('enterFullscreen')}
            aria-pressed={fullscreen.isFullscreen}
          >
            <ActionButtonContent Icon={fullscreen.isFullscreen ? Shrink : Expand} />
          </Button>
        ) : null}
      </Container>
      {/* `max-md:contents` puts the lock switch in the tool row on mobile; the `max-md:w-full` Post wraps below. */}
      <Container className="flex shrink-0 items-center gap-2 max-md:contents md:ml-auto" overrideDefaults>
        {/* The pill is tighter below `xsm` so it stays in the tool row of a 320px composer. */}
        {lockSwitch ? (
          <Container
            className="flex h-8 items-center gap-2 rounded-full bg-secondary px-3 shadow-xs max-xsm:gap-1.5 max-xsm:px-2"
            overrideDefaults
          >
            <ActionButtonContent Icon={lockSwitch.checked ? Lock : LockOpen} />
            <Switch
              data-cy="post-input-action-bar-lock-switch"
              checked={lockSwitch.checked}
              onCheckedChange={lockSwitch.onCheckedChange}
              disabled={isSubmitting || lockSwitch.disabled}
              aria-label={ui('lockContent')}
              className="data-[state=unchecked]:bg-accent"
            />
            {lockSwitch.regionNotice ? (
              <LocksRegionNotice variant="icon" align="end" cause={lockSwitch.regionNotice} />
            ) : null}
            {/* TODO: share this info popover with the `icon` variant of `LocksRegionNotice`, which it mirrors. */}
            {lockSwitch.showHelp && !lockSwitch.regionNotice ? (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 text-muted-foreground"
                    aria-label={productText('sellYourContent')}
                    data-testid="lock-switch-help"
                  >
                    <Info aria-hidden />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="end"
                  sideOffset={6}
                  collisionPadding={16}
                  className="mx-0 flex flex-col gap-2 p-3"
                >
                  <Typography overrideDefaults className="text-sm font-bold text-popover-foreground">
                    {productText('sellYourContent')}
                  </Typography>
                  <Typography
                    overrideDefaults
                    className="text-sm text-popover-foreground"
                    data-testid="lock-switch-help-info"
                  >
                    {productText('letPeoplePayToUnlockTheValueYouCreate')}
                  </Typography>
                </PopoverContent>
              </Popover>
            ) : null}
          </Container>
        ) : null}
        <Button
          data-cy={`post-input-action-bar-${isArticle ? 'publish-article' : submitMode}`}
          {...COMMON_BUTTON_PROPS}
          onClick={onPostClick}
          disabled={isSubmitting || isPostDisabled || !onPostClick}
          aria-label={postButtonAriaText}
          variant={'default'}
          size={isMobile ? 'default' : 'sm'}
          className="max-md:w-full"
        >
          <Container className="flex items-center gap-2" overrideDefaults>
            <PostButtonIconComponent className={cn('size-4 text-brand', postButtonIconClassName)} strokeWidth={2} />
            <Typography as="span" overrideDefaults>
              {postButtonText}
            </Typography>
          </Container>
        </Button>
      </Container>
    </Container>
  );
}
