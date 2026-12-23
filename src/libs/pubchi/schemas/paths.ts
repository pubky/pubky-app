/** Public Pubchi documents that other files write or read. The service reads the same addresses. */

import { PUBCHI_HOMESERVER_DIRECTORY } from '@/libs/pubchi/capabilities';

export function botUri(owner: string): string {
  return `pubky://${owner}${PUBCHI_HOMESERVER_DIRECTORY}bot.json`;
}

export function ownerBindingsUri(owner: string): string {
  return `pubky://${owner}${PUBCHI_HOMESERVER_DIRECTORY}bots/`;
}

export function ownerBindingUri(owner: string, bot: string): string {
  return `${ownerBindingsUri(owner)}${bot}.json`;
}
