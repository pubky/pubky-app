/** Public Pubchi documents that other files write or read. The service reads the same addresses. */

const PUBLIC_DIRECTORY = '/pub/app.pubchi/v1/';

export function botUri(owner: string): string {
  return `pubky://${owner}${PUBLIC_DIRECTORY}bot.json`;
}

export function ownerBindingsUri(owner: string): string {
  return `pubky://${owner}${PUBLIC_DIRECTORY}bots/`;
}

export function ownerBindingUri(owner: string, bot: string): string {
  return `${ownerBindingsUri(owner)}${bot}.json`;
}
