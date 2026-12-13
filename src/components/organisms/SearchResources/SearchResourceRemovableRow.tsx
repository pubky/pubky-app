'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { FilterItem, FilterItemIcon, FilterItemLabel } from '@/atoms/Filter/Filter';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import type { FilterListItem } from '@/molecules/Filters/Filters.types';

/** A value a section holds, as the panel's own row: pressing it removes the value. */
export function RemovableRow({
  icon,
  label,
  isLoading = false,
  onRemove,
  testId,
}: {
  icon: FilterListItem['icon'];
  label: string;
  /** Its value is being read: a skeleton follows the label (after a comma when the label holds a value). */
  isLoading?: boolean;
  onRemove: () => void;
  testId?: string;
}) {
  const ui = useTranslations('SearchResourceKindFilters');
  return (
    <FilterItem
      isSelected
      // An action, not a toggle
      aria-pressed={undefined}
      aria-label={isLoading ? ui('removeLabelLoading', { label }) : ui('removeLabel', { label })}
      aria-busy={isLoading || undefined}
      onClick={onRemove}
      data-testid={testId}
    >
      <FilterItemIcon icon={icon} />
      <FilterItemLabel className="truncate" title={label}>
        {label}
        {/* More of the list follows: shown, not read (the row is named loading) */}
        {isLoading && !label.endsWith(':') && <span aria-hidden>{','}</span>}
      </FilterItemLabel>
      {isLoading && <Skeleton className="h-4 w-24" data-testid="removable-row-skeleton" />}
      <FilterItemIcon icon={X} className="ml-auto shrink-0" />
    </FilterItem>
  );
}
