'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { AUTH_ROUTES, ROOT_ROUTES } from '@/app/routes';
import { Card } from '@/atoms/Card/Card';
import { Container } from '@/atoms/Container/Container';
import { Image } from '@/atoms/Image/Image';
import { PageHeader } from '@/atoms/PageHeader/PageHeader';
import { PageSubtitle } from '@/atoms/PageSubtitle/PageSubtitle';
import { Spinner } from '@/atoms/Spinner/Spinner';
import { Typography } from '@/atoms/Typography/Typography';
import { CONTENT_GUTTER_CLASS } from '@/config/layoutClasses';
import { AuthController } from '@/controllers/auth/auth';
import { SocialMigrationController } from '@/controllers/social-migration/social-migration';
import { useBeforeUnloadGuard } from '@/hooks/useBeforeUnloadGuard/useBeforeUnloadGuard';
import { useHasBackupAccount } from '@/hooks/useHasBackupAccount/useHasBackupAccount';
import { isAuthFlowCanceledError } from '@/libs/error/auth-flow-canceled';
import { isWrongEnvironmentHomeserverError } from '@/libs/error/error.utils';
import { Identity } from '@/libs/identity/identity';
import { Logger } from '@/libs/logger/logger';
import { shopSignInReturn } from '@/libs/shop-embed/bridge';
import {
  clearSocialMigrationSignedOutNotice,
  readSocialMigrationSignedOutNotice,
  type SocialMigrationSignedOutNotice,
} from '@/libs/social-migration/signed-out-notice';
import { socialMigrationSkippedTotal } from '@/libs/social-migration/summary';
import { cn } from '@/libs/utils/utils';
import { ButtonsNavigation } from '@/molecules/ButtonsNavigation/ButtonsNavigation';
import { ContentCard } from '@/molecules/Content/Content';
import { PageTitle } from '@/molecules/Page/Page';
import { toast } from '@/molecules/Toaster/toast';
import { AlertBackup } from '@/organisms/AlertBackup/AlertBackup';
import { SocialMigrationProgress } from '@/organisms/SocialMigrationProgress/SocialMigrationProgress';
import { hasAccountState } from '@/stores/auth/auth.selectors';
import { useAuthStore } from '@/stores/auth/auth.store';
import { useOnboardingStore } from '@/stores/onboarding/onboarding.store';
import { useSocialMigrationStore } from '@/stores/socialMigration/socialMigration.store';
import type {
  SocialMigrationReason,
  SocialMigrationReauthReason,
} from '@/stores/socialMigration/socialMigration.types';

// Same bottom-inset rule as the logout page: `.onboarding-nav` supplies the mobile inset.
const NAV_CLASSNAME = 'pb-0 lg:pb-6';

const SIGNED_OUT_COPY: Record<SocialMigrationSignedOutNotice['reason'], string> = {
  'pre-migration-grant': 'signInToUpdate',
  'missing-scopes': 'signInToUpdate',
  'session-expired': 'outExpired',
};

/** While the forced sign-out runs; the same reasons as the explanation that follows it. */
const SIGNING_OUT_COPY: Record<SocialMigrationReauthReason, string> = {
  'pre-migration-grant': 'endingGrant',
  'missing-scopes': 'endingScopes',
  'session-expired': 'endingExpired',
};

const isReauthReason = (reason: SocialMigrationReason | undefined): reason is SocialMigrationReauthReason =>
  reason !== undefined && reason in SIGNING_OUT_COPY;

const BLOCKED_COPY: Record<
  Extract<SocialMigrationReason, 'incomplete' | 'homeserver-unsupported' | 'unexpected'>,
  {
    title: string;
    body: string;
  }
> = {
  incomplete: {
    title: 'unreachable',
    body: 'retryData',
  },
  'homeserver-unsupported': {
    title: 'upgradeServer',
    body: 'upgradeServerBody',
  },
  unexpected: { title: 'unexpected', body: 'retryLater' },
};

/** Bytes as "about N MB" for the quota screen; never under one megabyte, so the number stays readable. */
function describeNeedBytes(needBytes: number | undefined, locale: string): string {
  const megabytes = new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 });
  return megabytes.format(Math.max(1, Math.ceil((needBytes ?? 0) / 100_000) / 10));
}

function Screen({
  title,
  subtitle,
  children,
}: {
  title: React.ReactNode;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <Container size="container">
      <PageHeader>
        <PageTitle size="large">{title}</PageTitle>
        {subtitle && <PageSubtitle>{subtitle}</PageSubtitle>}
      </PageHeader>
      {children}
    </Container>
  );
}

function UpdateCard({ src, children }: { src: string; children?: React.ReactNode }) {
  return (
    <Card className="items-center rounded-md p-6 text-center shadow-none lg:p-12">
      <Image src={src} alt="" width={192} height={192} className="size-32 lg:size-48" />
      {children}
    </Card>
  );
}

