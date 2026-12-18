import type { ReactNode } from 'react';
import { NetworkBar } from '../NetworkBar/NetworkBar';

interface NetworkRowProps {
  label: string;
  value: string;
  /** Muted text after the value, such as a limit. */
  detail?: string;
  amount: number;
  max: number;
}

/**
 * One labelled amount with its bar: label, bar, value in a row from md up; label and value above the bar on a phone.
 * Rows sit in `NetworkRows`, whose grid they share so every value lines up.
 */
export function NetworkRow({ label, value, detail, amount, max }: NetworkRowProps) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid items-center gap-y-1.5 md:col-span-3">
      <dt className="order-1 truncate text-sm font-medium text-secondary-foreground">{label}</dt>
      <dd className="order-2 text-right text-sm font-semibold text-foreground tabular-nums md:order-3">
        {value}
        {detail !== undefined && <span className="font-medium text-muted-foreground">{` ${detail}`}</span>}
      </dd>
      <dd className="order-3 col-span-2 md:order-2 md:col-span-1">
        <NetworkBar value={amount} max={max} />
      </dd>
    </div>
  );
}

/** The grid `NetworkRow`s share: label, bar and value columns from md up, label and value on a phone. */
export function NetworkRows({ children, 'data-testid': testId }: { children: ReactNode; 'data-testid'?: string }) {
  return (
    <dl
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-4 md:grid-cols-[11rem_minmax(0,1fr)_auto]"
      data-testid={testId}
    >
      {children}
    </dl>
  );
}
