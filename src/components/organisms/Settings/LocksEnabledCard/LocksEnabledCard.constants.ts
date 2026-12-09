import { Link2Off, X } from 'lucide-react';
import type { LocksAccessRow } from './LocksEnabledCard.types';

// pubky.app cannot remove these grants itself (that needs a root session), so each button only tells the
// creator where to do it.
export const LOCKS_ACCESS_ROWS: LocksAccessRow[] = [
  {
    id: 'lock-server',
    icon: X,
    label: 'lockServerLabel',
    action: 'lockServerAction',
    dialogTitle: 'lockServerDialogTitle',
    dialogText: 'lockServerDialogText',
  },
  {
    id: 'bitkit',
    icon: Link2Off,
    label: 'bitkitLabel',
    action: 'bitkitAction',
    dialogTitle: 'bitkitDialogTitle',
    // TODO:[Locks] confirm with the Bitkit team that payments made after 'Unlink pubky' or
    // 'Delete Profile' still reach the creator's wallet.
    dialogText: 'bitkitDialogText',
  },
];
