'use client';
import { useTranslations } from 'next-intl';
import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';

/**
 * TimelineEndMessage
 *
 * Message displayed when user has reached the end of the timeline.
 */
export function TimelineEndMessage() {
  const ui = useTranslations('TimelineEndMessage');
  return (
    <Container className="flex items-center justify-center py-8" data-cy="timeline-end-message">
      <Typography size="md" className="text-muted-foreground">
        {ui('youVeReachedTheEnd')}
      </Typography>
    </Container>
  );
}
