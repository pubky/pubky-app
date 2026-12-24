'use client';

import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import {
  Check,
  CircleHelp,
  CirclePlay,
  Columns3,
  Download,
  Flame,
  Globe,
  Grid2X2,
  Image,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Link,
  Newspaper,
  Rows2,
  Rows4,
  Shapes,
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
import { FilterList } from '@/atoms/Filter/Filter';
import { Input } from '@/atoms/Input/Input';
import { Label } from '@/atoms/Label/Label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/atoms/Select/Select';
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from '@/atoms/Tooltip/Tooltip';
import { Typography } from '@/atoms/Typography/Typography';
import { TAGGED_AS_FILTER_KEY } from '@/config/feed';
import { isPinakesConfigured } from '@/config/pinakes';
import { ResourceController } from '@/controllers/resource/resource';
import { useControlledState } from '@/hooks/useControlledState/useControlledState';
import { useCustomFeedForm } from '@/hooks/useCustomFeedForm/useCustomFeedForm';
import {
  CUSTOM_FEED_CONTENT_ALL,
  CUSTOM_FEED_CONTENT_RESOURCES,
  CUSTOM_FEED_FORM_FIELDS,
  CUSTOM_FEED_RESOURCE_TYPES_ALL,
  type CustomFeedFormContent,
  type CustomFeedFormReach,
  getCustomFeedResourceReachOptions,
  getCustomFeedResourceSortOptions,
} from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { useResourceTypesKind } from '@/hooks/useCustomResourceFeed/useCustomResourceFeed';
import {
  keepFeedResourceFilters,
  removeFeedResourceFilter,
} from '@/hooks/useCustomResourceFeed/useCustomResourceFeed.utils';
import { useResourceSearch } from '@/hooks/useResourceSearch/useResourceSearch';
import { getMaxStreamTags } from '@/libs/runtime-config/runtime-config';
import { canonicalizeTagLabel } from '@/libs/utils/utils';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { REACH_FILTER_META } from '@/molecules/Filters/FilterReach/FilterReach';
import { PostTag } from '@/molecules/PostTag/PostTag';
import { TagInput } from '@/molecules/TagInput/TagInput';
import { IconPickerDialog } from '@/organisms/IconPickerDialog/IconPickerDialog';
import { KIND_ICONS } from '@/organisms/SearchResources/SearchResourceFilters.constants';
import { RemovableRow } from '@/organisms/SearchResources/SearchResourceRemovableRow';
import {
  getResourceFeedTypeOptions,
  getResourceServicesQuery,
  getResourceTypesLabel,
  withKnownHostNames,
} from '@/pipes/resource/resource.search';
import { type ReachFilterValue } from '@/stores/home/home.types';
import { HOME_PROFILE_TAGS_MAX_SELECTED } from '@/stores/home/home.types';
import { pubkyReachToHomeReach } from '@/utils/pubky-app-spec-feed-mappers';
import { getFeedResourceFilterRows } from './CustomFeedDialog.utils';

interface CustomFeedDialogSharedProps {
  /** Trigger element; omit when the dialog is driven via `open`/`onOpenChange`. */
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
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

/** The types a Type option stands for: none for All types. */
const toOptionTypes = (option: string) => (option === CUSTOM_FEED_RESOURCE_TYPES_ALL ? null : option.split(','));

const REACH_OPTION_VALUES: CustomFeedFormReach[] = ['wot', TAGGED_AS_FILTER_KEY, 'following', 'friends', 'me', 'all'];

export const CustomFeedDialog = (props: CustomFeedDialogProps) => {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('CustomFeedDialog');
  const reachText = useTranslations('FilterReach');
  const sortText = useTranslations('FilterSort');
  const layoutText = useTranslations('FilterLayout');
  const contentText = useTranslations('FilterContent');
  const tagInputText = useTranslations('TagInput');
  const kindText = useTranslations('ResourceKinds');
  const typeWords = useTranslations('ResourceTypeWords');
  const filterText = useTranslations('SearchResourceFilters');
  const kindFilterText = useTranslations('SearchResourceKindFilters');
  // Every kind and sub-kind a feed of external resources can list.
  const resourceTypeOptions = getResourceFeedTypeOptions({ kinds: kindText, typeWords });
  const { mode, children } = props;
  const { value: open, setValue: setOpen } = useControlledState<boolean>({
    value: props.open,
    defaultValue: false,
    onChange: props.onOpenChange,
  });
  const [isLayoutTooltipOpen, setIsLayoutTooltipOpen] = useState(false);
  // Read `feed` off `props` rather than destructuring it: the props union ties
  // `feed` to `mode`, and destructuring erases that link for TS.
  const { form, loading, submit, deleteFeed, pageKind } = useCustomFeedForm(
    props.mode === 'edit' ? { mode: 'edit', feed: props.feed, open } : { mode: 'create', open },
  );

  const { control } = form;
  const layout = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.LAYOUT });
  const content = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.CONTENT });
  const reach = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.REACH });
  const sort = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.SORT });
  const domainTags = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS }) ?? [];
  const resourceFilters = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS }) ?? null;
  const resourceTypes = useWatch({ control, name: CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES });

  const isTaggedAsReach = reach === TAGGED_AS_FILTER_KEY;
  const isResources = content === CUSTOM_FEED_CONTENT_RESOURCES;
  // The saved filters' one message: an identifier a feed cannot save (the schema's), to change or remove
  // (a record's errors are keyed by its members, so `message` is read as the string the schema sets)
  const filtersIssue = form.formState.errors[CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS]?.message;
  const filtersError = typeof filtersIssue === 'string' ? filtersIssue : undefined;
  // The Type and the saved filters are the index's: only Pinakes applies them, so without it they are not
  // offered, as the search's own panel is not (`SearchResourceFilters`). A feed of external resources is
  // then one of every type, listed from the stream; what a feed saved before stays as saved.
  const hasIndexFilters = isResources && isPinakesConfigured();
  // The reaches and sorts a feed of external resources is offered: what its source lists in (without
  // Pinakes the stream's All and Recent alone), with what the feed being edited was saved with
  const savedResourceFeed = props.mode === 'edit' && props.feed.target === 'resources' ? props.feed : null;
  const resourceReaches = getCustomFeedResourceReachOptions(savedResourceFeed?.reach);
  const resourceSorts = getCustomFeedResourceSortOptions(savedResourceFeed?.sort);
  const isOtherResourceReach = !resourceReaches.includes(reach);
  const isOtherResourceSort = !resourceSorts.includes(sort);
  // A Type picked while the index is still saying the kind of the one it moved from: which filters stay
  // is decided once it has said it (below), and that kind is read on meanwhile
  const [typeMovedFrom, setTypeMovedFrom] = useState<string | null>(null);
  // The kind of types the app's own lists do not have (a sub-kind only the index lists): the Kind the
  // feed's own page shows them under, else what the index says of them, read while the dialog is open
  const { kind: indexKind, isReading: isReadingKind } = useResourceTypesKind(
    toOptionTypes(typeMovedFrom ?? resourceTypes),
    open && hasIndexFilters && pageKind === null,
  );
  const typesKind = pageKind ?? indexKind;
  // Said as the dialog opens, not once a field changes: the page may have set one a feed cannot save
  useEffect(() => {
    if (open && isResources) void form.trigger(CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS);
  }, [open, isResources, form]);
  useEffect(() => {
    if (typeMovedFrom === null || isReadingKind) return;
    setTypeMovedFrom(null);
    // Closed meanwhile: the form is seeded again
    if (!open) return;
    form.setValue(
      CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS,
      keepFeedResourceFilters(resourceFilters, toOptionTypes(typeMovedFrom), toOptionTypes(resourceTypes), typesKind),
      { shouldValidate: true, shouldDirty: true },
    );
  }, [typeMovedFrom, isReadingKind, open, resourceFilters, resourceTypes, typesKind, form]);
  // The saved services' names, as the Service filter shows them: Pinakes names each host's service
  const savedHosts = resourceFilters?.host ? resourceFilters.host.split(',') : [];
  const servicesQuery = open && hasIndexFilters && savedHosts.length > 0 ? getResourceServicesQuery(savedHosts) : null;
  const { hostFacets: readFacets, loading: isNamingHosts } = useResourceSearch(servicesQuery, {
    limit: 1,
    facets: true,
  });
  // While they are read, the names an earlier read of them left in the cache: the Edit dialog opens anew each time
  const hostFacets =
    readFacets ??
    (isNamingHosts && servicesQuery ? (ResourceController.getCachedHostFacets(servicesQuery, 1) ?? null) : null);
  // The names read so far: a service named once stays named while the names are read again, and after a
  // read that does not list it
  const [knownHosts, setKnownHosts] = useState({ facets: hostFacets, names: hostFacets ?? [] });
  if (hostFacets && hostFacets !== knownHosts.facets) {
    setKnownHosts({ facets: hostFacets, names: withKnownHostNames(hostFacets, knownHosts.names, savedHosts) });
  }
  const namingFacets = hostFacets
    ? withKnownHostNames(hostFacets, knownHosts.names, savedHosts)
    : isNamingHosts
      ? knownHosts.names
      : null;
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
  const sortFilters: { value: KnownFeedSort; label: string; icon: ComponentType }[] = [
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
    {
      value: CUSTOM_FEED_CONTENT_RESOURCES,
      label: ui('externalResources'),
      icon: Globe,
    },
  ];
  const contentFilters =
    layout === 'visual'
      ? allContentFilters.filter(
          // A stored Visual feed of external resources keeps showing what it is
          (filter) => isVisualCustomFeedContentSupported(filter.value) || (isResources && filter.value === content),
        )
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
    // A feed of external resources stays one, and keeps a Visual layout another client stored: the
    // layout is part of its id, and its cards show in one column there.
    if (content === CUSTOM_FEED_CONTENT_RESOURCES) return;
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

  // External resources are searched in the network reaches, with no profile tags: choosing them
  // moves a Me or Tagged-as reach (and My network where Pinakes serves none) to All, and the dialog
  // does not list those, but for the reach a feed of them being edited was saved with. Without Pinakes
  // the stream lists everyone's, the latest first: any other reach moves to All and Popularity to Recent.
  const handleContentChange = (value: string, onChange: (next: CustomFeedFormContent) => void) => {
    onChange(
      value === CUSTOM_FEED_CONTENT_ALL || value === CUSTOM_FEED_CONTENT_RESOURCES ? value : (value as KnownPostKind),
    );
    if (value !== CUSTOM_FEED_CONTENT_RESOURCES) return;
    if (isOtherResourceReach) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, 'all', { shouldValidate: true, shouldDirty: true });
    }
    if (isOtherResourceSort) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.SORT, 'recent', { shouldValidate: true, shouldDirty: true });
    }
    form.setValue(CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS, [], { shouldValidate: true });
  };

  // A feed of external resources is searched in All, Following, Friends or My network (where Pinakes
  // serves it), with no profile tags: the reach it was saved with stays, also one its source does not
  // search in (one another client stored, Me or Followers), so a rename keeps its id; any other reads as
  // All, and stored profile tags are dropped, as choosing External resources does
  const hasDomainTags = domainTags.length > 0;
  useEffect(() => {
    if (!isResources) return;
    if (isOtherResourceReach) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.REACH, 'all', { shouldValidate: true, shouldDirty: true });
    }
    if (isOtherResourceSort) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.SORT, 'recent', { shouldValidate: true, shouldDirty: true });
    }
    if (hasDomainTags) {
      form.setValue(CUSTOM_FEED_FORM_FIELDS.DOMAIN_TAGS, [], { shouldValidate: true, shouldDirty: true });
    }
  }, [isResources, isOtherResourceReach, isOtherResourceSort, hasDomainTags, form]);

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
        data-testid="custom-feed-dialog-content"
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
                    {reachFilters
                      // A feed of external resources lists the reaches Pinakes searches in (All,
                      // Following, Friends, and My network where it serves it), without Pinakes All,
                      // and the reach a feed of them being edited was saved with
                      .filter((r) => !isResources || resourceReaches.includes(r.value))
                      .map((r) => (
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
                  onValueChange={(v) => {
                    // A Sort picked replaces the order a resources feed saved in its place (and its window)
                    if (resourceFilters?.sort) {
                      form.setValue(
                        CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS,
                        removeFeedResourceFilter(resourceFilters, 'sort'),
                        { shouldValidate: true, shouldDirty: true },
                      );
                    }
                    field.onChange(v as KnownFeedSort);
                  }}
                  disabled={loading}
                  data-testid="sort-select"
                >
                  <SelectTrigger className="w-full sm:w-fit" data-cy="custom-feed-sort-select">
                    <SelectValue placeholder={ui('selectASort')} />
                  </SelectTrigger>

                  <SelectContent data-cy="custom-feed-select-options">
                    {(isResources ? sortFilters.filter((r) => resourceSorts.includes(r.value)) : sortFilters).map(
                      (r) => (
                        <SelectItem key={r.value} value={String(r.value)} data-cy="custom-feed-select-option">
                          <r.icon /> {r.label}
                        </SelectItem>
                      ),
                    )}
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
                    {layoutFilters
                      // Resource cards have no Visual tiles: not listed, unless the feed already holds it
                      .filter((r) => !isResources || r.value !== 'visual' || r.value === field.value)
                      .map((r) => (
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
                  onValueChange={(v) => handleContentChange(v, field.onChange)}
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

          {hasIndexFilters && (
            <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="resource-type-section">
              <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('type')}</Label>

              <Controller
                name={CUSTOM_FEED_FORM_FIELDS.RESOURCE_TYPES}
                control={control}
                render={({ field }) => {
                  const value = String(field.value);
                  // Types another client saved that no option here stands for stay as they are
                  const isOther =
                    value !== CUSTOM_FEED_RESOURCE_TYPES_ALL &&
                    !resourceTypeOptions.some((option) => option.value === value);
                  // Filters of a kind's own (When, Where, a Service…) go with a Type of another kind; while
                  // the kind of the Type it moves from is read, they stay until it is said
                  const handleTypeChange = (next: string) => {
                    if (isReadingKind || typeMovedFrom !== null) {
                      if (typeMovedFrom === null) setTypeMovedFrom(value);
                    } else {
                      form.setValue(
                        CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS,
                        keepFeedResourceFilters(resourceFilters, toOptionTypes(value), toOptionTypes(next), typesKind),
                        { shouldValidate: true, shouldDirty: true },
                      );
                    }
                    field.onChange(next);
                  };
                  return (
                    <Select
                      value={value}
                      onValueChange={handleTypeChange}
                      disabled={loading}
                      data-testid="resource-type-select"
                    >
                      <SelectTrigger
                        aria-label={ui('type')}
                        className="w-full sm:w-fit"
                        data-cy="custom-feed-resource-type-select"
                      >
                        <SelectValue placeholder={ui('selectAType')} />
                      </SelectTrigger>

                      <SelectContent data-cy="custom-feed-select-options">
                        <SelectItem value={CUSTOM_FEED_RESOURCE_TYPES_ALL} data-cy="custom-feed-select-option">
                          <LayoutGrid /> {ui('allTypes')}
                        </SelectItem>
                        {isOther && (
                          <SelectItem value={value} data-cy="custom-feed-select-option">
                            <Shapes /> {getResourceTypesLabel(value.split(','), { kinds: kindText, typeWords })}
                          </SelectItem>
                        )}
                        {resourceTypeOptions.map((option) => {
                          // Its kind's icon, as the Kind filter shows it
                          const Icon = Object.hasOwn(KIND_ICONS, option.kindId) ? KIND_ICONS[option.kindId] : Shapes;
                          // A sub-kind names its kind after its label, for screen readers only
                          const label = option.isSubKind
                            ? ui.rich('labelInKind', {
                                label: option.label,
                                kind: option.kind,
                                hidden: (chunks) => <span className="sr-only">{chunks}</span>,
                              })
                            : option.label;
                          return (
                            <SelectItem
                              key={option.value}
                              value={option.value}
                              className={option.isSubKind ? 'pl-6' : undefined}
                              data-cy="custom-feed-select-option"
                            >
                              <Icon /> {label}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  );
                }}
              />
            </Container>
          )}

          {hasIndexFilters && resourceFilters && (
            // The saved search filters, one row each as the feed's filter panel has them: pressing one removes it
            <Container overrideDefaults className="flex flex-col gap-y-2" data-testid="resource-filters-section">
              <Label className="text-xs tracking-wide text-muted-foreground uppercase">{ui('filters')}</Label>
              <FilterList data-testid="resource-filter-rows">
                {getFeedResourceFilterRows(
                  resourceFilters,
                  ui,
                  { filters: filterText, kindFilters: kindFilterText },
                  namingFacets,
                  isNamingHosts,
                ).map((row) => (
                  <RemovableRow
                    key={row.name}
                    icon={row.icon}
                    label={row.label}
                    isLoading={row.isLoading}
                    onRemove={() =>
                      form.setValue(
                        CUSTOM_FEED_FORM_FIELDS.RESOURCE_FILTERS,
                        removeFeedResourceFilter(resourceFilters, row.name),
                        { shouldValidate: true, shouldDirty: true },
                      )
                    }
                    testId={`resource-filter-row-${row.name}`}
                  />
                ))}
              </FilterList>
              {filtersError && (
                <Typography
                  id="custom-feed-resource-filters-error"
                  size="sm"
                  className="font-normal text-destructive"
                  role="alert"
                >
                  {filtersError}
                </Typography>
              )}
            </Container>
          )}
        </Container>

        <Container className="gap-y-2">
          <Label className="text-xs tracking-wide text-muted-foreground uppercase">
            {isResources ? ui('tags') : ui('postTags')}
          </Label>

          <Typography overrideDefaults className="text-base leading-6 font-medium text-secondary-foreground">
            {isResources ? ui('filterByWhatExternalResourcesAreTaggedWith') : ui('filterByWhatPostsAreAbout')}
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

        {!isResources && (isTaggedAsReach || domainTags.length > 0) && (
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

          <Button
            variant="secondary"
            size="lg"
            onClick={handleSaveFeed}
            disabled={loading || !form.formState.isValid || typeMovedFrom !== null}
            className="h-15 w-full"
            data-testid="save-feed-button"
            data-cy="custom-feed-save-btn"
          >
            <Check className="size-4" />
            {ui('saveFeed')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
