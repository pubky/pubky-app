import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiPreferencesForm } from '@/organisms/Pubchi/PubchiPreferencesForm/PubchiPreferencesForm';
import { matchVrtElementScreenshot, renderForVRT } from '@/test-utils/vrt';
import { VRT_VIEWPORT_DESKTOP } from '@/test-utils/vrt.viewports';

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    commitUpdatePubchiConfig: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('PubchiPreferencesForm — visual regression', () => {
  // Quiet hours are shown in the time zone of the machine that takes the picture.
  beforeEach(() => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, timeZone: 'UTC' });
  });

  it('guards the production preferences surface marker', async () => {
    const screen = await renderForVRT(<PubchiPreferencesForm />, { viewport: VRT_VIEWPORT_DESKTOP });
    const surface = screen.getByTestId('pubchi-preferences');
    await expect.element(surface).toHaveAttribute('data-surface', 'pubchi-preferences');
  });

  it('captures the preferences form surface only', async () => {
    const screen = await renderForVRT(<PubchiPreferencesForm />, { viewport: VRT_VIEWPORT_DESKTOP });
    await matchVrtElementScreenshot(screen.getByTestId('pubchi-preferences'), 'pubchi-preferences-desktop');
  });
});
