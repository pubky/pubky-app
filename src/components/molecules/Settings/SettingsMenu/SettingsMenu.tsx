'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  FilterHeader,
  FilterItem,
  FilterItemIcon,
  FilterItemLabel,
  FilterList,
  FilterRoot,
} from '@/atoms/Filter/Filter';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { SETTINGS_MENU_ITEMS } from './SettingsMenu.constants';

export function SettingsMenu() {
  const t = useTranslations('SettingsMenu');
  const pathname = usePathname();
  const readsLocal = useReadsLocalIndex();

  return (
    <FilterRoot>
      <FilterHeader title={t('title')} />

      <FilterList>
        {SETTINGS_MENU_ITEMS.filter((item) => !item.localIndexOnly || readsLocal).map((item) => {
          const Icon = item.icon;
          // A page under a section, as Network's missing people, keeps the section selected.
          const isSelected = pathname === item.path || (pathname?.startsWith(`${item.path}/`) ?? false);
          return (
            <Link key={item.id} href={item.path} data-cy={`settings-menu-item-${item.id}`}>
              <FilterItem isSelected={isSelected} onClick={() => {}}>
                <FilterItemIcon icon={Icon} />
                <FilterItemLabel>{t(item.id)}</FilterItemLabel>
              </FilterItem>
            </Link>
          );
        })}
      </FilterList>
    </FilterRoot>
  );
}
