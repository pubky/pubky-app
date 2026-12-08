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
    // TODO:[Locks] #2984 — open with design: "Unlink pubky" does not stop Locks payments, and only a pubky imported
    // from Pubky Ring has that button (a pubky created in Bitkit shows "Delete Profile").
    dialogText: 'bitkitDialogText',
  },
];
