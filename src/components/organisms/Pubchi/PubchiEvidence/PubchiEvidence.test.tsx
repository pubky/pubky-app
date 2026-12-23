import { render, screen, within } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { describe, expect, it } from 'vitest';
import type { PubchiAnswerV1, PubchiEvidenceV1 } from '@/libs/pubchi/schemas/answer';
import { formatPublicKey } from '@/libs/utils/utils';
import { PubchiEvidence } from './PubchiEvidence';

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const ALICE = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const OTHERS = ['b', 'c', 'd'].map((letter) => letter + ALICE.slice(1));

const post: PubchiEvidenceV1 = {
  kind: 'post',
  label: 'Hello Pubky',
  uri: buildUri(ALICE, 'post', '0035Q0HAH8V60'),
  claimants: [],
  claimant_count: 0,
  in_your_graph: null,
};

function answerWith(evidence: PubchiEvidenceV1[], tools: string[] = ['search_posts']): PubchiAnswerV1 {
  return {
    schema: 'pubchi-answer',
    version: 1,
    bot: OWNER,
    owner: OWNER,
    generated_at: 1,
    run_id: 'answer-1',
    purpose: 'ask',
    question: 'What is new?',
    summary: 'A few things.',
    evidence,
    sources: [],
    tool_trace_summary: { tools, call_count: tools.length, truncated: false },
    policy_version: 1,
  };
}

describe('PubchiEvidence', () => {
  it('shows nothing for an answer without evidence', () => {
    const { container } = render(<PubchiEvidence answer={answerWith([])} names={new Map()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('links each item to its post or profile, and shows other public data as text', () => {
    render(
      <PubchiEvidence
        answer={answerWith([
          post,
          { ...post, kind: 'user', label: 'Alice', uri: buildUri(ALICE, 'user') },
          { ...post, kind: 'user', label: 'Me', uri: buildUri(OWNER, 'user') },
          { ...post, kind: 'claim', label: 'A note', uri: `pubky://${ALICE}/pub/example.app/notes/1` },
        ])}
        names={new Map()}
        currentUserPubky={OWNER}
      />,
    );
    expect(screen.getByRole('link', { name: 'Hello Pubky' })).toHaveAttribute('href', `/post/${ALICE}/0035Q0HAH8V60`);
    expect(screen.getByRole('link', { name: 'Alice' })).toHaveAttribute('href', `/profile/${ALICE}`);
    expect(screen.getByRole('link', { name: 'Me' })).toHaveAttribute('href', '/profile');
    expect(screen.getByText('A note')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'A note' })).not.toBeInTheDocument();
    expect(screen.getByText('People (2)')).toBeInTheDocument();
  });

  it('marks only what is known to be in the network of the user', () => {
    render(
      <PubchiEvidence
        answer={answerWith([
          { ...post, label: 'Inside', in_your_graph: true },
          { ...post, label: 'Outside', in_your_graph: false },
          { ...post, label: 'Unknown', in_your_graph: null },
        ])}
        names={new Map()}
      />,
    );
    const marked = screen.getAllByRole('listitem').filter((item) => within(item).queryByText('In your network'));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent('Inside');
  });

  it('names three of the people behind an item and counts all of them', () => {
    render(
      <PubchiEvidence
        answer={answerWith([{ ...post, claimants: [ALICE, OWNER, ...OTHERS], claimant_count: 5 }])}
        names={new Map([[ALICE, 'Alice']])}
        currentUserPubky={OWNER}
      />,
    );
    const [, ...people] = screen.getAllByRole('link');
    expect(people.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Alice', `/profile/${ALICE}`],
      [formatPublicKey({ key: OWNER }), '/profile'],
      [formatPublicKey({ key: OTHERS[0] }), `/profile/${OTHERS[0]}`],
    ]);
    expect(screen.getByText('From 5 accounts')).toBeInTheDocument();
  });

  it('does not repeat an account below its own name', () => {
    const alice = { ...post, kind: 'user' as const, label: 'Alice', uri: buildUri(ALICE, 'user') };
    render(<PubchiEvidence answer={answerWith([{ ...alice, claimants: [ALICE] }])} names={new Map()} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Alice']);
  });

  it('counts one in the singular, for a tag and a post of the same answer', () => {
    const one = { ...post, claimant_count: 1 };
    render(
      <PubchiEvidence
        answer={answerWith([{ ...one, kind: 'tag', label: 'rust' }, one], ['top_posts'])}
        names={new Map()}
      />,
    );
    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText('1 reply')).toBeInTheDocument();
    expect(within(second).getByText('Tagged by 1 person')).toBeInTheDocument();
  });
});
