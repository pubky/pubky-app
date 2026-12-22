import { useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PubchiQuerySuccess } from '@/application/pubchi/pubchi.types';
import { PUBCHI_PANEL_SURFACE, PubchiPanel } from '@/organisms/Pubchi/PubchiPanel/PubchiPanel';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import { matchVrtElementScreenshot, renderForVRT } from '@/test-utils/vrt';
import { VRT_VIEWPORT_DESKTOP } from '@/test-utils/vrt.viewports';

vi.mock('@/hooks/useUserDetailsFromIds/useUserDetailsFromIds', () => ({
  useUserDetailsFromIds: () => ({ users: [], isLoading: false }),
}));

vi.mock('@/hooks/usePubchiFollowsNobody/usePubchiFollowsNobody', () => ({ usePubchiFollowsNobody: () => false }));

const mockQuery = vi.hoisted(() => ({
  signingAvailable: true,
  loading: false,
  elapsedMs: 0,
  answer: false,
  errorCode: undefined as string | undefined,
}));

const ANSWER: PubchiQuerySuccess = {
  kind: 'answer',
  result: {
    schema: 'pubchi-answer',
    version: 1,
    bot: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
    owner: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo',
    generated_at: 1,
    run_id: 'vrt-answer',
    purpose: 'ask',
    question: 'Who is active?',
    summary: 'The graph shows Alice is active.',
    evidence: [],
    sources: [],
    tool_trace_summary: { tools: ['top_posts'], call_count: 1, truncated: false },
    policy_version: 1,
  },
};

vi.mock('@/hooks/usePubchiQuery/usePubchiQuery', () => ({
  usePubchiQuery: () => {
    const form = useForm({ defaultValues: { question: '' } });
    return {
      form,
      submit: vi.fn(),
      cancel: vi.fn(),
      reset: vi.fn(),
      result: mockQuery.answer ? ANSWER : undefined,
      errorCode: mockQuery.errorCode,
      loading: mockQuery.loading,
      elapsedMs: mockQuery.elapsedMs,
      enabled: true,
      pubchiAvailable: true,
      signingAvailable: mockQuery.signingAvailable,
      setupDevice: vi.fn(),
      setupLoading: false,
      cursorSource: 'none',
    };
  },
}));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiPanelEnabled: () => true,
  isPubchiEnabled: () => true,
  getPubchiUrlFor: () => 'https://pubchi.example/v1/query',
  getPubchiQueryUrl: () => 'https://pubchi.example/v1/query',
  pubchiEndpointFor: () => '/v1/query',
}));

const enrollment = {
  loadState: 'ready',
  retryLoad: vi.fn(),
  syncStatus: 'idle',
  retrySync: vi.fn(),
  needsReapproval: false,
  reapprove: vi.fn(),
  loading: false,
  pubchi: undefined as
    | {
        bot: string;
        displayName: string;
        verified: boolean;
        backupConfirmedAt?: number | null;
      }
    | undefined,
  config: undefined as
    | {
        tier: 'read-only' | 'assisted' | 'autonomous';
        brain: { execution: 'synonym-hosted' | 'self-hosted' };
        summary: { include_sources: boolean };
      }
    | undefined,
};

vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => enrollment,
}));

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (selector: (state: { currentUserPubky: string }) => unknown) =>
    selector({ currentUserPubky: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo' }),
}));

vi.mock('@/molecules/ControlledTextareaField/ControlledTextareaField', () => ({
  ControlledTextareaField: () => <textarea aria-label="Question" defaultValue="" />,
}));