type NavigationProps = Omit<React.ComponentProps<typeof ButtonsNavigation>, 'className'>;

function Navigation(props: NavigationProps) {
  return (
    <div className="onboarding-nav mt-auto w-full lg:mt-0">
      <ButtonsNavigation className={NAV_CLASSNAME} {...props} />
    </div>
  );
}

function Waiting({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <Screen title={title} subtitle={subtitle}>
      <ContentCard layout="column">
        <Container className="items-center justify-center gap-4 py-10">
          <Spinner size="lg" />
        </Container>
      </ContentCard>
    </Screen>
  );
}

/**
 * The social v1 migration gate (`/migration`, ADR-0026). Reads the gate's store and the auth
 * store, calls the controllers; never runs the engine itself. A grant from before the gate is
 * signed out here (D2), after the backup prompt when the browser key was never backed up.
 */
export function SocialMigration() {
  const locale = useLocale();
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('SocialMigration');
  const signOutText = useTranslations('useSignOut');
  const router = useRouter();
  const stage = useSocialMigrationStore((state) => state.stage);
  const reason = useSocialMigrationStore((state) => state.reason);
  const phase = useSocialMigrationStore((state) => state.phase);
  const pass = useSocialMigrationStore((state) => state.pass);
  const done = useSocialMigrationStore((state) => state.done);
  const total = useSocialMigrationStore((state) => state.total);
  const attempt = useSocialMigrationStore((state) => state.attempt);
  const resumedFrom = useSocialMigrationStore((state) => state.resumedFrom);
  const needBytes = useSocialMigrationStore((state) => state.needBytes);
  const summary = useSocialMigrationStore((state) => state.summary);
  const authHydrated = useAuthStore((state) => state.hasHydrated);
  const hasAccount = useAuthStore(hasAccountState);
  const isLoggingOut = useAuthStore((state) => state.isLoggingOut);
  const restoreStatus = useAuthStore((state) => state.restoreStatus);
  const currentUserPubky = useAuthStore((state) => state.currentUserPubky);
  const generation = useAuthStore((state) => state.generation);
  const onboardingHydrated = useOnboardingStore((state) => state.hasHydrated);
  const secretKey = useOnboardingStore((state) => state.secretKey);
  const hasBackupAccount = useHasBackupAccount();
  const [notice, setNotice] = useState<SocialMigrationSignedOutNotice | null>(null);
  // Held here, not read from the gate: logout resets the gate store before it can fail.
  const [logoutFailed, setLogoutFailed] = useState(false);
  // The automatic sign-out starts once per auth generation: Strict Mode's second effect run sees the same generation
  // and leaves it alone, while a new session restored into this mounted screen (a sign-in in another tab) that needs
  // reauthentication is signed out in turn. Retry signs out directly.
  const logoutStartedFor = useRef<string | null>(null);

  const isHydrated = authHydrated && onboardingHydrated;
  const isReauth = stage === 'reauth-required';
  // A restore that failed outside a gate (a reload after the grant was lost, or with the homeserver unreachable)
  // leaves the gate store idle, so no run advances this screen: it explains and offers the way out itself.
  const failedRestore =
    stage === 'idle' && (restoreStatus === 'reauth-required' || restoreStatus === 'temporary-error');
  // The sign-out screen names the reason; logout resets the gate store, so the notice carries it from then on.
  const signingOutReason = isReauth && isReauthReason(reason) ? reason : (notice?.reason ?? 'pre-migration-grant');
  // Same rule as /logout: a browser key that may own an account is backed up before the account is signed out.
  const needsBackup = Boolean(
    hasBackupAccount && secretKey && currentUserPubky && Identity.tryZ32FromSecret(secretKey) === currentUserPubky,
  );
  const isRunning = stage === 'running' || stage === 'waiting-for-tab';
  // Until the engine lists something to copy, a first run is only a check: an account migrated elsewhere or an empty
  // tree passes in a moment, so the screen stays neutral; so does a restore the gate has not decided yet. Retries
  // and resumed runs keep the full screen.
  const isChecking =
    (stage === 'running' || (stage === 'idle' && restoreStatus === 'restoring')) &&
    total === 0 &&
    attempt <= 1 &&
    !resumedFrom;

  useBeforeUnloadGuard(isRunning);

  // The notice is tab-scoped storage; read after hydration so the server and the client render the same.
  useEffect(() => {
    setNotice(readSocialMigrationSignedOutNotice());
  }, [stage, hasAccount]);

  const signOutOfGate = () => {
    const onPubchiAccessKept = () => toast({ variant: 'warning', description: signOutText('pubchiAccessKept') });
    void AuthController.logout(onPubchiAccessKept).catch((error: unknown) => {
      if (isAuthFlowCanceledError(error)) return;
      Logger.error('Failed to sign out from the migration gate', { error });
      setLogoutFailed(true);
    });
  };
  const forceSignOut = useEffectEvent(signOutOfGate);

  useEffect(() => {
    if (!isHydrated || !isReauth || !hasAccount || isLoggingOut || needsBackup) return;
    if (logoutStartedFor.current === generation) return;
    logoutStartedFor.current = generation;
    forceSignOut();
  }, [isHydrated, isReauth, hasAccount, isLoggingOut, needsBackup, generation]);

  // The route guard brings a signed-out tab back here while the notice is pending: leaving settles it, as Sign in does.
  // A held account's screen keeps it: the guard sends that tab back here anyway, and its sign-out still owes the reason.
  const onHome = () => {
    clearSocialMigrationSignedOutNotice();
    router.push(ROOT_ROUTES);
  };
  const onHomeHeld = () => router.push(ROOT_ROUTES);
  const onSignOut = () => router.push(AUTH_ROUTES.LOGOUT);
  const onSignIn = () => {
    clearSocialMigrationSignedOutNotice();
    // A Shop sign-in the gate signed out keeps its validated return; the stale `shopReauth` generation stays behind.
    const shopReturn = shopSignInReturn(window.location.search);
    router.push(
      shopReturn ? `${AUTH_ROUTES.SIGN_IN}?${new URLSearchParams({ returnTo: shopReturn })}` : AUTH_ROUTES.SIGN_IN,
    );
  };
  // The gate is idle by now, so the effect above would not run again: the click signs out itself.
  const onRetryLogout = () => {
    setLogoutFailed(false);
    signOutOfGate();
  };
  // The same retry the auth coordinator runs on reconnect. The status is the feedback: `restoring` shows the
  // guard's spinner, a second failure brings this screen back, and the one rejection it can end in (a key linked to
  // another homeserver) flips it to `reauth-required`, which the sign-in explanation above covers, with the same
  // toast the coordinator's own retry shows for it. A focus or online event during the click joins this in-flight
  // restore and may show that static toast a second time; cosmetic, left as is.
  const onRetryRestore = () => {
    void AuthController.restorePersistedSession().catch((error: unknown) => {
      if (isWrongEnvironmentHomeserverError(error))
        toast({
          variant: 'error',
          description: ui('thisKeyIsLinkedToADifferentHomeserver'),
        });
    });
  };

  let content: React.ReactNode;
  if (!isHydrated) {
    content = <Waiting title={productText('yourAccountNeedsAnUpdate')} subtitle={ui('checkingYourAccount')} />;
  } else if (isReauth && hasAccount && !isLoggingOut && needsBackup) {
    // No way out but the backup: the account is held, so a Homepage button would bounce back here, and a sign-out
    // from /logout would only ask for the backup again. Done confirms it and the sign-out follows.
    content = (
      <Container className="gap-6">
        <PageHeader>
          <PageTitle size="large">{ui('backUpYourKeyBeforeContinuing')}</PageTitle>
          <PageSubtitle>{ui('pubkyAppMovedToANewDataFormat')}</PageSubtitle>
        </PageHeader>
        <AlertBackup />
      </Container>
    );
  } else if (hasAccount && logoutFailed && !isLoggingOut && (stage === 'idle' || isReauth)) {
    // The failed logout reset the gate to idle; a run the gate starts after it shows its own screen instead.
    content = (
      <>
        <Screen title={ui('weCouldnTSignYouOutYet')} subtitle={ui('pleaseTryAgainToFinishSigningOutSecurely')} />
        <Navigation
          id="social-migration-logout-error-navigation"
          backText={ui('homepage')}
          continueText={ui('retry')}
          onHandleBackButton={onHomeHeld}
          onHandleContinueButton={onRetryLogout}
        />
      </>
    );
  } else if ((isReauth && hasAccount) || isLoggingOut) {
    content = (
      <Waiting title={productText('yourAccountNeedsAnUpdate')} subtitle={ui(SIGNING_OUT_COPY[signingOutReason])} />
    );
  } else if (!hasAccount || (failedRestore && restoreStatus === 'reauth-required')) {
    // The notice explains a forced sign-out; without one, a lost grant explains itself and a guest gets the default.
    const signInReason = notice?.reason ?? (hasAccount ? undefined : 'pre-migration-grant');
    const needsPermissions = signInReason === 'pre-migration-grant' || signInReason === 'missing-scopes';
    content = (
      <>
        <Screen
          title={
            needsPermissions
              ? ui.rich('updateTitle', { accent: (words) => <span className="text-brand">{words}</span> })
              : productText('yourAccountNeedsAnUpdate')
          }
          subtitle={signInReason ? ui(SIGNED_OUT_COPY[signInReason]) : ui('restore')}
        >
          {needsPermissions && <UpdateCard src="/images/account-update-sign-in.webp" />}
        </Screen>
        <Navigation
          id="social-migration-signed-out-navigation"
          backText={ui(needsPermissions ? 'backToHome' : 'homepage')}
          continueText={ui(needsPermissions ? 'signInAgain' : 'signIn')}
          onHandleBackButton={onHome}
          onHandleContinueButton={onSignIn}
        />
      </>
    );
  } else if (failedRestore) {
    content = (
      <>
        <Screen title={ui('weCouldnTReachYourHomeserver')} subtitle={ui('yourAccountStaysOnThisDeviceCheckYour')} />
        <Navigation
          id="social-migration-restore-error-navigation"
          backText={ui('homepage')}
          continueText={ui('retry')}
          onHandleBackButton={onHome}
          onHandleContinueButton={onRetryRestore}
        />
      </>
    );
  } else if (stage === 'confirm') {
    content = (
      <>
        <Screen
          title={ui.rich('readyTitle', { accent: (words) => <span className="text-brand">{words}</span> })}
          subtitle={ui('transfer')}
        >
          <UpdateCard src="/images/account-update-transfer.webp">
            <Typography size="sm" className="text-muted-foreground">
              {ui('duration')}
              <br />
              {ui('stayConnected')}
            </Typography>
          </UpdateCard>
        </Screen>
        <Navigation
          id="social-migration-confirm-navigation"
          backText={ui('signOut')}
          backIcon={LogOut}
          continueText={ui('startUpdate')}
          onHandleBackButton={onSignOut}
          onHandleContinueButton={() => SocialMigrationController.confirm()}
        />
      </>
    );
  } else if (stage === 'waiting-for-tab') {
    content = (
      <Waiting title={ui('anotherTabIsUpdatingYourAccount')} subtitle={ui('keepThatTabOpenThisPageContinuesWhen')} />
    );
  } else if (stage === 'blocked' && reason === 'quota') {
    content = (
      <>
        <Screen
          title={ui('yourHomeserverIsOutOfSpace')}
          subtitle={ui('aboutValue1MoreIsNeededForYourMedia', { value1: String(describeNeedBytes(needBytes, locale)) })}
        />
        <Navigation
          id="social-migration-blocked-navigation"
          backText={ui('signOut')}
          continueText={ui('retry')}
          onHandleBackButton={onSignOut}
          onHandleContinueButton={() => SocialMigrationController.retry()}
        />
      </>
    );
  } else if (stage === 'blocked') {
    const copy = BLOCKED_COPY[reason === 'incomplete' || reason === 'homeserver-unsupported' ? reason : 'unexpected'];
    content = (
      <>
        <Screen title={ui(copy.title)} subtitle={ui(copy.body)} />
        <Navigation
          id="social-migration-blocked-navigation"
          backText={ui('signOut')}
          continueText={ui('retry')}
          onHandleBackButton={onSignOut}
          onHandleContinueButton={() => SocialMigrationController.retry()}
        />
      </>
    );
  } else if (stage === 'summary' && summary) {
    const skipped = socialMigrationSkippedTotal(summary);
    const { profileImage, profileLinks } = summary.dropped;
    const sentences = [
      skipped > 0 && ui('skipped', { count: skipped }),
      profileImage > 0 && profileLinks > 0
        ? ui('pictureLinks', { count: profileLinks })
        : profileImage > 0
          ? ui('picture')
          : profileLinks > 0 && ui('links', { count: profileLinks }),
    ].filter((sentence): sentence is string => typeof sentence === 'string');
    content = (
      <>
        <Screen title={ui('yourAccountIsUpToDate')} subtitle={sentences.join(' ')} />
        <Navigation
          id="social-migration-summary-navigation"
          hiddenBackButton
          continueText={ui('continue')}
          onHandleContinueButton={() => SocialMigrationController.acknowledge()}
        />
      </>
    );
  } else if (isChecking) {
    content = <Waiting title={ui('checkingYourAccount2')} />;
  } else {
    content = (
      <Screen title={ui('updatingYourAccount')} subtitle={ui('copyingYourPostsTagsFollowsAndMediaTo')}>
        <ContentCard layout="column">
          <SocialMigrationProgress phase={phase} pass={pass} done={done} total={total} resumedFrom={resumedFrom} />
        </ContentCard>
      </Screen>
    );
  }

  return (
    <Container
      size="container"
      className={cn('h-screen-without-page-header-auth-pages gap-0', CONTENT_GUTTER_CLASS)}
      data-testid="social-migration"
    >
      {content}
    </Container>
  );
}
