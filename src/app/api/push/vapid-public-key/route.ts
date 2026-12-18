import { NextResponse } from 'next/server';
import { handleApiError } from '@/libs/api/route-error-handler';
import { getVapidConfig } from '@/libs/push/push.server';

export const runtime = 'nodejs';

/**
 * Returns the public VAPID key needed by `pushManager.subscribe`.
 * In non-production environments without VAPID_* env vars, an ephemeral keypair
 * is generated once and cached on `globalThis` for zero-config local testing.
 */
export async function GET() {
  try {
    const vapid = getVapidConfig();
    return NextResponse.json(
      {
        publicKey: vapid.publicKey,
        ephemeral: vapid.ephemeral,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  } catch (error) {
    return handleApiError(error, 'api.push.vapid-public-key.GET');
  }
}
