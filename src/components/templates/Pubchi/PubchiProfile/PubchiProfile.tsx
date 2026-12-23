'use client';

import { ArrowRight, Brain, Settings, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { APP_ROUTES, SETTINGS_ROUTES } from '@/app/routes';
import { Button } from '@/atoms/Button/Button';
import { Card, CardContent, CardHeader } from '@/atoms/Card/Card';
import { Heading } from '@/atoms/Heading/Heading';
import { Link } from '@/atoms/Link/Link';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { usePubchiBuiltFeeds } from '@/hooks/usePubchiBuiltFeeds/usePubchiBuiltFeeds';
import { usePubchiEnrollment } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment';
import { effectiveTier } from '@/libs/pubchi/effective-tier';
import { localDay } from '@/libs/pubchi/local-day';
import { truncateString } from '@/libs/utils/utils';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { REACH_FILTER_META } from '@/molecules/Filters/FilterReach/FilterReach';
import { ContentLayout } from '@/organisms/ContentLayout/ContentLayout';
import { PubchiCapabilities } from '@/organisms/Pubchi/PubchiCapabilities/PubchiCapabilities';
import { PubchiProfileCard } from '@/organisms/Pubchi/PubchiProfileCard/PubchiProfileCard';
import { pubkyReachToHomeReach } from '@/utils/pubky-app-spec-feed-mappers';
import { PubchiProfileSkeleton } from './PubchiProfile.skeleton';

const PREVIEW_LENGTH = 120;

export function PubchiProfile() {
  const ui = useTranslations('PubchiProfile');
  return (
    <ContentLayout
      showLeftSidebar={false}
      showRightSidebar={false}
      showLeftMobileButton={false}
      showRightMobileButton={false}
      disableWideShellLayout
    >
      <main
        className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6"
        data-surface="pubchi-profile-page"
        data-testid="pubchi-profile-page"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading level={1} size="lg">
              {ui('title')}
            </Heading>
            <Typography size="sm" className="text-muted-foreground">
              {ui('subtitle')}
            </Typography>
          </div>
          <Button asChild variant="secondary">
            <Link href={SETTINGS_ROUTES.PUBCHI} overrideDefaults>
              <Settings aria-hidden="true" /> {ui('settings')}
            </Link>
          </Button>
        </div>
        <PubchiProfileContent />
      </main>
    </ContentLayout>
  );
}

function PubchiProfileContent() {
  const ui = useTranslations('PubchiProfile');
  const {
    pubchi,
    config,
    context,
    contextState,
    devices,
    deviceListingHadFailures,
    needsReapproval,
    loadState,
    retryLoad,
  } = usePubchiEnrollment({ browsers: true });
  const loadError =
    loadState === 'error' ? (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <Typography role="alert">{ui('loadFailed')}</Typography>
          <Button type="button" variant="secondary" onClick={retryLoad}>
            {ui('retry')}
          </Button>
        </CardContent>
      </Card>
    ) : null;

  // The bot is in the store from app start, long before its settings. Until they were read, their defaults are a guess.
  if (loadState !== 'ready' && (!pubchi || !config)) return loadError ?? <PubchiProfileSkeleton />;
  if (!pubchi) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <Typography>{ui('notCreated')}</Typography>
          <Button asChild>
            <Link href={SETTINGS_ROUTES.PUBCHI} overrideDefaults>
              {ui('create')} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const tier = effectiveTier({
    desired: config?.tier ?? 'read-only',
    ceiling: 'assisted',
    sessionCoversPubchi: !needsReapproval,
  });
  const label = (chunks: ReactNode) => <span className="font-semibold">{chunks}</span>;
  const preview = (text: string | undefined) => (text ? truncateString(text, PREVIEW_LENGTH) : ui('notSet'));

  return (
    <>
      {loadError}
      <PubchiProfileCard
        bot={pubchi.bot}
        displayName={pubchi.displayName}
        createdAt={pubchi.createdAt}
        verified={pubchi.verified}
        backupConfirmed={Boolean(pubchi.backupConfirmedAt)}
        tier={tier}
        brainLabel={config ? ui(config.brain.execution === 'self-hosted' ? 'ownEndpoint' : 'hosted') : undefined}
      />
      <Card data-testid="pubchi-brain-card">
        <CardHeader>
          <CardHeading icon={<Brain aria-hidden="true" />}>{ui('brain')}</CardHeading>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          {!context && contextState === 'loading' ? (
            <Skeleton className="h-10 w-full" data-testid="pubchi-brain-loading" />
          ) : !context && contextState === 'error' ? (
            <>
              <Typography size="sm">{ui('textFailed')}</Typography>
              {/* After a failed load the card at the top has the same button. */}
              {loadState === 'ready' ? (
                <Button type="button" variant="secondary" size="sm" onClick={retryLoad}>
                  {ui('retry')}
                </Button>
              ) : null}
            </>
          ) : !context && needsReapproval ? (
            <Typography size="sm">{ui('textNeedsApproval')}</Typography>
          ) : (
            <>
              <Typography size="sm" className="wrap-anywhere">
                {ui.rich('about', { label, text: preview(context?.about) })}
              </Typography>
              <Typography size="sm" className="wrap-anywhere">
                {ui.rich('instructions', { label, text: preview(context?.instructions) })}
              </Typography>
            </>
          )}
          <Button asChild variant="secondary" size="sm">
            <Link href={APP_ROUTES.PUBCHI_BRAIN} overrideDefaults>
              {ui('editBrain')} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>
      <PubchiCapabilities
        tier={tier}
        onSelect={(question, purpose) =>
          PubchiController.openFlyout({ question, source: 'chip', submit: true, purpose })
        }
        onBuildFeed={() => PubchiController.openFeedBuilder()}
      />
      <BuiltFeeds approved={!needsReapproval} />
      <Card data-testid="pubchi-devices">
        <CardHeader>
          <CardHeading icon={<Smartphone aria-hidden="true" />}>{ui('devices')}</CardHeading>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          {loadState === 'loading' ? (
            <Skeleton className="h-5 w-48" data-testid="pubchi-devices-loading" />
          ) : (
            <Typography size="sm">
              {loadState === 'error' || deviceListingHadFailures
                ? ui('browsersFailed')
                : ui('browserCount', { count: devices.length })}
            </Typography>
          )}
          <Button asChild variant="secondary" size="sm">
            <Link href={`${SETTINGS_ROUTES.PUBCHI}#devices`} overrideDefaults>
              {ui('manageDevices')} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardHeading>{ui('settingsTitle')}</CardHeading>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {(['rename', 'tier', 'brain', 'preferences'] as const).map((anchor) => (
            <Button key={anchor} asChild variant="secondary" size="sm">
              <Link href={`${SETTINGS_ROUTES.PUBCHI}#${anchor}`} overrideDefaults>
                {ui(anchor)}
              </Link>
            </Button>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function BuiltFeeds({ approved }: { approved: boolean }) {
  const ui = useTranslations('PubchiProfile');
  const { feeds, failed, reload } = usePubchiBuiltFeeds({ approved });

  return (
    <Card data-testid="pubchi-built-feeds">
      <CardHeader>
        <CardHeading>{ui('feeds')}</CardHeading>
      </CardHeader>
      <CardContent>
        {!approved ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Typography size="sm" className="text-muted-foreground">
              {ui('feedsNeedApproval')}
            </Typography>
            <Button asChild variant="secondary" size="sm">
              <Link href={SETTINGS_ROUTES.PUBCHI} overrideDefaults>
                {ui('approveInSettings')} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ) : failed ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Typography role="alert" size="sm" className="text-muted-foreground">
              {ui('feedsFailed')}
            </Typography>
            <Button type="button" variant="secondary" size="sm" onClick={reload}>
              {ui('retry')}
            </Button>
          </div>
        ) : !feeds ? (
          <Skeleton className="h-10 w-full" data-testid="pubchi-feeds-loading" />
        ) : feeds.length === 0 ? (
          <Typography size="sm" className="text-muted-foreground">
            {ui('noFeeds')}
          </Typography>
        ) : (
          <ul className="flex flex-col gap-3">
            {feeds.map(({ feed, createdAt }) => (
              <li key={feed.id} className="flex flex-wrap items-center justify-between gap-3">
                <BuiltFeedDetails feed={feed} createdAt={createdAt} />
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="secondary" size="sm">
                    <Link
                      href={`${APP_ROUTES.FEED}/${feed.id}`}
                      aria-label={ui('openLabel', { name: feed.name })}
                      overrideDefaults
                    >
                      {ui('open')}
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={ui('editLabel', { name: feed.name })}
                    onClick={() => PubchiController.openFlyout({ question: '', source: 'chip', feedId: feed.id })}
                  >
                    {ui('edit')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function BuiltFeedDetails({ feed, createdAt }: { feed: FeedModelSchema; createdAt: number }) {
  const ui = useTranslations('PubchiProfile');
  const reachText = useTranslations('FilterReach');
  const reach = pubkyReachToHomeReach(feed.reach);
  return (
    <div className="min-w-0 wrap-anywhere">
      <Typography size="sm" className="font-semibold">
        {feed.name}
      </Typography>
      <Typography size="xs" className="text-muted-foreground">
        {ui('feedDetails', {
          tags: feed.tags.length > 0 ? feed.tags.join(', ') : ui('noTags'),
          reach: reach ? reachText(REACH_FILTER_META[reach].labelKey) : ui('otherReach'),
        })}
      </Typography>
      <Typography size="xs" className="text-muted-foreground">
        {ui('created', { date: localDay(createdAt) })}
      </Typography>
    </div>
  );
}

function CardHeading({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <Heading level={2} size="sm" className="flex items-center gap-2">
      {icon}
      {children}
    </Heading>
  );
}
