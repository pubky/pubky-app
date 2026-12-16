import { z } from 'zod';
import { shopSignInReturn } from '@/libs/shop-embed/bridge';

export const ACCOUNTS_REQUEST_KEY = 'pubky-accounts-request';

// The SDK owns the grant and verifies the callback. This tab only remembers which
// sign-in it started and where to return.
const requestSchema = z.object({
  state: z.string().min(1),
  generation: z.string(),
  returnTo: z.string().nullable(),
  promptLogin: z.boolean().optional(),
});

export function readAccountsRequest() {
  try {
    return requestSchema.parse(JSON.parse(sessionStorage.getItem(ACCOUNTS_REQUEST_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

export function clearAccountsRequest(): void {
  try {
    sessionStorage.removeItem(ACCOUNTS_REQUEST_KEY);
  } catch {
    // The SDK already settled the request.
  }
}

export function accountsSignInSearch(returnTo = readAccountsRequest()?.returnTo): string {
  if (!returnTo) return '';
  const search = new URLSearchParams({ returnTo }).toString();
  return shopSignInReturn(search) ? search : '';
}
