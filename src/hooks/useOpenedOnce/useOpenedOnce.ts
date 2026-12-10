'use client';

import { useState } from 'react';

/**
 * True from the first render where `open` is true, and after that for good.
 *
 * A dialog rendered only once this is true costs nothing until it is opened, which matters for the several dialogs
 * every feed card owns. Staying true after it closes keeps it mounted, so its close animation still plays.
 */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}
