import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseResourceModerationResult } from '@/hooks/useResourceModeration/useResourceModeration.types';
import {
  ResourceMediaGate,
  ResourceModerationProvider,
  ResourceModerationScope,
  useHasResourceModerationScope,
  useResourceMediaModeration,
} from './ResourceModerationContext';

const mocks = vi.hoisted(() => ({ useResourceLinkModeration: vi.fn() }));

vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: mocks.useResourceLinkModeration,
}));

const URI = 'https://example.com/photo';
const ALIAS = 'https://www.example.com/photo';

const moderation = (
  status: UseResourceModerationResult['status'],
  reveal: () => void = vi.fn(),
): UseResourceModerationResult => ({ status, reveal });

/** What a surface below a scope sees. */
function Probe() {
  const { status } = useResourceMediaModeration();
  const hasScope = useHasResourceModerationScope();
  return <div data-testid="probe" data-status={status} data-has-scope={String(hasScope)} />;
}

describe('ResourceModerationContext', () => {
  beforeEach(() => {
    mocks.useResourceLinkModeration.mockReset().mockReturnValue(moderation('clear'));
  });

  it('is clear, with no scope, outside any provider', () => {
    render(<Probe />);

    expect(screen.getByTestId('probe')).toHaveAttribute('data-status', 'clear');
    expect(screen.getByTestId('probe')).toHaveAttribute('data-has-scope', 'false');
    expect(mocks.useResourceLinkModeration).not.toHaveBeenCalled();
  });

  it('gives the provider’s moderation to the media below it', () => {
    render(
      <ResourceModerationProvider value={moderation('blurred')}>
        <Probe />
      </ResourceModerationProvider>,
    );

    expect(screen.getByTestId('probe')).toHaveAttribute('data-status', 'blurred');
    expect(screen.getByTestId('probe')).toHaveAttribute('data-has-scope', 'true');
  });

  it('reads the link’s own moderation once for everything below the scope', () => {
    mocks.useResourceLinkModeration.mockReturnValue(moderation('pending'));

    render(
      <ResourceModerationScope uri={URI} spellings={[ALIAS]} isOnScreen={false}>
        <Probe />
        <Probe />
      </ResourceModerationScope>,
    );

    expect(mocks.useResourceLinkModeration).toHaveBeenCalledTimes(1);
    expect(mocks.useResourceLinkModeration).toHaveBeenCalledWith(URI, { spellings: [ALIAS], isOnScreen: false });
    for (const probe of screen.getAllByTestId('probe')) {
      expect(probe).toHaveAttribute('data-status', 'pending');
      expect(probe).toHaveAttribute('data-has-scope', 'true');
    }
  });

  it('counts as on screen unless told otherwise, and hands on that there is no link', () => {
    render(
      <ResourceModerationScope uri={null}>
        <Probe />
      </ResourceModerationScope>,
    );

    expect(mocks.useResourceLinkModeration).toHaveBeenCalledWith(null, { spellings: undefined, isOnScreen: true });
  });

  describe('ResourceMediaGate', () => {
    const gate = (value: UseResourceModerationResult, onReveal?: () => void) =>
      render(
        <ResourceModerationProvider value={value}>
          <ResourceMediaGate className="aspect-video" onReveal={onReveal} data-testid="gate">
            <img alt="media" src="https://example.com/a.png" />
          </ResourceMediaGate>
        </ResourceModerationProvider>,
      );

    it('renders the media of a clear resource as it is', () => {
      gate(moderation('clear'));

      expect(screen.getByRole('img', { name: 'media' })).toBeInTheDocument();
      expect(screen.queryByTestId('gate')).not.toBeInTheDocument();
    });

    it('holds the media’s place and renders none of it while the tags are read', () => {
      gate(moderation('pending'));

      expect(screen.queryByRole('img', { name: 'media' })).not.toBeInTheDocument();
      expect(screen.getByTestId('resource-media-pending')).toHaveClass('aspect-video');
      expect(screen.queryByRole('button', { name: 'Show moderated content' })).not.toBeInTheDocument();
    });

    it('shows the blurred place for a moderated resource and reveals on its press', () => {
      const reveal = vi.fn();
      const onReveal = vi.fn();
      gate(moderation('blurred', reveal), onReveal);

      expect(screen.queryByRole('img', { name: 'media' })).not.toBeInTheDocument();
      const place = screen.getByRole('button', { name: 'Show moderated content' });
      expect(place).toHaveAttribute('data-testid', 'gate');
      expect(place).toHaveClass('aspect-video');

      fireEvent.click(place);

      expect(onReveal).toHaveBeenCalledTimes(1);
      expect(reveal).toHaveBeenCalledTimes(1);
      expect(onReveal.mock.invocationCallOrder[0]).toBeLessThan(reveal.mock.invocationCallOrder[0]);
    });

    it('moves the focus to the media revealed from its place', () => {
      const value = moderation('blurred');
      const { rerender } = gate(value);
      fireEvent.click(screen.getByRole('button', { name: 'Show moderated content' }));

      rerender(
        <ResourceModerationProvider value={moderation('clear')}>
          <ResourceMediaGate className="aspect-video" data-testid="gate">
            <img alt="media" src="https://example.com/a.png" />
          </ResourceMediaGate>
        </ResourceModerationProvider>,
      );

      const box = screen.getByRole('img', { name: 'media' }).parentElement;
      expect(box).toHaveAttribute('tabindex', '-1');
      expect(box).toHaveFocus();
    });
  });
});
