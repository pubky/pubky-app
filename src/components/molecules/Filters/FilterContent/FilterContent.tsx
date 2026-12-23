'use client';

import * as React from 'react';
import { CirclePlay, Download, Globe, Image, Layers, Library, Link, Lock, Newspaper, StickyNote } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CONTENT, type ContentType } from '@/stores/home/home.types';
import { FilterRadioGroup } from '../FilterRadioGroup/FilterRadioGroup';
import { BaseFilterProps } from '../Filters.types';

interface FilterContentProps extends BaseFilterProps<ContentType> {
  disabledTabs?: ContentType[];
}
export function FilterContent({
  selectedTab,
  defaultSelectedTab = CONTENT.ALL,
  onTabChange,
  disabled,
  disabledTabs = [],
}: FilterContentProps) {
  const ui = useTranslations('FilterContent');
  const disabledSet = React.useMemo(() => new Set(disabledTabs), [disabledTabs]);
  const isDisabled = React.useCallback(
    (contentType: ContentType) => {
      return disabled || disabledSet.has(contentType) ? true : undefined;
    },
    [disabled, disabledSet],
  );
  const items = React.useMemo(
    () => [
      {
        key: CONTENT.ALL,
        label: ui('all'),
        icon: Layers,
        disabled: isDisabled(CONTENT.ALL),
        dataCy: 'all-content-toggle',
      },
      {
        key: CONTENT.SHORT,
        label: ui('posts'),
        icon: StickyNote,
        disabled: isDisabled(CONTENT.SHORT),
        dataCy: 'posts-content-toggle',
      },
      {
        key: CONTENT.LONG,
        label: ui('articles'),
        icon: Newspaper,
        disabled: isDisabled(CONTENT.LONG),
        dataCy: 'articles-content-toggle',
      },
      {
        key: CONTENT.COLLECTIONS,
        label: ui('collections'),
        icon: Library,
        disabled: isDisabled(CONTENT.COLLECTIONS),
        dataCy: 'collections-content-toggle',
      },
      {
        key: CONTENT.IMAGES,
        label: ui('images'),
        icon: Image,
        disabled: isDisabled(CONTENT.IMAGES),
        dataCy: 'images-content-toggle',
      },
      {
        key: CONTENT.VIDEOS,
        label: ui('videos'),
        icon: CirclePlay,
        disabled: isDisabled(CONTENT.VIDEOS),
        dataCy: 'videos-content-toggle',
      },
      {
        key: CONTENT.LINKS,
        label: ui('links'),
        icon: Link,
        disabled: isDisabled(CONTENT.LINKS),
        dataCy: 'links-content-toggle',
      },
      {
        key: CONTENT.RESOURCES,
        label: ui('externalResources'),
        icon: Globe,
        disabled: isDisabled(CONTENT.RESOURCES),
        dataCy: 'resources-content-toggle',
      },
      {
        key: CONTENT.FILES,
        label: ui('files'),
        icon: Download,
        disabled: isDisabled(CONTENT.FILES),
        dataCy: 'files-content-toggle',
      },
      {
        key: CONTENT.LOCKS,
        label: ui('locks'),
        icon: Lock,
        disabled: isDisabled(CONTENT.LOCKS),
        dataCy: 'locks-content-toggle',
      },
    ],
    [isDisabled, ui],
  );
  return (
    <FilterRadioGroup
      title={ui('content')}
      items={items}
      selectedValue={selectedTab}
      defaultValue={defaultSelectedTab}
      onChange={onTabChange}
      dataCy="filter-content-radiogroup"
    />
  );
}
