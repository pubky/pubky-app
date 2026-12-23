'use client';

import { type ComponentType, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Check,
  CircleHelp,
  CirclePlay,
  Columns3,
  Download,
  Flame,
  Grid2X2,
  Image,
  Layers,
  LayoutDashboard,
  Library,
  Link,
  Newspaper,
  Rows2,
  Rows4,
  SquareAsterisk,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { KnownFeedLayout, KnownFeedReach, KnownFeedSort, KnownPostKind } from 'pubky-social-specs';
import { Controller, useWatch } from 'react-hook-form';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/atoms/Dialog/Dialog';
import { DynamicLucideIcon } from '@/atoms/DynamicLucideIcon/DynamicLucideIcon';
import { Input } from '@/atoms/Input/Input';
import { Label } from '@/atoms/Label/Label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { useControlledState } from '@/hooks/useControlledState/useControlledState';
import { useCustomFeedForm } from '@/hooks/useCustomFeedForm/useCustomFeedForm';
import {
  CUSTOM_FEED_CONTENT_ALL,
  CUSTOM_FEED_FORM_FIELDS,
  type CustomFeedFormContent,
  type CustomFeedFormData,
  type CustomFeedFormReach,
} from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { getMaxStreamTags } from '@/libs/runtime-config/runtime-config';
import { canonicalizeTagLabel } from '@/libs/utils/utils';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { REACH_FILTER_META } from '@/molecules/Filters/FilterReach/FilterReach';
import { PostTag } from '@/molecules/PostTag/PostTag';
import { TagInput } from '@/molecules/TagInput/TagInput';
import { IconPickerDialog } from '@/organisms/IconPickerDialog/IconPickerDialog';
import { type ReachFilterValue } from '@/stores/home/home.types';
import { HOME_PROFILE_TAGS_MAX_SELECTED } from '@/stores/home/home.types';
import { pubkyReachToHomeReach } from '@/utils/pubky-app-spec-feed-mappers';

interface CustomFeedDialogSharedProps {
  /** Trigger element; omit when the dialog is driven via `open`/`onOpenChange`. */
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Starting values that replace the defaults or the stored feed. */
  initialValues?: CustomFeedFormData;
  /** Save through the caller instead of the feed controller. */
  onSubmitOverride?: (data: CustomFeedFormData) => Promise<boolean>;
  /** Shown between the filters and the footer. */
  extraContent?: ReactNode;
  saveLabel?: string;
  onValuesChange?: (data: CustomFeedFormData) => void;
  canSave?: boolean;
  /** The caller is about to replace the values, so nothing can be edited meanwhile. */
  locked?: boolean;
  hideSave?: boolean;
  surfaceId?: string;
}

type CustomFeedDialogProps =
  | (CustomFeedDialogSharedProps & {
      mode: 'create';
      feed?: never;
    })
  | (CustomFeedDialogSharedProps & {
      mode: 'edit';
      feed: FeedModelSchema;
    });

function isVisualCustomFeedContentSupported(content?: CustomFeedFormContent): boolean {
  return content === CUSTOM_FEED_CONTENT_ALL || content === 'image' || content === 'video';
}

function parseReachValue(value: string): CustomFeedFormReach {
  return value === TAGGED_AS_FILTER_KEY ? TAGGED_AS_FILTER_KEY : (value as KnownFeedReach);
}

const REACH_OPTION_VALUES: CustomFeedFormReach[] = ['wot', TAGGED_AS_FILTER_KEY, 'following', 'friends', 'me', 'all'];

export const CustomFeedDialog = (props: CustomFeedDialogProps) => {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('CustomFeedDialog');
  const reachText = useTranslations('FilterReach');
  const sortText = useTranslations('FilterSort');
  const layoutText = useTranslations('FilterLayout');
  const contentText = useTranslations('FilterContent');
  const tagInputText = useTranslations('TagInput');
  const { mode, children } = props;
  const { onValuesChange } = props;
  const { value: open, setValue: setOpen } = useControlledState<boolean>({
    value: props.open,
    defaultValue: false,
    onChange: props.onOpenChange,
  });
  const [isLayoutTooltipOpen, setIsLayoutTooltipOpen] = useState(false);
  // Read `feed` off `props` rather than destructuring it: the props union ties
  // `feed` to `mode`, and destructuring erases that link for TS.
  const {
    form,
    loading: submitting,
    submit,
    deleteFeed,
  } = useCustomFeedForm(
    props.mode === 'edit'
      ? {
          mode: 'edit',
          feed: props.feed,
          open,
          initialValues: props.initialValues,
          onSubmitOverride: props.onSubmitOverride,
        }
      : { mode: 'create', open, initialValues: props.initialValues, onSubmitOverride: props.onSubmitOverride },
  );

  const loading = submitting || props.locked === true;
  // Read before anything can skip it: the form checks itself on mount only when somebody reads this.
  const { isValid } = form.formState;
  const { control } = form;
  // Only for a caller that asks. Otherwise every key typed into the name would render the whole dialog.
  const values = useWatch({ control, disabled: !onValuesChange });
  const lastValuesRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!onValuesChange) return;
    const serialized = JSON.stringify(values);
    if (serialized === lastValuesRef.current) return;
    lastValuesRef.current = serialized;
    onValuesChange(values as CustomFeedFormData);
  }, [onValuesChange, values]);
  const layout = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.LAYOUT });
  const content = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.CONTENT });
  const reach = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.REACH });
  const domainTags = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS }) ?? [];

  const isTaggedAsReach = reach === TAGGED_AS_FILTER_KEY;
  const isAtProfileTagLimit = domainTags.length >= HOME_PROFILE_TAGS_MAX_SELECTED;

  // Reach options derive from the shared REACH_FILTER_META so every surface
  // that renders a reach (sidebar filter, feed tab, this dialog) stays in sync.
  const reachFilters = REACH_OPTION_VALUES.flatMap((value) => {
    // A spec reach with no home-store equivalent (e.g. Followers) has no label
    // or icon of its own — drop it rather than defaulting it onto another
    // option's identity, which would render two entries reading the same.
    const metaKey: ReachFilterValue | undefined =
      value === TAGGED_AS_FILTER_KEY ? TAGGED_AS_FILTER_KEY : pubkyReachToHomeReach(value);
    if (!metaKey) return [];
    const { labelKey, icon } = REACH_FILTER_META[metaKey];
    return [{ value, label: reachText(labelKey), icon }];
  });
  const sortFilters = [
    {
      value: 'recent',
      label: sortText('recent'),
      icon: SquareAsterisk,
    },
    {
      value: 'popularity',
      label: sortText('popularity'),
      icon: Flame,
    },
  ];
  const layoutFilters = [
    {
      value: 'columns',
      label: layoutText('columns'),
      icon: Columns3,
    },
    {
      value: 'wide',
      label: layoutText('wide'),
      icon: Rows2,
    },
    {
      value: 'visual',
      label: layoutText('visual'),
      icon: Grid2X2,
    },
    {
      value: 'list',
      label: layoutText('list'),
      icon: Rows4,
    },
    {
      value: 'cards',
      label: layoutText('cards'),
      icon: LayoutDashboard,
    },
  ];
  const allContentFilters: Array<{
    value: CustomFeedFormContent;
    label: string;
    icon: ComponentType;
  }> = [
    {
      value: CUSTOM_FEED_CONTENT_ALL,
      label: contentText('all'),
      icon: Layers,
    },
    {
      value: 'note',
      label: contentText('posts'),
      icon: StickyNote,
    },
    {
      value: 'article',
      label: contentText('articles'),
      icon: Newspaper,
    },
    {
      value: 'collection',
      label: contentText('collections'),
      icon: Library,
    },
    {
      value: 'image',
      label: contentText('images'),
      icon: Image,
    },
    {
      value: 'video',
      label: contentText('videos'),
      icon: CirclePlay,
    },
    {
      value: 'link',
      label: contentText('links'),
      icon: Link,
    },
    {
      value: 'file',
      label: contentText('files'),
      icon: Download,
    },
  ];
  const contentFilters =
    layout === 'visual'
      ? allContentFilters.filter((filter) => isVisualCustomFeedContentSupported(filter.value))
      : allContentFilters;

  // A feed authored elsewhere can hold a reach this dialog has no option for
  // (`followers`). Show the value as a disabled entry so the Select reflects
  // what is stored rather than falling back to its placeholder and reading as
  // "nothing selected".
  const unsupportedReach = reachFilters.some((filter) => filter.value === reach) ? null : reach;
  const unsupportedContent = contentFilters.some((filter) => filter.value === content) ? null : content;

  // Catches a stored feed whose layout/content pair another client left in a
  // combination this dialog cannot represent; user-driven layout changes are
  // corrected up-front in `handleLayoutChange`.
  useEffect(() => {
    if (layout !== 'visual') return;
    if (isVisualCustomFeedContentSupported(content)) return;
    form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_ALL, { shouldValidate: true });
  }, [content, layout, form]);

  const handleLayoutChange = (value: string, onChange: (next: KnownFeedLayout) => void) => {
    const nextLayout = value as KnownFeedLayout;
    onChange(nextLayout);
    if (nextLayout === 'visual' && !isVisualCustomFeedContentSupported(content)) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.CONTENT, CUSTOM_FEED_CONTENT_ALL, { shouldValidate: true });
    }
  };

  const handleReachChange = (value: string) => {
    const nextReach = parseReachValue(value);
    // setValue (not only Controller.onChange) so useWatch subscribers reliably
    // re-render — needed to reveal the profile-tags section for Tagged as.
    form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, nextReach, {
      shouldValidate: true,
      shouldDirty: true,
    });
    // Profile tags are authored only via Tagged as. Leaving that surface (or
    // any other explicit reach pick) drops legacy domain tags so they cannot
    // silently persist on an unsupported reach after save.
    if (nextReach !== TAGGED_AS_FILTER_KEY) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS, [], { shouldValidate: true });
    }
  };

  const handleDomainTagAdd = (tag: string) => {
    // The fold the feed stores (ASCII letters only), so the label shown is the one the filter will hold.
    const normalizedTag = canonicalizeTagLabel(tag);
    if (
      !isTaggedAsReach ||
      !normalizedTag ||
      domainTags.length >= HOME_PROFILE_TAGS_MAX_SELECTED ||
      domainTags.some((existingTag) => canonicalizeTagLabel(existingTag) === normalizedTag)
    ) {
      return;
    }
    form.setValue(CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS, [...domainTags, normalizedTag], {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleSaveFeed = async () => {
    const saved = await submit();

    if (saved) setOpen(false);
  };
  const handleDeleteFeed = async () => {
    const deleted = await deleteFeed();

    if (deleted) setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children && (
        <DialogTrigger asChild data-testid="custom-feed-dialog-trigger">
          {children}
        </DialogTrigger>
      )}

      <DialogContent
        onOpenAutoFocus={(e) => {
          // Edit mode skips the name input's auto-focus, but focus must still
          // enter the modal — leaving it on the now-obscured trigger strands
          // keyboard and screen-reader users outside the dialog.
          if (mode === 'edit') {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="w-xl"
        data-testid={props.surfaceId ?? 'custom-feed-dialog-content'}
        {...(props.surfaceId ? { 'data-surface': props.surfaceId } : {})}
        data-cy="custom-feed-dialog"
      >
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? ui('createFeed') : ui('editFeed')}</DialogTitle>
        </DialogHeader>

        <Container className="gap-y-2">
          <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('feedTitle')}</Label>

          <Controller
            name={CUSTOM_FEED_FORM_FIELDS.NAME}
            control={control}
            render={({ field }) => (
              <Input
                required
                placeholder={ui('nameYourFeed')}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={loading}
                className="h-14 border-dashed bg-background/20"
                data-testid="feed-name-input"
                data-cy="custom-feed-name-input"
              />
            )}
          />
        </Container>

        <Container className="gap-y-2">
          <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('feedIcon')}</Label>

          <Controller
            name={CUSTOM_FEED_FORM_FIELDS.ICON}
            control={control}
            render={({ field }) => (
              <IconPickerDialog
                value={field.value}
                onSelect={field.onChange}
                title={ui('feedIcon')}
                description={
                  mode === 'create' ? ui('chooseACustomIconForYourNewFeed') : ui('chooseACustomIconForYourFeed')
                }
              >
                <Button
                  type="button"
                  variant="secondary"
                  className="w-fit gap-2 border-transparent px-4 shadow-none"
                  aria-label={ui('selectIcon')}
                  disabled={loading}
                  data-testid="feed-icon-picker-trigger"
                >
                  <DynamicLucideIcon name={field.value} className="size-4 shrink-0" />
                  {ui('selectIcon')}
                </Button>
              </IconPickerDialog>
            )}
          />
        </Container>

        <Container className="flex-wrap gap-x-8 gap-y-4 sm:flex-row">
          <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="reach-filter-section">
            <Label className="text-xs tracking-wide text-muted-foreground uppercase">{reachText('reach')}</Label>

            <Controller
              name={CUSTOM_FEED_FORM_FIELDS.REACH}
              control={control}
              render={({ field }) => (
                <Select
                  value={String(field.value)}
                  onValueChange={handleReachChange}
                  disabled={loading}
                  data-testid="reach-select"
                >
                  <SelectTrigger className="w-full sm:w-fit" data-cy="custom-feed-reach-select">
                    <SelectValue placeholder={ui('selectAReach')} />
                  </SelectTrigger>

                  <SelectContent data-cy="custom-feed-select-options">
                    {unsupportedReach !== null && (
                      <SelectItem disabled value={String(unsupportedReach)}>
                        {productText('unsupportedSetElsewhere')}
                      </SelectItem>
                    )}
                    {reachFilters.map((r) => (
                      <SelectItem key={r.value} value={String(r.value)} data-cy="custom-feed-select-option">
                        <r.icon /> {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Container>

          <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="sort-filter-section">
            <Label className="text-xs tracking-wide text-muted-foreground uppercase">{sortText('sort')}</Label>

            <Controller
              name={CUSTOM_FEED_FORM_FIELDS.SORT}
              control={control}
              render={({ field }) => (
                <Select
                  value={String(field.value)}
                  onValueChange={(v) => field.onChange(v as KnownFeedSort)}
                  disabled={loading}
                  data-testid="sort-select"
                >
                  <SelectTrigger className="w-full sm:w-fit" data-cy="custom-feed-sort-select">
                    <SelectValue placeholder={ui('selectASort')} />
                  </SelectTrigger>

                  <SelectContent data-cy="custom-feed-select-options">
                    {sortFilters.map((r) => (
                      <SelectItem key={r.value} value={String(r.value)} data-cy="custom-feed-select-option">
                        <r.icon /> {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Container>

          <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="layout-filter-section">
            <Container overrideDefaults className="flex items-center gap-1">
              <Label className="text-xs tracking-wide text-muted-foreground uppercase">{layoutText('layout')}</Label>

              {/*
                Radix opens a tooltip on hover and on focus. On touch the focus lands
                after its pointer-down guard has cleared, so a tap toggles the hint
                itself instead of leaving a touch user with no way to read it.
              */}
              <Tooltip open={isLayoutTooltipOpen} onOpenChange={setIsLayoutTooltipOpen}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={ui('aboutLayoutSettings')}
                    className="shrink-0 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    data-testid="layout-tooltip-trigger"
                    onPointerDown={(event) => {
                      event.stopPropagation();

                      if (event.pointerType !== 'touch') return;

                      event.preventDefault();
                      setIsLayoutTooltipOpen((tooltipOpen) => !tooltipOpen);
                    }}
                    // A touch tap can emit a click after pointer-up. Keep Radix from
                    // closing the hint that the pointer-down handler just opened.
                    onClick={(event) => event.preventDefault()}
                  >
                    <CircleHelp className="size-3.5" />
                  </button>
                </TooltipTrigger>

                <TooltipPortal>
                  <TooltipContent>{productText('cardsAlsoAppliesOnMobileOtherLayoutsUseA')}</TooltipContent>
                </TooltipPortal>
              </Tooltip>
            </Container>

            <Controller
              name={CUSTOM_FEED_FORM_FIELDS.LAYOUT}
              control={control}
              render={({ field }) => (
                <Select
                  value={String(field.value)}
                  onValueChange={(v) => handleLayoutChange(v, field.onChange)}
                  disabled={loading}
                  data-testid="layout-select"
                >
                  <SelectTrigger className="w-full sm:w-fit" data-cy="custom-feed-layout-select">
                    <SelectValue placeholder={ui('selectALayout')} />
                  </SelectTrigger>

                  <SelectContent data-cy="custom-feed-select-options">
                    {layoutFilters.map((r) => (
                      <SelectItem key={r.value} value={String(r.value)} data-cy="custom-feed-select-option">
                        <r.icon /> {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Container>

          <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="content-filter-section">
            <Label className="text-xs tracking-wide text-muted-foreground uppercase">{contentText('content')}</Label>

            <Controller
              name={CUSTOM_FEED_FORM_FIELDS.CONTENT}
              control={control}
              render={({ field }) => (
                <Select
                  value={String(field.value)}
                  onValueChange={(v) => field.onChange(v === CUSTOM_FEED_CONTENT_ALL ? v : (v as KnownPostKind))}
                  disabled={loading}
                  data-testid="content-select"
                >
                  <SelectTrigger className="w-full sm:w-fit" data-cy="custom-feed-content-select">
                    <SelectValue placeholder={ui('selectContent')} />
                  </SelectTrigger>

                  <SelectContent data-cy="custom-feed-select-options">
                    {unsupportedContent !== null && (
                      <SelectItem disabled value={String(unsupportedContent)}>
                        {productText('unsupportedSetElsewhere')}
                      </SelectItem>
                    )}
                    {contentFilters.map((r) => (
                      <SelectItem key={r.value} value={String(r.value)} data-cy="custom-feed-select-option">
                        <r.icon /> {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Container>
        </Container>

        <Container className="gap-y-2">
          <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('postTags')}</Label>

          <Typography overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
            {ui('filterByWhatPostsAreAbout')}
          </Typography>

          <Controller
            name={CUSTOM_FEED_FORM_FIELDS.TAGS}
            control={control}
            render={({ field }) => (
              <>
                <TagInput
                  onTagAdd={(tag) => field.onChange([...field.value, tag])}
                  existingTags={field.value.map((tag) => ({
                    label: tag,
                  }))}
                  showCloseButton={false}
                  disabled={loading}
                  maxTags={getMaxStreamTags()}
                  currentTagsCount={field.value.length}
                  enableApiSuggestions
                  excludeFromApiSuggestions={field.value}
                  addOnSuggestionClick
                  className="w-48"
                  data-testid="feed-tag-input"
                />

                {field.value.length > 0 && (
                  <Container className="flex-row flex-wrap gap-2">
                    {field.value.map((tag, index) => (
                      <PostTag
                        key={`${tag}-${index}`}
                        label={tag}
                        showClose={!loading}
                        onClose={() => field.onChange(field.value.filter((_, i) => i !== index))}
                      />
                    ))}
                  </Container>
                )}
              </>
            )}
          />
        </Container>

        {(isTaggedAsReach || domainTags.length > 0) && (
          <Container className="gap-y-2" data-testid="profile-tags-section">
            <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('profileTags')}</Label>

            <Typography overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
              {ui('filterByHowPeopleAreTagged')}
            </Typography>

            {isTaggedAsReach && (
              <TagInput
                onTagAdd={handleDomainTagAdd}
                placeholder={ui('profileTag')}
                existingTags={domainTags.map((label) => ({ label }))}
                viewerTags={domainTags.map((label) => ({ label }))}
                disabled={loading}
                maxTags={HOME_PROFILE_TAGS_MAX_SELECTED}
                currentTagsCount={domainTags.length}
                limitReachedPlaceholder={tagInputText('maxTags', { count: HOME_PROFILE_TAGS_MAX_SELECTED })}
                showEmojiButton={!isAtProfileTagLimit}
                enableApiSuggestions
                excludeFromApiSuggestions={domainTags}
                addOnSuggestionClick
                className="w-48"
                data-testid="feed-profile-tag-input"
              />
            )}

            {domainTags.length > 0 && (
              <Container className="flex-row flex-wrap gap-2">
                {domainTags.map((tag, index) => (
                  <PostTag
                    key={`${tag}-${index}`}
                    label={tag}
                    showClose={isTaggedAsReach && !loading}
                    onClose={() =>
                      form.setValue(
                        CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS,
                        domainTags.filter((_, i) => i !== index),
                        { shouldValidate: true, shouldDirty: true },
                      )
                    }
                  />
                ))}
              </Container>
            )}
          </Container>
        )}

        {props.extraContent}

        <DialogFooter>
          {mode === 'edit' && (
            <Button
              variant="destructive"
              size="lg"
              onClick={handleDeleteFeed}
              disabled={loading}
              className="h-15 w-full"
              data-testid="delete-feed-button"
              data-cy="custom-feed-delete-btn"
            >
              <Trash2 className="size-4" />
              {ui('deleteFeed')}
            </Button>
          )}

          {props.hideSave ? null : (
            <Button
              variant="secondary"
              size="lg"
              onClick={handleSaveFeed}
              disabled={loading || !isValid || props.canSave === false}
              className="h-15 w-full"
              data-testid="save-feed-button"
              data-cy="custom-feed-save-btn"
            >
              <Check className="size-4" />
              {props.saveLabel ?? ui('saveFeed')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
