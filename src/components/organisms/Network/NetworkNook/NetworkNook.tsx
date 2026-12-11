'use client';

import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';
import { copyToClipboard } from '@/libs/utils/utils';
import { AuthQrCopyButton } from '@/molecules/AuthQrCopyButton/AuthQrCopyButton';
import { useNook } from '../useNook';

const ABOUT =
  'A Nook keeps your saved copy up to date while your devices are away, so a new device starts from your feed as it is now.';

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
  const { state, connect } = useNook();

  switch (state.kind) {
    case 'checking':
      return <Note>{'Checking your saved copy.'}</Note>;
    case 'on':
      return (
        <div className="flex flex-col gap-2" data-testid="network-nook" data-nook-state="on">
          <Typography as="p" size="md" className="font-semibold text-foreground">
            {'Nook on'}
          </Typography>
          <Note>{`${state.writer} keeps your saved copy. A new device starts from it without reading your network.`}</Note>
        </div>
      );
    case 'approve':
    case 'lapsed':
      return (
        <div className="flex flex-col items-start gap-4" data-testid="network-nook" data-nook-state={state.kind}>
          <Note>
            {state.kind === 'approve'
              ? 'Scan the code with Pubky Ring, or open the link on this phone, and approve. This section turns to “Nook on” once the Nook has saved your copy, usually within a minute.'
              : 'The link was not approved in time. Tap the code for a new one.'}
          </Note>
          <AuthQrCopyButton
            url={state.url}
            isLoading={false}
            isExpired={state.kind === 'lapsed'}
            onCopy={() => copyToClipboard({ text: state.url })}
            onReload={connect}
            reloadAriaLabel={'Get a new Nook link'}
          />
          {state.kind === 'approve' && (
            <a href={state.url} className="text-sm font-semibold text-brand underline" data-testid="network-nook-link">
              {'Open in Pubky Ring'}
            </a>
          )}
        </div>
      );
    default:
      return (
        <div className="flex flex-col items-start gap-4" data-testid="network-nook" data-nook-state={state.kind}>
          <Note>
            {state.kind === 'busy'
              ? 'The Nook has too many people waiting to approve. Try again in a few minutes.'
              : state.kind === 'unavailable'
                ? 'The Nook did not answer. Try again.'
                : ABOUT}
          </Note>
          <Button
            variant="secondary"
            size="sm"
            onClick={connect}
            disabled={state.kind === 'starting'}
            data-testid="network-nook-connect"
          >
            {state.kind === 'off' || state.kind === 'starting' ? 'Connect a Nook' : 'Try again'}
          </Button>
        </div>
      );
  }
}
