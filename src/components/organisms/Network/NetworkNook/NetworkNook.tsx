'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';
import { copyToClipboard } from '@/libs/utils/utils';
import { AuthQrCopyButton } from '@/molecules/AuthQrCopyButton/AuthQrCopyButton';
import { useNook } from '../useNook';

function Note({ children }: { children: string }) {
  return (
    <Typography as="p" size="sm" className="text-secondary-foreground">
      {children}
    </Typography>
  );
}

/**
 * Settings > Network > Nook: enrolls the signed-in user in the deploy's Nook. The Nook answers a `pubkyauth://` link,
 * shown as a QR to scan and a link to open in Pubky Ring on this phone; once the user approves, the Nook reads their
 * network and folds their saved copy, and its writer in `hot` turns the section to "Nook on".
 */
export function NetworkNook() {
  const t = useTranslations('NetworkNook');
  const { state, connect } = useNook();

  switch (state.kind) {
    case 'checking':
      return <Note>{t('checking')}</Note>;
    case 'on':
      return (
        <div className="flex flex-col gap-2" data-testid="network-nook" data-nook-state="on">
          <Typography as="p" size="md" className="font-semibold text-foreground">
            {t('on')}
          </Typography>
          <Note>{t('keeps', { writer: state.writer })}</Note>
        </div>
      );
    case 'approve':
    case 'lapsed':
      return (
        <div className="flex flex-col items-start gap-4" data-testid="network-nook" data-nook-state={state.kind}>
          <Note>{state.kind === 'approve' ? t('approve') : t('lapsed')}</Note>
          <AuthQrCopyButton
            url={state.url}
            isLoading={false}
            isExpired={state.kind === 'lapsed'}
            onCopy={() => copyToClipboard({ text: state.url })}
            onReload={connect}
            reloadAriaLabel={t('reload')}
          />
          {state.kind === 'approve' && (
            <a href={state.url} className="text-sm font-semibold text-brand underline" data-testid="network-nook-link">
              {t('openInRing')}
            </a>
          )}
        </div>
      );
    default:
      return (
        <div className="flex flex-col items-start gap-4" data-testid="network-nook" data-nook-state={state.kind}>
          <Note>
            {state.kind === 'busy' ? t('busy') : state.kind === 'unavailable' ? t('unavailable') : t('about')}
          </Note>
          <Button
            variant="secondary"
            size="sm"
            onClick={connect}
            disabled={state.kind === 'starting'}
            data-testid="network-nook-connect"
          >
            {state.kind === 'off' || state.kind === 'starting' ? t('connect') : t('tryAgain')}
          </Button>
        </div>
      );
  }
}
