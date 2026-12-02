'use client';

import { Container } from '@/atoms/Container/Container';
import { Typography } from '@/atoms/Typography/Typography';
import { LOCAL_INDEX_UNAVAILABLE_TEXT } from '@/config/nexus';

interface TimelineErrorStateProps {
  message: string;
}

/**
 * TimelineErrorState
 *
 * Error shown where a timeline's first load would have rendered posts.
 */
export function TimelineErrorState({ message }: TimelineErrorStateProps) {
  // Expected without a global index, so it reads as a fact, not a failure
  if (message === LOCAL_INDEX_UNAVAILABLE_TEXT) {
    return (
      <Container className="flex items-center justify-center py-8" data-testid="local-index-unavailable">
        <Typography size="sm" className="text-muted-foreground">
          {message}
        </Typography>
      </Container>
    );
  }
  return (
    <Container className="flex items-center justify-center py-8">
      <Typography size="md" className="text-destructive">
        Error: {message}
      </Typography>
    </Container>
  );
}
