import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { PubchiProfile } from '@/templates/Pubchi/PubchiProfile/PubchiProfile';
import { mockRingSession } from '@/test-utils/pubky';
import { renderForVRT } from '@/test-utils/vrt';

const OWNER = vi.hoisted(() => 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo');

vi.mock('next/navigation', () => ({
  usePathname: () => '/pubchi',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/libs/pubchi/flags', () => ({ isPubchiPanelEnabled: () => true, isPubchiEnabled: () => true }));
vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: () => ({ userDetails: { name: 'Owner' }, currentUserPubky: OWNER }),
}));
vi.mock('@/hooks/usePubchiBuiltFeeds/usePubchiBuiltFeeds', () => ({
  usePubchiBuiltFeeds: () => ({ feeds: [], failed: false, reload: vi.fn() }),
}));
vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => ({
    loadState: 'ready',
    retryLoad: vi.fn(),
    pubchi: { bot: OWNER, displayName: 'Research Pubchi', createdAt: 1_768_454_400, verified: true },
    config: { tier: 'assisted', brain: { execution: 'synonym-hosted' } },
    context: { about: 'x'.repeat(200), instructions: '' },
    devices: [],
    needsReapproval: false,
  }),
}));

/** Layout only, with the real page shell and no capture: a phone reaches the panel through the bottom bar. */
describe('PubchiProfile page layout', () => {
  afterEach(() => {
    useAuthStore.setState({ currentUserPubky: null, session: null });
    usePubchiStore.getState().clear();
  });

  // 375px is the App's own minimum page width, set in globals.css.
  it.each([375, 390])('has the bottom bar with Pubchi and fits a %ipx phone', async (width) => {
    useAuthStore.setState({
      currentUserPubky: OWNER,
      session: mockRingSession(['/:rw'], OWNER),
      restoreStatus: 'ready',
    });
    const screen = await renderForVRT(<PubchiProfile />, { viewport: { width, height: 844 } });
    await expect.element(screen.getByTestId('pubchi-profile-page')).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);

    await screen.getByTestId('mobile-pubchi-btn').click();
    expect(usePubchiStore.getState().flyout.open).toBe(true);
  });
});
