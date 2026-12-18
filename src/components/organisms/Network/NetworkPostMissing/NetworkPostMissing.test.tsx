import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PostController } from '@/controllers/post/post';
import { NetworkPostMissing } from './NetworkPostMissing';

const notLoaded = vi.hoisted(() => ({ current: false }));

vi.mock('@/hooks/useLocalIndexFacts/useLocalIndexFacts', () => ({
  useLocalPostNotLoaded: () => notLoaded.current,
}));
vi.mock('@/controllers/post/post', () => ({ PostController: { fetch: vi.fn(async () => null) } }));

describe('NetworkPostMissing', () => {
  it('keeps "Post not found" for a post proven gone, or with Nexus as the source', () => {
    notLoaded.current = false;
    render(
      <NetworkPostMissing postId="ann:0035QZPT4QG00">
        <p>{'Post not found.'}</p>
      </NetworkPostMissing>,
    );

    expect(screen.getByText('Post not found.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load' })).not.toBeInTheDocument();
  });

  it('says a post the index has only not loaded is not loaded, and reads it again on Load', async () => {
    notLoaded.current = true;
    render(
      <NetworkPostMissing postId="ann:0035QZPT4QG00">
        <p>{'Post not found.'}</p>
      </NetworkPostMissing>,
    );

    expect(screen.getByText('Not loaded from their homeserver yet')).toBeInTheDocument();
    expect(screen.queryByText('Post not found.')).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    });
    expect(PostController.fetch).toHaveBeenCalledWith({ compositeId: 'ann:0035QZPT4QG00' });
  });
});
