import { CircleHelp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Heading } from '@/atoms/Heading/Heading';
import { Popover, PopoverContent, PopoverTrigger } from '@/atoms/Popover/Popover';
import { Typography } from '@/atoms/Typography/Typography';
import { cn } from '@/libs/utils/utils';
import { SOCIAL_GRAPH_STATUS_META, SOCIAL_GRAPH_STATUS_ORDER } from '../SocialGraphBadge/SocialGraphBadge.constants';

/**
 * PopoverSocialGraph
 *
 * Help popover explaining the social graph status badge. Opens on click (and Enter/Space):
 * the Popover atom's hover mode blurs its trigger on focus, which would make this
 * icon-only button unreachable by keyboard.
 */
export function PopoverSocialGraph({ className }: { className?: string }) {
  const statusText = useTranslations('SocialGraphBadge');
  const ui = useTranslations('PopoverSocialGraph');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={ui('aboutSocialGraphStatus')}
          data-cy="social-graph-help-btn"
          className={cn('size-8 hover:bg-foreground/10', className)}
        >
          <CircleHelp className="size-4 text-foreground" data-testid="circle-help-icon" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[327px] p-6">
        <Container className="gap-4">
          <Heading level={4} size="sm" className="text-popover-foreground">
            {ui('socialGraphStatus')}
          </Heading>
          <Typography size="sm" className="text-muted-foreground">
            {ui('showsHowEstablishedAnAccountIsInPubky')}
          </Typography>
          <ul className="list-inside list-disc text-sm font-medium text-muted-foreground">
            {SOCIAL_GRAPH_STATUS_ORDER.map((status) => (
              <li key={status}>
                {ui.rich('statusDetail', {
                  label: statusText(SOCIAL_GRAPH_STATUS_META[status].label),
                  description: statusText(SOCIAL_GRAPH_STATUS_META[status].description),
                  strong: (chunks) => (
                    <Typography as="strong" size="sm" className="font-semibold text-secondary-foreground">
                      {chunks}
                    </Typography>
                  ),
                })}
              </li>
            ))}
          </ul>
          <Typography as="em" size="sm" className="text-muted-foreground italic">
            {ui('thisIsNotAnEndorsementOrGuaranteeThat')}
          </Typography>
        </Container>
      </PopoverContent>
    </Popover>
  );
}
