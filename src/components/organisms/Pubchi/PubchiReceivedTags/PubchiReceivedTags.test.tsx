import { render, screen, within } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserController } from '@/controllers/user/user';
import type { QueryResultV1 } from '@/libs/pubchi/schemas/query';
import { formatPublicKey } from '@/libs/utils/utils';
import type { NexusUserDetails } from '@/services/nexus/nexus.types';
import { asOpaque } from '@/test-utils/type-assertions';
import { PubchiReceivedTags } from './PubchiReceivedTags';

vi.mock('@/controllers/user/user', () => ({
  UserController: { getManyDetails: vi.fn(), getOrFetchDetails: vi.fn() },
}));

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const TAGGERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((letter) => letter + OWNER.slice(1));

/** The service sends one row per tagger. */
function result(label: string, taggers: string[], count: number): QueryResultV1 {
  return {
    schema: 'pubchi-query-result',
    version: 1,
    bot: OWNER,
    owner: OWNER,
    generated_at: 1,
    run_id: 'query-1',
    purpose: 'who-tagged-me',
    scope_owner: OWNER,
    items: taggers.map((tagger) => ({
      label,
      source_uri: buildUri(tagger, 'user'),
      subject_uri: buildUri(OWNER, 'user'),
      claimant_count: count,
    })),
    tool_trace_summary: { tools: ['nexus_user_tags'], call_count: 1, truncated: false },
    policy_version: 1,
  };
}

describe('PubchiReceivedTags', () => {
  beforeEach(() => {
    vi.mocked(UserController.getManyDetails).mockResolvedValue(new Map());
    vi.mocked(UserController.getOrFetchDetails).mockResolvedValue(null);
  });

  it('links five people behind a tag and counts the rest, also those the service did not list', () => {
    render(<PubchiReceivedTags result={result('rust', TAGGERS, 12)} />);
    const row = within(screen.getByRole('listitem'));
    expect(row.getByText('Tagged by 12 people')).toBeInTheDocument();
    expect(row.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
      TAGGERS.slice(0, 5).map((tagger) => `/profile/${tagger}`),
    );
    expect(row.getByText('and 7 more')).toBeInTheDocument();
  });

  it('counts no one else when everyone is shown', () => {
    render(<PubchiReceivedTags result={result('rust', TAGGERS.slice(0, 5), 5)} />);
    expect(screen.getAllByRole('link')).toHaveLength(5);
    expect(screen.queryByText(/more$/)).not.toBeInTheDocument();
  });

  it('shows the name of a known person, and a short key until a name is known', async () => {
    const [known, unknown] = TAGGERS;
    vi.mocked(UserController.getManyDetails).mockResolvedValue(
      new Map([[known, asOpaque<NexusUserDetails>({ id: known, name: 'Ada', image: null, indexed_at: 1 })]]),
    );
    render(<PubchiReceivedTags result={result('rust', [known, unknown, OWNER], 3)} currentUserPubky={OWNER} />);

    expect(await screen.findByRole('link', { name: 'Ada' })).toHaveAttribute('href', `/profile/${known}`);
    expect(screen.getByRole('link', { name: formatPublicKey({ key: unknown }) })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: formatPublicKey({ key: OWNER }) })).toHaveAttribute('href', '/profile');
  });

  it('says that nobody tagged the user, and still where it looked', () => {
    render(<PubchiReceivedTags result={result('rust', [], 0)} />);
    expect(screen.getByText('Nobody has tagged you yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(/most used first/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sources: tags' })).toBeInTheDocument();
  });
});
