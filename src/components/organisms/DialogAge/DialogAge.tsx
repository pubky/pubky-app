import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/atoms/Dialog/Dialog';
import { DialogInlineTrigger } from '@/atoms/DialogInlineTrigger/DialogInlineTrigger';
import { Typography } from '@/atoms/Typography/Typography';

export function DialogAge({ children }: { children?: React.ReactNode }) {
  const ui = useTranslations('DialogAge');
  return (
    <Dialog>
      <DialogTrigger asChild>
        <DialogInlineTrigger>{children ?? ui('over18YearsOld')}</DialogInlineTrigger>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl" hiddenTitle={ui('ageMinimum18')}>
        <DialogHeader className="pr-6">
          <DialogTitle>{ui('ageMinimum18')}</DialogTitle>
        </DialogHeader>
        <Container className="h-full overflow-y-auto pr-4">
          <Container className="gap-4">
            <Typography size="sm" className="font-normal text-muted-foreground">
              {ui('youCanOnlyUsePubkyIfYouAre')}
            </Typography>
          </Container>
        </Container>
      </DialogContent>
    </Dialog>
  );
}
