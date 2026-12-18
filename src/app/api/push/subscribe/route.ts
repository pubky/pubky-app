import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/libs/api/route-error-handler';
import { HttpStatusCode } from '@/libs/http/http.types';
import { removePushSubscription, upsertPushSubscription } from '@/libs/push/push.server';
import { subscribeRequestSchema, unsubscribeRequestSchema } from '@/libs/push/push.types';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = subscribeRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid push subscription payload.' }, { status: HttpStatusCode.BAD_REQUEST });
    }

    const subscription = 'subscription' in parsed.data ? parsed.data.subscription : parsed.data;
    const count = upsertPushSubscription(subscription);

    return NextResponse.json({
      subscribed: true,
      endpoint: subscription.endpoint,
      count,
    });
  } catch (error) {
    return handleApiError(error, 'api.push.subscribe.POST');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = unsubscribeRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid push subscription endpoint.' },
        { status: HttpStatusCode.BAD_REQUEST },
      );
    }

    const { removed, count } = removePushSubscription(parsed.data.endpoint);

    return NextResponse.json({
      unsubscribed: true,
      removed,
      count,
    });
  } catch (error) {
    return handleApiError(error, 'api.push.subscribe.DELETE');
  }
}
