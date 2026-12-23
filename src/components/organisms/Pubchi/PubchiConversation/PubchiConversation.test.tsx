import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { buildUri } from 'pubky-social-specs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserController } from '@/controllers/user/user';
import { receivedTagsReply } from '@/libs/pubchi/who-tagged-me';
import type { StoredConversationTurn } from '@/stores/pubchi/pubchi.store';
import es from '../../../../../messages/es.json';
import { PubchiConversation } from './PubchiConversation';

vi.unmock('next-intl');

vi.mock('@/controllers/user/user', () => ({
  UserController: { getManyDetails: vi.fn(), getOrFetchDetails: vi.fn() },
}));

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const LABEL = 'www.example.org/page';

function taggedMe(labels: string[]): StoredConversationTurn[] {
  const items = labels.map((label) => ({
    label,
    source_uri: buildUri(OWNER, 'user'),
    subject_uri: buildUri(OWNER, 'user'),
    claimant_count: 2,
  }));
  return [
    { role: 'user', text: 'Who tagged me?' },
    {
      role: 'assistant',
      text: receivedTagsReply(items),
      basis: 'graph',
      receivedTags: {
        schema: 'pubchi-query-result',
        version: 1,
        bot: OWNER,
        owner: OWNER,
        generated_at: 1,
        run_id: 'tags',
        purpose: 'who-tagged-me',
        scope_owner: OWNER,
        items,
        tool_trace_summary: { tools: ['nexus_user_tags'], call_count: 1, truncated: false },
        policy_version: 1,
      },
    },
  ];
}

function renderInSpanish(turns: StoredConversationTurn[]) {
  render(
    <NextIntlClientProvider locale="es" messages={es} timeZone="UTC">
      <PubchiConversation turns={turns} generation={0} onNew={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe('PubchiConversation', () => {
  beforeEach(() => {
    vi.mocked(UserController.getManyDetails).mockResolvedValue(new Map());
    vi.mocked(UserController.getOrFetchDetails).mockResolvedValue(null);
  });

  it('shows an earlier "Who tagged me?" reply in the language of the user, with its tags as plain text', async () => {
    renderInSpanish([
      ...taggedMe([LABEL]),
      { role: 'user', text: 'Next question' },
      { role: 'assistant', text: 'Next answer' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: es.PubchiQuestions.taggedMe }));

    const reply = await screen.findByTestId('pubchi-evidence');
    expect(reply).toHaveTextContent(es.PubchiReceivedTags.title);
    expect(screen.queryByText(/Tags on your profile/)).not.toBeInTheDocument();
    expect(within(reply).getByText(LABEL)).toBeInTheDocument();
    expect(within(reply).queryByRole('link', { name: LABEL })).not.toBeInTheDocument();
    expect(screen.queryByTestId('pubchi-tool-trace')).not.toBeInTheDocument();
  });

  it('says in the language of the user that nobody tagged them, also without an answer card', async () => {
    renderInSpanish(taggedMe([]));
    expect(await screen.findByTestId('pubchi-empty-query')).toHaveTextContent(es.PubchiReceivedTags.empty);
    expect(screen.queryByText('Nobody has tagged you yet.')).not.toBeInTheDocument();
  });
});
