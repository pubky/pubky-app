import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { UserController } from '@/controllers/user/user';
import { draftPostPreview } from '@/libs/pubchi/draft-post';
import type { PubchiAnswerV1 } from '@/libs/pubchi/schemas/answer';
import { formatPublicKey } from '@/libs/utils/utils';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiAnswerCard } from './PubchiAnswerCard';

const owner = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const tagger = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

const answer: PubchiAnswerV1 = {
  schema: 'pubchi-answer',
  version: 1,
  bot: owner,
  owner,
  generated_at: 1,
  run_id: 'test-answer',
  purpose: 'ask',
  question: 'Who is active?',
  summary: 'Someone is active.',
  evidence: [
    {
      kind: 'user',
      label: 'Alice',
      uri: buildUri(owner, 'user'),
      claimants: [owner],
      claimant_count: 1,
      in_your_graph: true,
    },
  ],
  sources: [],
  tool_trace_summary: { tools: [], call_count: 0, truncated: false },
  policy_version: 1,
};

vi.mock('@/controllers/user/user', () => ({
  UserController: { getManyDetails: vi.fn(), getOrFetchDetails: vi.fn() },
}));

vi.mock('@/libs/pubchi/flags', () => ({
  isPubchiEnabled: () => true,
}));

vi.mock('@/controllers/pubchi/pubchi', () => ({
  PubchiController: {
    applyTagSuggestion: vi.fn(),
    revertTagSuggestion: vi.fn(),
    getTagSuggestionStatuses: vi.fn(),
    reconcileTagSuggestion: vi.fn(),
    applyDraftPost: vi.fn(),
    rejectDraftPost: vi.fn(),
    revertDraftPost: vi.fn(),
    reconcileDraftPost: vi.fn(),
    getDraftPostStatus: vi.fn(),
  },
}));

function cacheUsers(names: Record<string, string>) {
  vi.mocked(UserController.getManyDetails).mockImplementation(
    async ({ userIds }) =>
      new Map(
        userIds
          .filter((id) => id in names)
          .map((id) => [id, asOpaque<NexusUserDetails>({ id, name: names[id], image: null, indexed_at: 1 })]),
      ),
  );
}

function withTools(tools: string[], overrides: Partial<PubchiAnswerV1> = {}): PubchiAnswerV1 {
  return { ...answer, tool_trace_summary: { tools, call_count: tools.length, truncated: false }, ...overrides };
}

