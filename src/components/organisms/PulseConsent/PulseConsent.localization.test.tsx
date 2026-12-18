import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import spanish from '../../../../messages/es.json';
import { PulseConsentSettings } from './PulseConsent';

vi.unmock('next-intl');
vi.mock('@/hooks/usePulseConsent/usePulseConsent', () => ({
  usePulseConsent: () => ({ consent: 'accepted', choose: vi.fn(), saveFailed: false }),
}));

it('shows both the collection disclosure and withdrawal instructions in Spanish', () => {
  render(
    <NextIntlClientProvider locale="es" messages={spanish} timeZone="UTC">
      <PulseConsentSettings />
    </NextIntlClientProvider>,
  );
  const disclosure = spanish.ProductCopy.allowPubkyPulseToStoreAnAnonymousIdIn;
  expect(
    screen.getByText(
      spanish.PulseConsent.consentDescriptionTurnOffAnytimeToWithdrawConsent.replace(
        '{CONSENT_DESCRIPTION}',
        disclosure,
      ),
    ),
  ).toBeVisible();
});