describe('PubchiPanel — visual regression', () => {
  beforeEach(() => {
    usePubchiStore.getState().clear();
    mockQuery.signingAvailable = true;
    mockQuery.loading = false;
    mockQuery.elapsedMs = 0;
    mockQuery.answer = false;
    mockQuery.errorCode = undefined;
    enrollment.pubchi = undefined;
    enrollment.config = undefined;
  });

  it.each([320, 1280])('keeps long conversation tokens within the %ipx panel', async (width) => {
    const longQuestion = `https://example.test/${'question'.repeat(45)}`;
    const longAnswer = `pubky://${'answer'.repeat(70)}`;
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: longQuestion },
          { role: 'assistant', text: 'Earlier answer' },
          { role: 'user', text: 'Latest question' },
          { role: 'assistant', text: longAnswer, basis: 'web' },
        ],
      },
    });
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: { width, height: 844 },
    });
    const earlier = screen.getByRole('button', { name: longQuestion });
    await expect.element(earlier).toHaveAttribute('aria-expanded', 'false');
    const surface = screen.getByTestId(PUBCHI_PANEL_SURFACE).element();
    const dialog = screen.getByRole('dialog').element();
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth);
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
    await earlier.click();
    await expect.element(screen.getByText('Earlier answer', { exact: true })).toBeVisible();
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth);
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
  });

  it.each([
    [360, 640],
    [390, 844],
  ])('keeps the question and its buttons on a %ix%i screen under a long answer', async (width, height) => {
    usePubchiStore.setState({
      conversation: {
        turns: [
          { role: 'user', text: 'An older question' },
          { role: 'assistant', text: 'An older answer' },
          { role: 'user', text: 'Tell me everything' },
          { role: 'assistant', text: 'A long answer about Pubky. '.repeat(120) },
        ],
      },
    });
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, { viewport: { width, height } });
    for (const id of ['pubchi-ask', 'pubchi-daily-question', 'pubchi-build-feed']) {
      const box = screen.getByTestId(id).element().getBoundingClientRect();
      expect(box.bottom).toBeLessThanOrEqual(height);
      expect(box.right).toBeLessThanOrEqual(width);
    }
    const area = screen.getByTestId('pubchi-scroll-area').element();
    expect(area.scrollHeight).toBeGreaterThan(area.clientHeight);
    expect(area.clientHeight).toBeGreaterThan(height / 4);
    // The newest exchange starts at the top of the area, below the older ones that were scrolled past.
    const offset =
      screen.getByText('Tell me everything').element().getBoundingClientRect().top - area.getBoundingClientRect().top;
    expect(area.scrollTop).toBeGreaterThan(0);
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThan(area.clientHeight / 2);
  });

  it('guards the production surface marker', async () => {
    mockQuery.signingAvailable = true;
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    const surface = screen.getByTestId(PUBCHI_PANEL_SURFACE);
    await expect.element(surface).toHaveAttribute('data-surface', PUBCHI_PANEL_SURFACE);
  });

  it('captures the production panel surface only', async () => {
    mockQuery.signingAvailable = true;
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_PANEL_SURFACE), 'pubchi-panel-desktop');
  });

  it('captures the enrolled bot header and compact capabilities', async () => {
    enrollment.pubchi = {
      bot: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      displayName: 'Research Pubchi',
      verified: true,
      backupConfirmedAt: 1,
    };
    enrollment.config = {
      tier: 'assisted',
      brain: { execution: 'synonym-hosted' },
      summary: { include_sources: true },
    };
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await expect.element(screen.getByTestId('pubchi-flyout-header')).toBeVisible();
    await expect.element(screen.getByTestId('pubchi-capabilities-compact')).toBeVisible();
    // Radix initially focuses the first link. Set pointer modality for this resting-state capture.
    await screen.getByRole('heading', { name: 'Pubchi', exact: true }).click();
    const panel = screen.getByTestId(PUBCHI_PANEL_SURFACE);
    await matchVrtElementScreenshot(panel, 'pubchi-panel-enrolled-desktop');
  });

  it('captures the no-bot create CTA', async () => {
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await expect.element(screen.getByTestId('pubchi-create-header')).toBeVisible();
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_PANEL_SURFACE), 'pubchi-panel-no-bot-desktop');
  });

  it('captures the answer surface only', async () => {
    mockQuery.answer = true;
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await matchVrtElementScreenshot(screen.getByTestId('pubchi-answer'), 'pubchi-answer-desktop');
  });

  it('captures the answer loading surface only', async () => {
    mockQuery.loading = true;
    mockQuery.elapsedMs = 2450;
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await matchVrtElementScreenshot(screen.getByTestId('pubchi-answer-loading'), 'pubchi-answer-loading-desktop');
  });

  it('captures the feed error surface only', async () => {
    mockQuery.errorCode = 'FEED_SPECS_INVALID';
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_PANEL_SURFACE), 'pubchi-panel-feed-error-desktop');
  });

  it('captures the unenrolled signing copy', async () => {
    mockQuery.signingAvailable = false;
    const screen = await renderForVRT(<PubchiPanel open onOpenChange={() => {}} />, {
      viewport: VRT_VIEWPORT_DESKTOP,
    });
    await matchVrtElementScreenshot(screen.getByTestId(PUBCHI_PANEL_SURFACE), 'pubchi-panel-unenrolled-desktop');
  });
});
