import type { LocksAccessRow } from './LocksEnabledCard.types';

// pubky.app cannot remove these grants itself (that needs a root session), so each button only tells the
// creator where to do it.
export const LOCKS_ACCESS_ROWS: LocksAccessRow[] = [
  {
    id: 'lock-server',
    label: 'lockServerLabel',
    action: 'lockServerAction',
    dialogTitle: 'lockServerDialogTitle',
    dialogText: 'lockServerDialogText',
  },
  {
    id: 'bitkit',
    label: 'bitkitLabel',
    action: 'bitkitAction',
    dialogTitle: 'bitkitDialogTitle',
    // TODO:[Locks] #2984 — design to approve bitkitDialogText and the last sentence of lockServerDialogText.
    dialogText: 'bitkitDialogText',
  },
];
