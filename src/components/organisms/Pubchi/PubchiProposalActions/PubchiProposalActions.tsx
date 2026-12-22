'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { pubchiErrorCopy } from '@/libs/pubchi/error-copy';

type PubchiProposalAction = 'approve' | 'reject' | 'revert' | 'retry' | 'check-again';

export type PubchiProposalActionsProps = {
  kind: 'draft' | 'tag';
  /** The tag label. It goes into the accessible names, because several rows have the same buttons. */
  tag?: string;
  /** `applied`, `reverted`, … as reported by the application hooks. */
  status: string;
  /** Why the last approval was refused. */
  errorCode?: string;
  canApprove: boolean;
  testId: (part: PubchiProposalAction | 'already-applied' | 'rejected' | 'error') => string;
  onApprove: () => Promise<void>;
  onReject?: () => Promise<void>;
  onRevert: () => Promise<void>;
  onReconcile: () => Promise<void>;
};

const STATUS_KEYS = {
  applied: 'applied',
  superseded: 'superseded',
  rejected: 'rejected',
  reverted: 'reverted',
  failed: 'failed',
  'reconciliation-pending': 'unconfirmed',
} as const;
const BUSY_KEYS = { applying: 'applying', rejecting: 'rejecting', reconciling: 'checking' } as const;

/** Approve, reject and undo one proposal. Undoing stays possible on every permission level. */
export function PubchiProposalActions({
  kind,
  tag = '',
  status,
  errorCode,
  canApprove,
  testId,
  onApprove,
  onReject,
  onRevert,
  onReconcile,
}: PubchiProposalActionsProps) {
  const ui = useTranslations('PubchiProposalActions');
  const errors = useTranslations('PubchiErrors');
  const statusRef = useRef<HTMLDivElement>(null);
  const actedRef = useRef(false);

  const statusKey = STATUS_KEYS[status as keyof typeof STATUS_KEYS];
  const busyKey = BUSY_KEYS[status as keyof typeof BUSY_KEYS];
  const errorCopy = errorCode ? pubchiErrorCopy(errorCode) : undefined;
  const statusText = statusKey ? ui(statusKey, { kind }) : undefined;
  const failureText = errorCopy ? errors(errorCopy.messageKey) : undefined;
  const approvable = canApprove && errorCode !== 'PROPOSAL_EXPIRED' && errorCode !== 'TARGET_CHANGED';

  // The pressed button is gone by now. Moving focus to the result also makes screen readers announce it.
  useEffect(() => {
    if (busyKey || !actedRef.current) return;
    actedRef.current = false;
    statusRef.current?.focus();
  }, [busyKey, failureText, statusText]);

  const actionButton = (action: PubchiProposalAction, run: () => Promise<void>, primary = false) => (
    <Button
      type="button"
      size="sm"
      variant={primary ? 'default' : 'secondary'}
      data-testid={testId(action)}
      aria-label={ui(`${action}Label`, { kind, tag })}
      onClick={() => {
        actedRef.current = true;
        void run();
      }}
    >
      {ui(action)}
    </Button>
  );

  const open = !statusKey && !busyKey;
  return (
    <div className="flex flex-col items-start gap-2">
      {statusText || failureText ? (
        <div ref={statusRef} tabIndex={-1} className="flex flex-col items-start gap-1 outline-none">
          {/* A draft can be published and still miss its tags, so both lines can appear. */}
          {statusText && !(failureText && status === 'failed') ? (
            <Typography
              size="sm"
              data-testid={
                status === 'superseded'
                  ? testId('already-applied')
                  : status === 'rejected'
                    ? testId('rejected')
                    : undefined
              }
            >
              {statusText}
            </Typography>
          ) : null}
          {failureText ? (
            <Typography size="sm" data-testid={testId('error')} className="text-destructive">
              {failureText}
            </Typography>
          ) : null}
          {errorCopy?.settingsLink ? (
            <Link href={errorCopy.settingsLink} className="underline">
              {ui('openSettings')}
            </Link>
          ) : null}
          {errorCopy?.supportCode ? (
            <Typography size="xs" className="text-muted-foreground">
              {ui('supportCode', { code: errorCopy.supportCode })}
            </Typography>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {busyKey ? (
          <Button type="button" size="sm" disabled>
            {ui(busyKey, { kind })}
          </Button>
        ) : null}
        {open && approvable ? actionButton('approve', onApprove, true) : null}
        {status === 'failed' && approvable ? actionButton('retry', onApprove, true) : null}
        {onReject && (open || status === 'failed') ? actionButton('reject', onReject) : null}
        {status === 'applied' ? actionButton('revert', onRevert) : null}
        {status === 'reconciliation-pending' ? actionButton('check-again', onReconcile) : null}
      </div>
    </div>
  );
}
