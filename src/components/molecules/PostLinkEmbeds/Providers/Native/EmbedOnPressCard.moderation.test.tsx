import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PINAKES_SLOW_READ_MS } from '@/config/pinakes';
import type { TResourceModerationStatus } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { EmbedOnPressCard } from './EmbedOnPressCard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: () => ({ metadata: null, isLoading: false, error: null }),
}));

const LINK = 'https://x.com/jack/status/20';
const NAMED: TPinakesResourceDetail = { ...videoFixture, uri: LINK, name: 'Hello', site: 'x.com' };
const UNNAMED: TPinakesResourceDetail = { ...NAMED, name: null, description: null };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('forgets the embed opened before the card was read once the link is blurred: the card shows then', () => {
  const at = (status: TResourceModerationStatus, card: TPinakesResourceDetail, isResolving = false) => (
    <ResourceModerationProvider value={{ status, reveal: vi.fn() }}>
      <EmbedOnPressCard
        link={LINK}
        kind="post"
        card={card}
        isResolving={isResolving}
        renderEmbed={() => <div data-testid="platform-embed" />}
      />
    </ResourceModerationProvider>
  );
  const { rerender } = render(at('clear', UNNAMED, true));
  act(() => vi.advanceTimersByTime(PINAKES_SLOW_READ_MS));
  fireEvent.click(screen.getByTestId('show-embed'));
  expect(screen.getByTestId('platform-embed')).toBeInTheDocument();
  // A card read while it is open keeps it
  rerender(at('clear', NAMED));
  expect(screen.getByTestId('platform-embed')).toBeInTheDocument();
  expect(screen.queryByTestId('resource-card')).not.toBeInTheDocument();

  rerender(at('blurred', NAMED));
  expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
  expect(screen.getByTestId('resource-card')).toBeInTheDocument();
  rerender(at('clear', NAMED));
  expect(screen.queryByTestId('platform-embed')).not.toBeInTheDocument();
  expect(screen.getByTestId('resource-card')).toBeInTheDocument();
});