describe('PubchiAnswerCard', () => {
  beforeEach(() => {
    cacheUsers({});
    vi.mocked(UserController.getOrFetchDetails).mockReset().mockResolvedValue(null);
    vi.mocked(PubchiController.getTagSuggestionStatuses).mockReset().mockResolvedValue({});
    vi.mocked(PubchiController.getDraftPostStatus).mockReset().mockResolvedValue('proposed');
    for (const method of [
      PubchiController.applyTagSuggestion,
      PubchiController.revertTagSuggestion,
      PubchiController.reconcileTagSuggestion,
      PubchiController.applyDraftPost,
      PubchiController.rejectDraftPost,
      PubchiController.revertDraftPost,
      PubchiController.reconcileDraftPost,
    ]) {
      vi.mocked(method).mockReset();
    }
  });

  it('reads in order: text, proposal, evidence, sources, scope', () => {
    render(
      <PubchiAnswerCard
        answer={{
          ...draftAnswer(),
          tool_trace_summary: { tools: ['brain', 'knowledge'], call_count: 2, truncated: false },
          scope: { time: null, graph: { kind: 'owner_network', hops: 1 }, filters: [], complete: true },
        }}
        binding={draftBinding()}
        tier="assisted"
      />,
    );
    const parts = [
      'pubchi-answer-text',
      'pubchi-draft-post',
      'pubchi-answer-evidence',
      'pubchi-tool-trace',
      'pubchi-answer-scope',
    ].map((id) => screen.getByTestId(id));
    for (const [index, part] of parts.slice(1).entries()) {
      expect(parts[index].compareDocumentPosition(part)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  describe('evidence', () => {
    it('groups catch-up sections before other evidence and shows the skipped total once', () => {
      render(
        <PubchiAnswerCard
          answer={{
            ...answer,
            tool_trace_summary: { tools: ['what_did_i_miss'], call_count: 1, truncated: true },
            continuation: {
              since: '2026-09-10T06:00:00Z',
              until: '2026-09-10T07:00:00Z',
              complete: false,
              skipped: 12,
            },
            evidence: [
              { ...answer.evidence[0], kind: 'claim', label: 'Unsectioned claim' },
              { ...answer.evidence[0], kind: 'post', label: 'Followed post', section: 'followed_posts' },
              { ...answer.evidence[0], kind: 'post', label: 'Reply', section: 'replies_to_you' },
              { ...answer.evidence[0], kind: 'tag', label: 'bitcoin', section: 'tags_on_you' },
            ],
          }}
          currentUserPubky={owner}
        />,
      );

      expect(screen.getAllByTestId(/^pubchi-evidence-section-/).map((section) => section.dataset.testid)).toEqual([
        'pubchi-evidence-section-followed_posts',
        'pubchi-evidence-section-replies_to_you',
        'pubchi-evidence-section-tags_on_you',
        'pubchi-evidence-section-claim',
      ]);
      expect(screen.getByTestId('pubchi-evidence-section-followed_posts')).toHaveTextContent(
        'Posts from people you follow (1)',
      );
      expect(screen.getAllByText('And 12 more.')).toHaveLength(1);
    });

    it.each([
      [['nexus_influencer'], '5 followers'],
      [['rank_users'], '5 followers'],
      [['rank_tags_recv'], '5 tags received'],
      [['rank_tags_apply'], '5 tags applied'],
      [['nexus_user_tags'], 'Tagged by 5 people'],
      [['get_tag_landscape'], 'Tagged by 5 people'],
      [['tag_landscape'], 'Tagged by 5 people'],
      [['top_posts'], '5 replies'],
      [['recommend'], 'Followed by 5 people you follow'],
      [['stale_follows'], '5 followers'],
      [['unknown_route'], 'From 5 accounts'],
    ])('says what the number counts for %s', (tools, label) => {
      render(
        <PubchiAnswerCard answer={withTools(tools, { evidence: [{ ...answer.evidence[0], claimant_count: 5 }] })} />,
      );
      expect(screen.getByText(label)).toBeInTheDocument();
    });

    it('leaves out a follower count the service does not have, in the list and in the text', () => {
      render(
        <PubchiAnswerCard
          answer={withTools(['stale_follows'], {
            summary: 'Accounts that have gone quiet in this result include Alice (0 followers), Bob (0 followers).',
            evidence: [
              { ...answer.evidence[0], claimant_count: 0 },
              { ...answer.evidence[0], label: 'Bob', claimant_count: 0 },
            ],
          })}
        />,
      );
      expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent(
        'Accounts that have gone quiet in this result include Alice, Bob.',
      );
      expect(screen.getByTestId('pubchi-answer').textContent).not.toMatch(/\d follower/);
    });

    it('keeps a real zero in a ranking', () => {
      render(
        <PubchiAnswerCard
          answer={withTools(['rank_users'], {
            summary: 'Ranked: Alice (0 followers).',
            evidence: [{ ...answer.evidence[0], claimant_count: 0 }],
          })}
        />,
      );
      expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent('Alice (0 followers)');
      expect(screen.getByText('0 followers')).toBeInTheDocument();
    });

    it('shows the other names when one lookup fails, and a short key for the unknown account', async () => {
      cacheUsers({ [tagger]: 'Tina' });
      vi.mocked(UserController.getOrFetchDetails).mockImplementation(async ({ userId }) => {
        if (userId === owner) throw new Error('database closed');
        return null;
      });
      render(
        <PubchiAnswerCard
          answer={withTools(['get_tag_landscape'], {
            evidence: [{ ...answer.evidence[0], kind: 'tag', label: 'rust', claimants: [tagger, owner] }],
          })}
        />,
      );
      expect(await screen.findByRole('link', { name: 'Tina' })).toHaveAttribute('href', `/profile/${tagger}`);
      expect(screen.getByRole('link', { name: formatPublicKey({ key: owner }) })).toBeInTheDocument();
      expect(screen.queryByText(owner)).not.toBeInTheDocument();
    });
  });

  describe('sources and scope', () => {
    it('names sources in plain words and keeps the tool names out', () => {
      render(<PubchiAnswerCard answer={withTools(['rank_tags_apply', 'nexus_user_tags', 'secret_tool'])} />);
      const trace = screen.getByTestId('pubchi-tool-trace');
      expect(trace).toHaveTextContent('Sources: tags and public Pubky data');
      fireEvent.click(within(trace).getByRole('button', { name: /Sources/ }));
      expect(trace).toHaveTextContent('3 lookups.');
      expect(screen.getByTestId('pubchi-run-id')).toHaveTextContent('test-answer');
      expect(screen.getByTestId('pubchi-run-id-copy')).toBeInTheDocument();
      expect(trace.textContent).not.toMatch(/rank_tags|nexus|secret/);
    });

    it('hides sources and citations when the owner turned them off', () => {
      render(
        <PubchiAnswerCard
          answer={withTools(['knowledge'], {
            citations: [{ kind: 'knowledge', title: 'Pubky documentation', url: 'https://docs.pubky.org/guide' }],
          })}
          showSources={false}
        />,
      );
      expect(screen.queryByTestId('pubchi-tool-trace')).not.toBeInTheDocument();
      expect(screen.queryByText('Pubky documentation')).not.toBeInTheDocument();
      expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent('Someone is active.');
    });

    it('omits the sources of an answer that reports none', () => {
      render(<PubchiAnswerCard answer={{ ...answer, evidence: [] }} />);
      expect(screen.queryByTestId('pubchi-tool-trace')).not.toBeInTheDocument();
    });

    it('opens citations in a new tab', () => {
      render(
        <PubchiAnswerCard
          answer={{
            ...answer,
            basis: 'knowledge',
            scope: { time: null, graph: { kind: 'none' }, filters: [], complete: true },
            citations: [
              {
                kind: 'knowledge',
                title: 'Pubky documentation',
                url: 'https://docs.pubky.org/guide',
                snippet: 'Public source',
                corpus_version: '2026-09',
              },
            ],
          }}
        />,
      );
      const link = screen.getByRole('link', { name: 'Pubky documentation' });
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAttribute('target', '_blank');
      expect(screen.getByText('Docs version 2026-09')).toBeInTheDocument();
      expect(screen.queryByTestId('pubchi-answer-scope')).not.toBeInTheDocument();
    });

    it.each([
      [{ kind: 'owner_network', hops: 2 }, 'your network (up to 2 follows away)'],
      [{ kind: 'owner_network', hops: 1 }, 'your network (people you follow)'],
      [{ kind: 'owner_network' }, 'your network'],
      [{ kind: 'whole_graph' }, 'everyone on Pubky'],
    ] as const)('describes the period and the reach of %o', (graph, reach) => {
      render(
        <PubchiAnswerCard
          answer={{
            ...answer,
            scope: {
              time: {
                since_ms: Date.parse('2026-09-03T00:00:00Z'),
                until_ms: Date.parse('2026-09-10T00:00:00Z'),
                label: 'last 7 days (Sep 3–10 UTC)',
                source: 'default',
              },
              graph,
              filters: [],
              complete: true,
            },
          }}
        />,
      );
      expect(screen.getByTestId('pubchi-answer-scope')).toHaveTextContent(
        `Covers ${reach}, Sep 3, 2026 to Sep 10, 2026.`,
      );
    });

    it('says when an answer has no time limit', () => {
      render(
        <PubchiAnswerCard
          answer={{ ...answer, scope: { time: null, graph: { kind: 'whole_graph' }, filters: [], complete: true } }}
        />,
      );
      expect(screen.getByTestId('pubchi-answer-scope')).toHaveTextContent('Covers everyone on Pubky, at any time.');
    });

    it.each([
      ['web', 'From the web'],
      ['knowledge', 'From Pubky docs'],
      ['graph', 'From public Pubky data'],
      ['mixed', 'From more than one source'],
      ['model', "From the model's own knowledge"],
      ['corpus-v2', "Pubchi's answer"],
      [undefined, "Pubchi's answer"],
    ] as const)('renders the %s heading', (basis, heading) => {
      render(<PubchiAnswerCard answer={{ ...answer, basis }} />);
      expect(screen.getByText(heading)).toBeInTheDocument();
    });

    it('shows the catch-up period as a local date', () => {
      const since = '2026-09-10T06:00:00.000Z';
      const local = new Date(since).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      render(
        <PubchiAnswerCard
          answer={{
            ...answer,
            summary: `Since ${since}: 2 new posts from people you follow.`,
            continuation: { since, until: '2026-09-10T07:00:00Z', complete: false, skipped: 0 },
          }}
          cursorSource="device"
        />,
      );
      expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent(`Since ${local}: 2 new posts`);
      expect(screen.getByTestId('pubchi-cursor-status')).toHaveTextContent(
        `Some events since ${local} couldn't be read. Your place is kept, so you can ask again. Your place is saved only on this device.`,
      );
    });
  });

  describe('a user who follows nobody', () => {
    const noEvidence = {
      question: 'Which accounts I follow have gone quiet?',
      summary: 'I found no evidence for this question. Try a news-style phrasing.',
      evidence: [],
    };

    it('says so and links to people to follow', () => {
      render(<PubchiAnswerCard answer={withTools(['stale_follows'], noEvidence)} followsNobody />);
      expect(screen.getByTestId('pubchi-follows-nobody')).toHaveTextContent("You don't follow anyone yet");
      expect(screen.getByRole('link', { name: 'Find people to follow' })).toHaveAttribute('href', '/who-to-follow');
      expect(screen.queryByText(/news-style/)).not.toBeInTheDocument();
    });

    it.each([
      ['the user follows someone', withTools(['stale_follows'], noEvidence), false],
      [
        'the question is not about follows',
        withTools([], { ...noEvidence, question: 'Who is the most followed?' }),
        true,
      ],
      ['there is evidence', withTools(['stale_follows'], { summary: noEvidence.summary }), true],
    ])('keeps the answer when %s', (_reason, given, followsNobody) => {
      render(<PubchiAnswerCard answer={given} followsNobody={followsNobody} />);
      expect(screen.queryByTestId('pubchi-follows-nobody')).not.toBeInTheDocument();
      expect(screen.getByText(/news-style/)).toBeInTheDocument();
    });
  });

  describe('tag suggestions', () => {
    it('names the tag in every button', async () => {
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app', 'rust'])} binding={tagBinding()} tier="assisted" />);
      expect(screen.getByRole('button', { name: 'Approve tag pubky-app' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Approve tag rust' })).toBeEnabled();
      expect(screen.getByRole('link', { name: 'For this profile' })).toHaveAttribute('href', `/profile/${owner}`);
    });

    it('adds a tag, moves focus to the result and offers Revert', async () => {
      vi.mocked(PubchiController.applyTagSuggestion).mockResolvedValue('applied');
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app'])} binding={tagBinding()} tier="assisted" />);
      fireEvent.click(screen.getByTestId('pubchi-tag-approve-0'));

      const status = await screen.findByText('Tag added');
      expect(status.parentElement).toHaveFocus();
      expect(screen.getByRole('button', { name: 'Revert tag pubky-app' })).toBeInTheDocument();
      expect(PubchiController.applyTagSuggestion).toHaveBeenCalledWith('record-1', 0);
    });

    it.each(['read-only', undefined] as const)('never offers Approve on the %s level', (tier) => {
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app'])} binding={tagBinding()} tier={tier} />);
      expect(screen.getByText('pubky-app')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
      const notice = screen.queryByTestId('pubchi-read-only-notice');
      if (tier === undefined) expect(notice).not.toBeInTheDocument();
      else expect(within(notice!).getByRole('link')).toHaveAttribute('href', '/settings/pubchi#tier');
    });

    it('still lets a Read-only user undo a tag that was approved earlier', async () => {
      vi.mocked(PubchiController.getTagSuggestionStatuses).mockResolvedValue({ 0: 'applied' });
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app'])} binding={tagBinding()} tier="read-only" />);
      expect(await screen.findByRole('button', { name: 'Revert tag pubky-app' })).toBeInTheDocument();
      expect(screen.queryByTestId('pubchi-read-only-notice')).not.toBeInTheDocument();
    });

    it('renders a tag that already exists without actions', () => {
      const given = tagAnswer(['pubky-app']);
      given.tag_suggestions![0].already_applied = true;
      render(<PubchiAnswerCard answer={given} tier="assisted" />);
      expect(screen.getByTestId('pubchi-tag-already-applied-0')).toHaveTextContent('Already applied');
      expect(within(screen.getByTestId('pubchi-tag-suggestion-0')).queryByRole('button')).not.toBeInTheDocument();
    });

    it('renders a tag that turned out to exist without actions', async () => {
      vi.mocked(PubchiController.applyTagSuggestion).mockResolvedValue('superseded');
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app'])} binding={tagBinding()} tier="assisted" />);
      fireEvent.click(screen.getByTestId('pubchi-tag-approve-0'));
      await waitFor(() =>
        expect(screen.getByTestId('pubchi-tag-already-applied-0')).toHaveTextContent('Already applied'),
      );
      expect(within(screen.getByTestId('pubchi-tag-suggestion-0')).queryByRole('button')).not.toBeInTheDocument();
    });

    it('offers only Check again for an unknown result', async () => {
      vi.mocked(PubchiController.getTagSuggestionStatuses).mockResolvedValue({ 0: 'reconciliation-pending' });
      vi.mocked(PubchiController.reconcileTagSuggestion).mockResolvedValue('reconciliation-pending');
      render(<PubchiAnswerCard answer={tagAnswer(['pubky-app'])} binding={tagBinding()} tier="assisted" />);
      expect(await screen.findByText(/Couldn't confirm whether this tag was added/)).toBeInTheDocument();
      const row = within(screen.getByTestId('pubchi-tag-suggestion-0'));
      expect(row.getAllByRole('button').map((button) => button.textContent)).toEqual(['Check again']);
    });
  });

  describe('draft posts', () => {
    it('renders draft HTML and links as the text that will be published', () => {
      const content = '<script>alert(1)</script> **bold** javascript:alert(1)\n\nSecond line';
      render(
        <PubchiAnswerCard
          answer={draftAnswer({ content })}
          binding={draftBinding()}
          currentUserPubky={owner}
          tier="assisted"
        />,
      );
      const shown = screen.getByTestId('pubchi-draft-post-content');
      expect(shown.textContent).toBe(content);
      expect(shown.querySelector('script, a, strong')).toBeNull();
      expect(shown).toHaveClass('whitespace-pre-wrap');
    });

    it('says that a draft is a reply and links to the post', () => {
      const parent_uri = buildUri(tagger, 'post', '0035Q0HAH8V60');
      render(<PubchiAnswerCard answer={draftAnswer({ parent_uri })} binding={draftBinding()} tier="assisted" />);
      const card = within(screen.getByTestId('pubchi-draft-post'));
      expect(card.getByText('Draft reply')).toBeInTheDocument();
      expect(card.getByTestId('pubchi-draft-post-parent')).toHaveTextContent('Reply to this post');
      expect(card.getByRole('link', { name: 'this post' })).toHaveAttribute('href', `/post/${tagger}/0035Q0HAH8V60`);
    });

    it('shows the exact title and body of an article', () => {
      const draft = {
        ...draftAnswer().draft_post!,
        kind: 'long' as const,
        content: 'Why keys matter\nFirst paragraph.',
      };
      render(<PubchiAnswerCard answer={draftAnswer(draft)} binding={draftBinding()} tier="assisted" />);
      const { title, body } = draftPostPreview(draft);
      expect(screen.getByText('Draft article')).toBeInTheDocument();
      expect(screen.getByTestId('pubchi-draft-post-title').textContent).toBe(title);
      expect(screen.getByTestId('pubchi-draft-post-content').textContent).toBe(body);
    });

    it('publishes only after Approve and then offers Revert', async () => {
      vi.mocked(PubchiController.applyDraftPost).mockResolvedValue('applied');
      render(<PubchiAnswerCard answer={draftAnswer()} binding={draftBinding()} tier="assisted" />);
      expect(PubchiController.applyDraftPost).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('pubchi-draft-post-approve'));

      expect(await screen.findByText('Published as you')).toBeInTheDocument();
      expect(PubchiController.applyDraftPost).toHaveBeenCalledWith('draft-record');
      expect(PubchiController.rejectDraftPost).not.toHaveBeenCalled();
      expect(screen.getByTestId('pubchi-draft-post-revert')).toBeInTheDocument();
    });

    it('shows a Read-only user the draft without Approve, with the way to change it', async () => {
      render(<PubchiAnswerCard answer={draftAnswer()} binding={draftBinding()} tier="read-only" />);
      expect(screen.getByTestId('pubchi-draft-post-content')).toBeInTheDocument();
      expect(screen.queryByTestId('pubchi-draft-post-approve')).not.toBeInTheDocument();
      expect(screen.getByTestId('pubchi-draft-post-reject')).toBeInTheDocument();
      expect(screen.getByTestId('pubchi-read-only-notice')).toHaveTextContent('Your Pubchi is Read-only right now.');
    });

    it('rejects without publishing', async () => {
      vi.mocked(PubchiController.rejectDraftPost).mockResolvedValue();
      render(<PubchiAnswerCard answer={draftAnswer()} binding={draftBinding()} tier="assisted" />);
      fireEvent.click(screen.getByTestId('pubchi-draft-post-reject'));

      expect(await screen.findByTestId('pubchi-draft-post-rejected')).toHaveTextContent('Rejected');
      expect(PubchiController.applyDraftPost).not.toHaveBeenCalled();
      expect(screen.queryByTestId('pubchi-draft-post-approve')).not.toBeInTheDocument();
    });

    it('offers Check again for an unknown result', async () => {
      vi.mocked(PubchiController.getDraftPostStatus).mockResolvedValue('reconciliation-pending');
      vi.mocked(PubchiController.reconcileDraftPost).mockResolvedValue('reconciliation-pending');
      render(<PubchiAnswerCard answer={draftAnswer()} binding={draftBinding()} tier="assisted" />);
      expect(await screen.findByText(/Couldn't confirm whether this was published/)).toBeInTheDocument();
      expect(screen.getByTestId('pubchi-draft-post-check-again')).toBeInTheDocument();
      expect(screen.queryByTestId('pubchi-draft-post-approve')).not.toBeInTheDocument();
    });
  });
});

function tagAnswer(labels: string[]): PubchiAnswerV1 {
  return {
    ...answer,
    section: 'tag_suggestions',
    target: { kind: 'user', uri: buildUri(owner, 'user'), snapshot_sha256: 'a'.repeat(64) },
    tag_suggestions: labels.map((label) => ({
      label,
      rationale: 'Matches the public profile.',
      evidence: [buildUri(owner, 'user')],
      already_applied: false,
      source: 'vocab' as const,
    })),
  };
}

function tagBinding() {
  return {
    owner,
    bot: owner,
    servedPurpose: 'ask' as const,
    question: answer.question,
    target: { kind: 'user' as const, uri: buildUri(owner, 'user') },
    submitted_at: 1_000,
    recordId: 'record-1',
  };
}

function draftAnswer(overrides: Partial<NonNullable<PubchiAnswerV1['draft_post']>> = {}): PubchiAnswerV1 {
  const evidenceUri = buildUri(owner, 'user');
  return {
    ...answer,
    section: 'draft_post',
    summary: 'A short post you can publish as yourself.',
    evidence: [
      {
        kind: 'user',
        label: 'Owner profile',
        uri: evidenceUri,
        claimants: [],
        claimant_count: 0,
        in_your_graph: true,
      },
    ],
    draft_post: {
      content: 'Pubky keeps public social state on your homeserver.',
      kind: 'short',
      tags: ['pubky-app'],
      rationale: 'Matches the public profile evidence.',
      evidence: [evidenceUri],
      ...overrides,
    },
  };
}

function draftBinding() {
  return {
    owner,
    bot: owner,
    servedPurpose: 'ask' as const,
    question: 'Draft a short post about Pubky',
    submitted_at: Date.now(),
    recordId: 'draft-record',
  };
}
