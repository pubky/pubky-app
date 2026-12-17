import { z } from 'zod';
import { AUTH_ROUTES } from '@/app/routes';
import { getAccountsAuthorizationUrl } from '@/libs/runtime-config/runtime-config';
import { shopSignInReturn } from '@/libs/shop-embed/bridge';

export const ACCOUNTS_REQUEST_KEY = 'pubky-accounts-request';
const LOCAL_ACCOUNT_AUTHORIZATION_URL = 'https://localhost:5173/authorize';

/** A staging launcher can select the local signer, never supply a URL. */
export function getAccountLaunchUrl(search: string): string | undefined {
  const configured = getAccountsAuthorizationUrl();
  if (!configured) return;
  const targets = new URLSearchParams(search).getAll('account');
  if (targets.length === 0) return configured;
  if (targets.length === 1 && targets[0] === 'local') return LOCAL_ACCOUNT_AUTHORIZATION_URL;
}

// The SDK owns the grant and verifies the callback. This tab only remembers which
// sign-in it started and where to return.
const requestSchema = z.object({
  state: z.string().min(1),
  generation: z.string(),
  parentAppUrl: z.string(),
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

function isAllowedSigner(parentAppUrl: string): boolean {
  const configured = getAccountsAuthorizationUrl();
  if (!configured) return false;
  return parentAppUrl === configured || parentAppUrl === LOCAL_ACCOUNT_AUTHORIZATION_URL;
}

/** Return the sign-in this tab may complete on the registered callback URL. */
export function readAccountCallbackRequest({ protocol, pathname, search, hash }: Location, generation: string) {
  if (protocol !== 'https:' || pathname !== AUTH_ROUTES.ACCOUNTS_CALLBACK || search) return null;

  const request = readAccountsRequest();
  if (!request || request.generation !== generation) return null;
  if (!isAllowedSigner(request.parentAppUrl)) return null;

  // A reload has no fragment. The service checks for a matching SDK exchange before resuming it.
  if (hash && new URLSearchParams(hash.slice(1)).get('state') !== request.state) return null;
  return request;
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
