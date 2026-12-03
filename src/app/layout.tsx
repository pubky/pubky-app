import './globals.css';
import type { Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { COLORS } from '@/config/theme';
import { TOOLTIP_DELAY_MS } from '@/config/ui';
import { clientMessages } from '@/i18n/clientMessages';
import { LanguageSync } from '@/i18n/LanguageSync';
import { localizedMetadata } from '@/i18n/metadata';
import { RootContainer } from '@/molecules/ContainerRoot/ContainerRoot';
import { PlayerHost } from '@/molecules/ResourcePlayer/PlayerHost';
import { StructuredData } from '@/molecules/StructuredData/StructuredData';
import { Toaster } from '@/molecules/Toaster/Toaster';
import { AppShell } from '@/organisms/AppShell/AppShell';
import { PulseConsentBanner } from '@/organisms/PulseConsent/PulseConsent';
import { PwaManager } from '@/organisms/PwaManager/PwaManager';
import { ErrorBoundaryProvider } from '@/providers/ErrorBoundaryProvider/ErrorBoundaryProvider';
import { GlobalErrorHandlerProvider } from '@/providers/GlobalErrorHandlerProvider/GlobalErrorHandlerProvider';
import { ServiceWorkerRegistrationProvider } from '@/providers/ServiceWorkerRegistrationProvider/ServiceWorkerRegistrationProvider';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: COLORS.background,
};

export async function generateMetadata() {
  const ui = await getTranslations('RouteLayout');
  return localizedMetadata({
    title: ui('pubkyAppUnlockTheWeb'),
    description: ui('pubkyAppIsASocialMediaLikeExperience'),
  });
}

// Force dynamic rendering since RootContainer serializes runtime config per-request
// (PUBKY_RUNTIME_* env vars must be read at request time, not baked in at build time)
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <RootContainer locale={locale}>
      <NextIntlClientProvider messages={clientMessages(messages)}>
        <LanguageSync />
        {/*
        Rendered as a sibling of AppShell below (not a descendant): AppShell gates {children}
        behind IndexedDB/auth readiness on app routes, so anything
        inside it is missing from the initial server-rendered HTML.
      */}
        <StructuredData />
        <PulseConsentBanner />
        <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
          {/* ServiceWorkerRegistrationProvider owns registration; PwaManager only listens to the browser's registration. */}
          <ServiceWorkerRegistrationProvider>
            <GlobalErrorHandlerProvider>
              {/*
              Above the error boundary and AppShell's DB/auth gates: the service worker update flow,
              offline/online toasts and the app badge must keep running on every route, while the
              providers below show their spinners and after a page render error swaps the tree for
              the error fallback. The Toaster sits here for the same reason (its viewport is fixed,
              so DOM position does not matter) and so the global error handler above always has a
              viewport to render into. Both render no throwing UI of their own; a render error in
              either would reach app/global-error.tsx.
            */}
              <PwaManager />
              <Toaster />
              <ErrorBoundaryProvider>
                {/* Keeps the playing player through every navigation, over its card or in the dock. */}
                <PlayerHost>
                  <AppShell>{children}</AppShell>
                </PlayerHost>
              </ErrorBoundaryProvider>
            </GlobalErrorHandlerProvider>
          </ServiceWorkerRegistrationProvider>
        </TooltipProvider>
      </NextIntlClientProvider>
    </RootContainer>
  );
}
