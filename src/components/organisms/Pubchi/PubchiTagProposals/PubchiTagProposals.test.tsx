import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { pubchiValidationError } from '@/libs/pubchi/errors';
import { PubchiTagProposals } from './PubchiTagProposals';

vi.mock('@/libs/pubchi/flags', () => ({ isPubchiEnabled: () => true }));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    applyTagSuggestion: vi.fn(),
    revertTagSuggestion: vi.fn(),
    reconcileTagSuggestion: vi.fn(),
    getOrFetchTagSuggestionStatuses: vi.fn(),
  },
}));

const AUTHOR = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const POST = buildUri(AUTHOR, 'post', '0035Q0HAH8V60');

type Props = ComponentProps<typeof PubchiTagProposals>;

const suggest = (label: string, already_applied = false): Props['suggestions'][number] => ({
  label,
  rationale: `The post is about ${label}.`,
  evidence: [POST],
  already_applied,
  source: 'vocab',
});
const base: Props = {
  suggestions: [suggest('keys'), suggest('rust')],
  target: { kind: 'post', uri: POST, snapshot_sha256: null },
  recordId: 'record-1',
  tier: 'assisted',
  visible: true,
};
const row = (index: number) => within(screen.getByTestId(`pubchi-tag-suggestion-${index}`));
const buttons = (index: number) =>
  row(index)
    .queryAllByRole('button')
    .map((button) => button.textContent);

/** Renders and waits until the stored states are loaded. */
const renderLoaded = (props: Props) => act(async () => render(<PubchiTagProposals {...props} />));

describe('PubchiTagProposals', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({});
  });

  it('links to the post the tags are for and gives the reason for each tag', async () => {
    const { rerender } = await renderLoaded(base);
    expect(screen.getByRole('link', { name: 'For this post' })).toHaveAttribute(
      'href',
      `/post/${AUTHOR}/0035Q0HAH8V60`,
    );
    expect(row(0).getByText('The post is about keys.')).toBeInTheDocument();
    expect(row(1).getByText('The post is about rust.')).toBeInTheDocument();

    rerender(<PubchiTagProposals {...base} target={undefined} />);
    expect(screen.getByRole('heading', { name: 'Suggested tags' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('adds only the chosen tag and leaves the other one open meanwhile', async () => {
    const adding = Promise.withResolvers<'applied'>();
    vi.mocked(PubchiController.applyTagSuggestion).mockReturnValue(adding.promise);
    render(<PubchiTagProposals {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve tag rust' }));

    expect(row(1).getByRole('button', { name: 'Adding…' })).toBeDisabled();
    expect(row(0).getByRole('button', { name: 'Approve tag keys' })).toBeEnabled();
    expect(PubchiController.applyTagSuggestion).toHaveBeenCalledExactlyOnceWith('record-1', 1);

    await act(async () => adding.resolve('applied'));
    expect(row(1).getByText('Tag added')).toBeInTheDocument();
    expect(buttons(0)).toEqual(['Approve']);
  });

  it('gives the reason for a refusal next to that tag only', async () => {
    vi.mocked(PubchiController.applyTagSuggestion).mockRejectedValue(pubchiValidationError('TARGET_CHANGED', 'test'));
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 1: 'proposed' });
    render(<PubchiTagProposals {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve tag rust' }));

    const reason = 'The post or profile changed after this suggestion. Ask again.';
    expect(await row(1).findByText(reason)).toBeInTheDocument();
    expect(screen.getAllByText(reason)).toHaveLength(1);
    expect(buttons(0)).toEqual(['Approve']);
  });

  it('explains the Read-only level while one tag is still open', async () => {
    vi.mocked(PubchiController.getOrFetchTagSuggestionStatuses).mockResolvedValue({ 0: 'applied' });
    render(<PubchiTagProposals {...base} tier="read-only" />);
    expect(await row(0).findByRole('button', { name: 'Revert tag keys' })).toBeInTheDocument();
    expect(buttons(1)).toEqual([]);
    expect(screen.getByRole('link', { name: 'Change its permission level' })).toBeInTheDocument();
  });

  it('does not ask a Read-only user for another level when every tag is already there', async () => {
    await renderLoaded({ ...base, tier: 'read-only', suggestions: [suggest('keys', true)] });
    expect(row(0).getByText('Already applied')).toBeInTheDocument();
    expect(screen.queryByText(/Read-only/)).not.toBeInTheDocument();
  });
});
