import type { ContinueWithPassportProps } from '@/molecules/ContinueWithPassport/ContinueWithPassport.types';

export type PassportMethodCardProps = Pick<ContinueWithPassportProps, 'onContinue' | 'isPending' | 'disabled'> & {
  className?: string;
};
