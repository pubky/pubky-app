import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/libs/api/route-error-handler';
import { HttpStatusCode } from '@/libs/http/http.types';
import {
  buildPushNotificationPayload,
  clampDelaySeconds,
  dispatchPushNotifications,
  getPushSubscription,
  getVapidConfig,
  listPushSubscriptions,
  schedulePushNotifications,
} from '@/libs/push/push.server';
import { type StoredPushSubscription, testPushRequestSchema } from '@/libs/push/push.types';

export const runtime = 'nodejs';

function resolveTargets(options: {
  subscription?: StoredPushSubscription;
  endpoint?: string;
}): StoredPushSubscription[] {
  if (options.subscription) {
    return [options.subscription];
  }
  if (options.endpoint) {
    const match = getPushSubscription(options.endpoint);
    return match ? [match] : [];
  }
  return listPushSubscriptions();
}

export async function POST(request: NextRequest) {
  try {
    const rawText = await request.text();
    let rawBody: unknown = {};

    if (rawText.trim().length > 0) {
      try {
        rawBody = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: HttpStatusCode.BAD_REQUEST });
      }
    }

    const parsed = testPushRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid test push request payload.' }, { status: HttpStatusCode.BAD_REQUEST });
    }

    const targets = resolveTargets(parsed.data);
    if (targets.length === 0) {
      return NextResponse.json(
        { error: 'No push subscriptions registered on this server. Enable browser push notifications first.' },
        { status: HttpStatusCode.NOT_FOUND },
      );
    }

    const vapid = getVapidConfig();
    const delaySeconds = clampDelaySeconds(parsed.data.delaySeconds);
    const payload = buildPushNotificationPayload({
      title: parsed.data.title,
      body: parsed.data.body,
      url: parsed.data.url,
      tag: parsed.data.tag,
      delaySeconds,
    });

    if (delaySeconds > 0) {
      schedulePushNotifications(targets, payload, vapid, delaySeconds);
      return NextResponse.json(
        {
          scheduled: true,
          delaySeconds,
          targets: targets.length,
        },
        { status: 202 },
      );
    }

    const summary = await dispatchPushNotifications(targets, payload, vapid);
    return NextResponse.json({
      scheduled: false,
      delaySeconds: 0,
      ...summary,
    });
  } catch (error) {
    return handleApiError(error, 'api.push.test.POST');
  }
}
