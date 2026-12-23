'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';

/** The panel announces the state itself, so the counter here stays quiet for screen readers. */
export function PubchiAnswerSkeleton({
  status,
  waitingSince,
  onCancel,
}: {
  status: string;
  waitingSince: number | undefined;
  onCancel: () => void;
}) {
  const ui = useTranslations('PubchiPanel');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  // The wait can begin a moment after this appears.
  const elapsedMs = Math.max(0, now - (waitingSince ?? now));
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="pubchi-answer-loading">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <div className="flex items-center justify-between gap-2">
        <Typography size="xs" className="text-muted-foreground">
          {status} {ui('elapsed', { seconds: Math.floor(elapsedMs / 1000) })}
        </Typography>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {ui('cancelRequest')}
        </Button>
      </div>
    </div>
  );
}
