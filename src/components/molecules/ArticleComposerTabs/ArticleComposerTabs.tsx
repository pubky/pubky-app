'use client';

import { Eye, Image as ImageIcon, type LucideIcon, TextAlignStart, Type } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { TabsList, TabsTrigger } from '@/atoms/Tabs/Tabs';
import { cn } from '@/libs/utils/utils';
import { ARTICLE_COMPOSER_TAB, type ArticleComposerTab } from './ArticleComposerTabs.constants';
import type { ArticleComposerTabsProps } from './ArticleComposerTabs.types';

const TAB_UI: Record<ArticleComposerTab, { label: ArticleComposerTab; Icon: LucideIcon }> = {
  [ARTICLE_COMPOSER_TAB.CONTENT]: { label: 'content', Icon: TextAlignStart },
  [ARTICLE_COMPOSER_TAB.TITLE]: { label: 'title', Icon: Type },
  [ARTICLE_COMPOSER_TAB.HEADER]: { label: 'header', Icon: ImageIcon },
  [ARTICLE_COMPOSER_TAB.PREVIEW]: { label: 'preview', Icon: Eye },
};

const DESKTOP_TABS: readonly ArticleComposerTab[] = [
  ARTICLE_COMPOSER_TAB.CONTENT,
  ARTICLE_COMPOSER_TAB.HEADER,
  ARTICLE_COMPOSER_TAB.PREVIEW,
];

const MOBILE_TABS: readonly ArticleComposerTab[] = [
  ARTICLE_COMPOSER_TAB.CONTENT,
  ARTICLE_COMPOSER_TAB.TITLE,
  ARTICLE_COMPOSER_TAB.HEADER,
  ARTICLE_COMPOSER_TAB.PREVIEW,
];

/**
 * The tab row of the article composer. Renders only the triggers: the `Tabs` root (and the
 * panels) belong to the composer, which owns the active tab.
 */
export function ArticleComposerTabs({ isMobile }: ArticleComposerTabsProps) {
  const ui = useTranslations('ArticleComposerTabs');
  const tabs = isMobile ? MOBILE_TABS : DESKTOP_TABS;

  return (
    <TabsList aria-label={ui('articleSections')} className="cursor-auto" data-testid="article-composer-tabs">
      {tabs.map((tab) => {
        const { label, Icon } = TAB_UI[tab];
        return (
          <TabsTrigger key={tab} value={tab} data-cy={`article-composer-tab-${tab}`}>
            <Icon aria-hidden="true" />
            {/* Phones show the icon alone; the label stays in the tree for assistive tech */}
            <span className={cn(isMobile && 'sr-only')}>{ui(label)}</span>
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}
