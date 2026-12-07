import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { cn } from '@/libs/utils/utils';
import type { ButtonsNavigationProps } from './ButtonsNavigation.types';

export function ButtonsNavigation({
  id,
  className,
  onHandleBackButton,
  onHandleContinueButton,
  backText,
  backIcon: BackIcon = ArrowLeft,
  continueText,
  backButtonDisabled = false,
  continueButtonDisabled = false,
  hiddenBackButton = false,
  hiddenContinueButton = false,
  loadingContinueButton = false,
  backButtonClassName,
  continueButtonClassName,
}: ButtonsNavigationProps) {
  const ui = useTranslations('InterfaceText');
  return (
    <Container className={cn('justify-between gap-3 py-6 md:flex-row lg:gap-6', className)}>
      {!hiddenBackButton && (
        <Button
          id={`${id}-back-btn`}
          size="lg"
          className={cn('rounded-full', backButtonClassName)}
          variant={'outline'}
          onClick={onHandleBackButton}
          disabled={backButtonDisabled}
        >
          <BackIcon className="mr-1.5 h-4 w-4" />
          {backText ?? ui('back')}
        </Button>
      )}
      {!hiddenContinueButton && (
        <Button
          id={`${id}-continue-btn`}
          size="lg"
          className={cn('rounded-full', continueButtonClassName)}
          onClick={onHandleContinueButton}
          disabled={loadingContinueButton || continueButtonDisabled}
        >
          {loadingContinueButton ? (
            <>
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              {continueText ?? ui('continue')}
            </>
          ) : (
            <>
              <ArrowRight className="mr-1.5 h-4 w-4" />
              {continueText ?? ui('continue')}
            </>
          )}
        </Button>
      )}
    </Container>
  );
}
