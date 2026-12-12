import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocalIndexFeedEmpty } from './LocalIndexFeedEmpty';

const requireAuth = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useIsAuthenticated: () => false,
  useRequireAuth: () => ({ isWaiting: false, requireAuth, waitForAuth: vi.fn() }),
}));

describe('LocalIndexFeedEmpty', () => {
  it('offers a visitor to join, through the sign-in prompt', () => {
    render(<LocalIndexFeedEmpty />);

    expect(screen.getByRole('heading', { name: 'Sign in to see posts from your network' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(requireAuth).toHaveBeenCalledOnce();
  });
});
