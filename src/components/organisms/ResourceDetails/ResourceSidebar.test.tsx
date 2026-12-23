import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import eventFixture from '@/services/pinakes/fixtures/by-uri.event.json';
import videoFixture from '@/services/pinakes/fixtures/by-uri.video.json';
import type { TPinakesResourceDetail } from '@/services/pinakes/pinakes.types';
import { ResourceSidebar } from './ResourceSidebar';

vi.mock('./ResourceParticipants', () => ({
  ResourceParticipants: ({ uri, replyIds }: { uri: string; replyIds: string[] }) => (
    <div data-testid="participants-stub" data-uri={uri} data-replies={replyIds.join(' ')} />
  ),
}));
vi.mock('@/organisms/FeedbackCard/FeedbackCard', () => ({ FeedbackCard: () => <div data-testid="feedback-stub" /> }));

const VIDEO: TPinakesResourceDetail = videoFixture;

describe('ResourceSidebar', () => {
  let card: TPinakesResourceDetail;

  beforeEach(() => {
    vi.clearAllMocks();
    card = VIDEO;
  });

  it.each([undefined, null])('shows nothing without a card (%s)', (none) => {
    const { container } = render(<ResourceSidebar card={none} />);

    expect(container).toBeEmptyDOMElement();
  });

  describe('people sections, as on a post’s page', () => {
    it('shows Participants and Feedback, Feedback only when asked', () => {
      const { rerender } = render(<ResourceSidebar card={card} uri={VIDEO.uri} replyIds={['a:1']} showFeedback />);

      const sidebar = screen.getByTestId('resource-sidebar');
      const order = [...sidebar.children].map((child) => child.getAttribute('data-testid'));
      expect(order.slice(-2)).toEqual(['participants-stub', 'feedback-stub']);
      expect(screen.getByTestId('participants-stub')).toHaveAttribute('data-uri', VIDEO.uri);
      expect(screen.getByTestId('participants-stub')).toHaveAttribute('data-replies', 'a:1');

      rerender(<ResourceSidebar card={card} uri={VIDEO.uri} />);
      expect(screen.queryByTestId('feedback-stub')).not.toBeInTheDocument();
    });

    it('shows Participants without a card', () => {
      render(<ResourceSidebar card={null} uri="https://example.com/a" showFeedback />);

      expect(screen.getByTestId('participants-stub')).toHaveAttribute('data-uri', 'https://example.com/a');
      expect(screen.getByTestId('feedback-stub')).toBeInTheDocument();
    });
  });

  describe('with a card', () => {
    it('is empty when it has no list to show', () => {
      card = eventFixture;
      render(<ResourceSidebar card={card} />);

      expect(screen.getByTestId('resource-sidebar')).toBeEmptyDOMElement();
    });
  });
});
