import type { MouseEvent } from 'react';

/**
 * A plain click on a link to the page that is already open. The panel and the feed builder close on a route change,
 * and this is the one link that causes none, so without this check it would look dead.
 */
export function isSamePageLinkClick(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  return link !== null && link.origin === window.location.origin && link.pathname === window.location.pathname;
}
