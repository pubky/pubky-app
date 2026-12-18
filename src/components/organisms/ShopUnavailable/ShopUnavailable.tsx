'use client';

import { Store } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IllustratedEmptyState } from '@/molecules/IllustratedEmptyState/IllustratedEmptyState';
import { ContentLayout } from '@/organisms/ContentLayout/ContentLayout';

export function ShopUnavailable() {
  const ui = useTranslations('ShopUnavailable');
  return (
    <ContentLayout
      showLeftSidebar={false}
      showRightSidebar={false}
      showLeftMobileButton={false}
      showRightMobileButton={false}
    >
      <IllustratedEmptyState
        imageSrc="/images/tagged-empty-state.webp"
        imageAlt=""
        icon={Store}
        title={ui('shopUnavailable')}
        subtitle={ui('shopIsTemporarilyUnavailableItWillReopenAutomatically')}
      />
    </ContentLayout>
  );
}
