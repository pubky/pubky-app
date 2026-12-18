import { useTranslations } from 'next-intl';
import { Badge } from '@/atoms/Badge/Badge';
import { Container } from '@/atoms/Container/Container';
import { Input } from '@/atoms/Input/Input';
import { cn } from '@/libs/utils/utils';
import type { WordSlotProps } from './WordSlot.types';

export const WordSlot = (props: WordSlotProps) => {
  const ui = useTranslations('WordSlot');
  const { index, word, isCorrect, isError, onClear } = props;
  const canClear = word !== '';

  const containerClasses = cn(
    'relative flex-row overflow-hidden rounded-md border border-dashed px-3 py-3 sm:px-5 sm:py-4',
    'inline-flex w-full items-center transition-colors',
    'bg-background/20',
    canClear && 'cursor-pointer',
    isCorrect && 'border-brand hover:bg-brand/10',
    isError && 'border-destructive hover:bg-destructive/20',
    !isCorrect && !isError && 'border-input hover:bg-secondary/80',
  );

  const badgeClasses = cn(
    'absolute top-1/2 left-3 z-10 h-5 min-w-5 flex-shrink-0 -translate-y-1/2 rounded-full px-1 sm:left-5',
    !isCorrect && !isError && 'border border-transparent bg-secondary text-secondary-foreground',
    isCorrect && 'border border-transparent bg-brand text-brand-foreground',
    isError && 'border border-transparent bg-destructive text-destructive-foreground',
  );

  const inputColor = cn(
    'min-w-0 flex-1 flex-row !border-none !bg-transparent !px-0 !pr-2 !pl-9 text-base leading-[24px] font-medium sm:!pr-5 sm:!pl-[52px]',
    !isCorrect && !isError && word === '' && 'text-muted-foreground',
    isCorrect && '!text-brand',
    isError && '!text-destructive',
  );

  const title = canClear ? ui('clickToRemoveThisWord') : '';

  const handleClick = () => {
    if (canClear) onClear(index);
  };

  return (
    <Container className="relative">
      <Container className={containerClasses} onClick={handleClick} title={title}>
        <Badge variant="outline" className={badgeClasses}>
          {index + 1}
        </Badge>
        <Input
          value={word}
          placeholder={ui('word')}
          className={inputColor}
          readOnly
          onClick={(e) => {
            e.stopPropagation();
            if (canClear) onClear(index);
          }}
        />
      </Container>
    </Container>
  );
};
