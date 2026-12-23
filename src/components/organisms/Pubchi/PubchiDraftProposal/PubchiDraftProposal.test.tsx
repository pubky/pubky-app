import { fireEvent, render, screen } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { pubchiValidationError } from '@/libs/pubchi/errors';
import { PubchiDraftProposal } from './PubchiDraftProposal';

vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: () => true }));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    applyDraftPost: vi.fn(),
    rejectDraftPost: vi.fn(),
    revertDraftPost: vi.fn(),
    reconcileDraftPost: vi.fn(),
    getOrFetchDraftPostStatus: vi.fn(),
  },
}));

const AUTHOR = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const PARENT = buildUri(AUTHOR, 'post', '0035Q0HAH8V60');

type Props = ComponentProps<typeof PubchiDraftProposal>;

const draft: Props['draft'] = {
  kind: 'short',
  content: 'Keys are yours.',
  rationale: 'You write about keys.',
  evidence: [buildUri(AUTHOR, 'user')],
};
const base: Props = { draft, recordId: 'draft-1', tier: 'assisted', visible: true };
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent);

describe('PubchiDraftProposal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockResolvedValue('proposed');
  });

  it('shows a post with the reason for it and both choices', () => {
    render(<PubchiDraftProposal {...base} />);
    expect(screen.getByRole('heading', { name: 'Draft post' })).toBeInTheDocument();
    expect(screen.getByText('Keys are yours.')).toBeInTheDocument();
    expect(screen.getByText('You write about keys.')).toBeInTheDocument();
    expect(screen.queryByText(/Reply to/)).not.toBeInTheDocument();
    expect(buttons()).toEqual(['Approve', 'Reject']);
  });

  it('says that an article is a reply', () => {
    render(<PubchiDraftProposal {...base} draft={{ ...draft, kind: 'long', parent_uri: PARENT }} />);
    expect(screen.getByRole('heading', { name: 'Draft article, as a reply' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'this post' })).toHaveAttribute('href', `/post/${AUTHOR}/0035Q0HAH8V60`);
  });

  it('names the tags that are published with the post, if there are any', () => {
    const { rerender } = render(<PubchiDraftProposal {...base} draft={{ ...draft, tags: ['keys', 'pubky'] }} />);
    expect(screen.getByText('Tags: keys, pubky')).toBeInTheDocument();
    rerender(<PubchiDraftProposal {...base} draft={{ ...draft, tags: [] }} />);
    expect(screen.getByText('Keys are yours.')).toBeInTheDocument();
    expect(screen.queryByText(/^Tags:/)).not.toBeInTheDocument();
  });

  it('offers only Reject, without a reason, while the permission level is unknown', () => {
    render(<PubchiDraftProposal {...base} tier={undefined} />);
    expect(buttons()).toEqual(['Reject']);
    expect(screen.queryByText(/Read-only/)).not.toBeInTheDocument();
  });

  it('lets a Read-only user undo a published draft and does not ask for another level', async () => {
    vi.mocked(PubchiController.getOrFetchDraftPostStatus).mockResolvedValue('applied');
    vi.mocked(PubchiController.revertDraftPost).mockResolvedValue('reverted');
    render(<PubchiDraftProposal {...base} tier="read-only" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Revert this post' }));
    expect(await screen.findByText('Reverted')).toBeInTheDocument();
    expect(PubchiController.revertDraftPost).toHaveBeenCalledExactlyOnceWith('draft-1');
    expect(screen.queryByText(/Read-only/)).not.toBeInTheDocument();
  });

  it('says why a draft was not published and takes Approve away when it is too old', async () => {
    vi.mocked(PubchiController.applyDraftPost).mockRejectedValue(pubchiValidationError('PROPOSAL_EXPIRED', 'test'));
    render(<PubchiDraftProposal {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve and publish this draft' }));

    expect(await screen.findByText('This suggestion has expired. Ask again to get a new one.')).toBeInTheDocument();
    expect(screen.queryByText('Published as you')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Reject this draft' })).toBeEnabled();
    expect(buttons()).toEqual(['Reject']);
  });
});
