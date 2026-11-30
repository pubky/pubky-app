'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Typography } from '@/atoms/Typography/Typography';
import { usePulseConsent } from '@/hooks/usePulseConsent/usePulseConsent';
import { cn } from '@/libs/utils/utils';
import { SettingsSwitchItem } from '@/molecules/Settings/SettingsSwitchItem/SettingsSwitchItem';
import { useContextualBannerStore } from '@/stores/contextualBanner/contextualBanner.store';

/**
 * Lifts the "Pulse analytics" pill clear of the guest contextual banner so consent withdrawal stays
 * reachable and unfaded while it shows. Below `lg` the banner card (at most 144px, 72px in a
 * landscape row) sits on the 72/80px mobile footer; from `lg` the bar (at most 108px) sits flush with
 * the viewport under its 112px scrim. The consent card is not lifted: it is `z-50`, above the banner.
 */
const PILL_ABOVE_CONTEXTUAL_BANNER_CLASS = 'bottom-60 sm:bottom-62 max-lg:landscape:bottom-44 lg:bottom-58';

const CONSENT_DESCRIPTION =
  'Allow Pubky Pulse to store an anonymous ID in this browser and measure how you use Pubky across visits, including page views, errors, and which browser and operating system you use. This helps us improve the app.';

export function PulseConsentBanner() {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('PulseConsent');
  const { consent, choose, saveFailed } = usePulseConsent();
  const [open, setOpen] = useState(false);
  const isContextualBannerVisible = useContextualBannerStore((state) => state.visible);
  if (consent === 'unavailable') return null;

  if (consent !== null && !open) {
    // Guests need the same withdrawal access as signed-in users, without creating an account.
    return (
      <Button
        variant="secondary"
        size="sm"
        className={cn(
          'fixed left-4 z-40 text-xs',
          isContextualBannerVisible ? PILL_ABOVE_CONTEXTUAL_BANNER_CLASS : 'bottom-24 sm:bottom-4',
        )}
        onClick={() => setOpen(true)}
      >
        {ui('pulseAnalytics')}
      </Button>
    );
  }

  return (
    <section
      aria-label={ui('pubkyPulseAnalyticsConsent')}
      className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-2xl flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-lg sm:bottom-4 sm:p-6"
    >
      <div className="space-y-2">
        <Typography as="h2" size="lg" className="font-semibold">
          {ui('helpImprovePubky')}
        </Typography>
        <Typography size="sm" className="text-muted-foreground">
          {productText('allowPubkyPulseToStoreAnAnonymousIdIn')}
        </Typography>
        <Typography size="sm" className="text-muted-foreground">
          {ui('optionalAndThisChoiceCoversPubkyPulseOnly')}
        </Typography>
      </div>
      {saveFailed && (
        <p role="alert" className="text-sm text-destructive">
          {productText('pubkyPulseIsOffButYourChoiceCouldNot')}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" className="flex-1" onClick={() => setOpen(!choose(false))}>
          {consent === 'accepted' ? ui('withdrawConsent') : ui('decline')}
        </Button>
        <Button variant="secondary" className="flex-1" onClick={() => setOpen(!choose(true))}>
          {ui('accept')}
        </Button>
        {consent !== null && (
          // Once a choice exists the banner is only open because it was reopened or a save failed, so it needs
          // a way out that leaves the choice alone. Not tied to saveFailed: another control can clear that error
          // while this banner is still open. A first visit has no choice yet and must pick one.
          <Button variant="secondary" className="flex-1" onClick={() => setOpen(false)}>
            {ui('close')}
          </Button>
        )}
      </div>
    </section>
  );
}

export function PulseConsentSettings() {
  const productText = useTranslations('ProductCopy');
  const ui = useTranslations('PulseConsent');
  const { consent, choose, saveFailed } = usePulseConsent();
  if (consent === 'unavailable') return null;
  return (
    <div className="space-y-3">
      <SettingsSwitchItem
        id="pulse-analytics-consent"
        label={ui('pubkyPulseAnalytics')}
        description={ui('consentDescriptionTurnOffAnytimeToWithdrawConsent', {
          CONSENT_DESCRIPTION: String(CONSENT_DESCRIPTION),
        })}
        checked={consent === 'accepted'}
        onChange={choose}
      />
      {saveFailed && (
        <p role="alert" className="text-sm text-destructive">
          {productText('pubkyPulseIsOffButYourChoiceCouldNot')}
        </p>
      )}
    </div>
  );
}
