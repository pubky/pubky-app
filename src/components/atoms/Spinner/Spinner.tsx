'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/libs/utils/utils';
import { Container } from '../Container/Container';

export interface SpinnerProps extends React.ComponentProps<typeof Container> {
  size?: 'sm' | 'md' | 'lg';
}

const sizeClasses = {
  sm: 'h-4 w-4',
  md: 'h-8 w-8',
  lg: 'h-12 w-12',
};

export const Spinner = React.forwardRef<HTMLDivElement, SpinnerProps>(
  ({ className, size = 'md', overrideDefaults = true, ...props }, ref) => {
    const commonText = useTranslations('InterfaceText');
    return (
      <Container
        ref={ref}
        overrideDefaults={overrideDefaults}
        className={cn('animate-spin rounded-full border-b-2 border-brand', sizeClasses[size], className)}
        data-testid="spinner"
        role="status"
        aria-label={commonText('loading')}
        {...props}
      />
    );
  },
);

Spinner.displayName = 'Spinner';
