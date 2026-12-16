'use client';

import { ShieldAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { parseUri } from 'pubky-social-specs';
import type { ReactNode } from 'react';
import { POST_ROUTES } from '@/app/routes';
import { Card, CardContent } from '@/atoms/Card/Card';
import { Link } from '@/atoms/Link/Link';
import { Typography } from '@/atoms/Typography/Typography';
import { COMPLAINT_EMAIL } from '@/config/moderation';
import type { TModerationDecision } from '@/services/moderation-decision/moderation-decision.types';

type AutomationKey =
  | 'detectedAndDecided'
  | 'detectedOnly'
  | 'decidedOnlyOwnInitiative'
  | 'decidedOnlyNotice'
  | 'noneOwnInitiative'
  | 'noneNotice';

/**
 * How the decision was taken. The basis line already says whether a report started it, so a decision on a report
 * never claims that a person found the content.
 */
function automationKey(
  decision: Pick<TModerationDecision, 'automatedDetection' | 'automatedDecision' | 'basis'>,
): AutomationKey {
  const found = decision.basis === 'own_initiative';
  if (decision.automatedDetection && decision.automatedDecision) return 'detectedAndDecided';
  if (decision.automatedDetection) return 'detectedOnly';
  if (decision.automatedDecision) return found ? 'decidedOnlyOwnInitiative' : 'decidedOnlyNotice';
  return found ? 'noneOwnInitiative' : 'noneNotice';
}

/** The appeal email, with the decision's reference in the subject when it is known. */
export function moderationAppealHref(reference: string | null): string {
  const trimmed = reference?.trim() ?? '';
  const subject = trimmed === '' ? 'Appeal' : `Appeal ${trimmed}`;
  return `mailto:${COMPLAINT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/** Where a restricted social v1 public post can be opened, or null for anything else. */
function restrictedPostHref(decision: TModerationDecision): string | null {
  if (decision.restriction !== 'content_visibility_restricted' || decision.targetUri === null) return null;
  let parsed: ReturnType<typeof parseUri>;
  try {
    parsed = parseUri(decision.targetUri);
  } catch {
    return null;
  }
  return parsed.kind === 'post' && parsed.root === 'public' ? `${POST_ROUTES.POST}/${parsed.owner}/${parsed.id}` : null;
}

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Typography as="h3" size="sm" className="font-semibold">
        {label}
      </Typography>
      {children}
    </div>
  );
}

function Body({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <Typography as="p" size="sm" className="break-words whitespace-pre-line text-muted-foreground" data-testid={testId}>
      {children}
    </Typography>
  );
}

function AppealLink({ reference, label }: { reference: string | null; label: string }) {
  return (
    <a
      href={moderationAppealHref(reference)}
      className="cursor-pointer text-sm text-brand transition-colors hover:text-brand/80"
      data-testid="moderation-decision-appeal"
    >
      {label}
    </a>
  );
}

/**
 * The statement of reasons for something moderation restricted (EU Digital Services Act Art. 17(3)): what was
 * done, where and for how long, when, why and on what facts, whether automated means were used, and how to
 * contest it. `decision` is null when the service sent a statement this build cannot read; the card then still
 * points to the appeal route.
 */
export function ModerationDecisionCard({ decision }: { decision: TModerationDecision | null }) {
  const ui = useTranslations('ModerationDecision');
  const locale = useLocale();

  return (
    /* `sentry-block` keeps the appeal UUID, post path, target URI, and timestamp attributes out of Sentry Replay. */
    <Card className="sentry-block gap-0 rounded-md p-0" data-testid="moderation-decision-card">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-4">
          <div className="rounded-full bg-yellow-500/15 p-3 text-yellow-500">
            <ShieldAlert className="size-5" />
          </div>
          <Typography as="h2" className="font-semibold">
            {ui('heading')}
          </Typography>
          {decision ? (
            <time dateTime={decision.decidedAt} className="ml-auto text-xs text-muted-foreground">
              {formatDateTime(decision.decidedAt, locale)}
            </time>
          ) : null}
        </div>
        {decision ? <DecisionDetails decision={decision} /> : <UnreadableDetails />}
      </CardContent>
    </Card>
  );
}

function UnreadableDetails() {
  const ui = useTranslations('ModerationDecision');

  return (
    <>
      <Body testId="moderation-decision-unreadable">{ui('unreadable', { email: COMPLAINT_EMAIL })}</Body>
      <AppealLink reference={null} label={ui('appealAction')} />
      <Body>{ui('otherRedress')}</Body>
    </>
  );
}

function DecisionDetails({ decision }: { decision: TModerationDecision }) {
  const ui = useTranslations('ModerationDecision');
  const locale = useLocale();
  const postHref = restrictedPostHref(decision);

  return (
    <>
      <Section label={ui('whatLabel')}>
        <Body testId="moderation-decision-restriction">{ui(decision.restriction)}</Body>
        {postHref ? (
          <Link href={postHref} className="text-sm">
            {ui('viewPost')}
          </Link>
        ) : decision.targetUri ? (
          <Typography
            as="p"
            size="sm"
            className="break-all text-muted-foreground"
            data-testid="moderation-decision-target"
          >
            {decision.targetUri}
          </Typography>
        ) : null}
      </Section>
      <Section label={ui('scopeLabel')}>
        <Body>{decision.territorialScope}</Body>
      </Section>
      <Section label={ui('durationLabel')}>
        <Body testId="moderation-decision-duration">
          {decision.endsAt ? ui('until', { date: formatDateTime(decision.endsAt, locale) }) : ui('untilLifted')}
        </Body>
      </Section>
      <Section label={ui('groundLabel')}>
        <Body testId="moderation-decision-ground">{ui(decision.ground, { reference: decision.groundReference })}</Body>
        <Body>{decision.explanation}</Body>
      </Section>
      <Section label={ui('factsLabel')}>
        <Body testId="moderation-decision-basis">{ui(decision.basis)}</Body>
        <Body>{decision.facts}</Body>
      </Section>
      <Section label={ui('automationLabel')}>
        <Body testId="moderation-decision-automation">{ui(automationKey(decision))}</Body>
        {decision.automatedMeans ? <Body>{decision.automatedMeans}</Body> : null}
      </Section>
      <Section label={ui('redressLabel')}>
        <Body>{ui('appeal', { email: COMPLAINT_EMAIL })}</Body>
        <AppealLink reference={decision.id} label={ui('appealAction')} />
        <Body>{ui('otherRedress')}</Body>
      </Section>
      <Section label={ui('referenceLabel')}>
        <Body testId="moderation-decision-reference">{decision.id}</Body>
      </Section>
    </>
  );
}
