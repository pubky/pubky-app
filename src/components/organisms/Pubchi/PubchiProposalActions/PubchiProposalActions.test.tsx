import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PubchiProposalActions, type PubchiProposalActionsProps } from './PubchiProposalActions';

const base: PubchiProposalActionsProps = {
  kind: 'draft',
  status: 'proposed',
  canApprove: true,
  testId: (part) => part,
  onApprove: vi.fn(async () => {}),
  onReject: vi.fn(async () => {}),
  onRevert: vi.fn(async () => {}),
  onReconcile: vi.fn(async () => {}),
};
const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

describe('PubchiProposalActions', () => {
  it.each([
    ['PROPOSAL_EXPIRED', 'This suggestion has expired. Ask again to get a new one.'],
    ['TARGET_CHANGED', 'The post or profile changed after this suggestion. Ask again.'],
  ])('replaces Approve with the reason after %s and moves focus to it', (errorCode, text) => {
    const { rerender } = render(<PubchiProposalActions {...base} />);
    fireEvent.click(screen.getByTestId('approve'));
    rerender(<PubchiProposalActions {...base} status="applying" />);
    expect(buttons()).toEqual(['Publishing…']);
    rerender(<PubchiProposalActions {...base} errorCode={errorCode} />);
    expect(screen.getByTestId('error')).toHaveTextContent(text);
    expect(screen.getByTestId('error').parentElement).toHaveFocus();
    expect(buttons()).toEqual(['Reject']);
  });

  it('links to the permission level when an approval was refused because of it', () => {
    render(<PubchiProposalActions {...base} errorCode="PUBCHI_READ_ONLY" />);
    expect(screen.getByRole('link', { name: 'Open Pubchi settings' })).toHaveAttribute('href', '/settings/pubchi#tier');
  });

  it('says that a post is public even when its tags are missing', () => {
    render(<PubchiProposalActions {...base} status="applied" errorCode="TAGS_NOT_ADDED" />);
    expect(screen.getByText('Published as you')).toBeInTheDocument();
    expect(screen.getByTestId('error')).not.toBeEmptyDOMElement();
    expect(buttons()).toEqual(['Revert']);
  });

  it('offers Retry after a failure, but not on a level that may not write', () => {
    const { rerender } = render(<PubchiProposalActions {...base} status="failed" />);
    expect(buttons()).toEqual(['Retry', 'Reject']);
    rerender(<PubchiProposalActions {...base} status="failed" canApprove={false} />);
    expect(buttons()).toEqual(['Reject']);
  });

  it('does not take the focus for a status that was only loaded', () => {
    const { rerender } = render(<PubchiProposalActions {...base} />);
    rerender(<PubchiProposalActions {...base} status="applied" />);
    expect(document.body).toHaveFocus();
  });
});
