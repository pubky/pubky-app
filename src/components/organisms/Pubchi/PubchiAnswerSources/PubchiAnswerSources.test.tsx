import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildUri } from 'pubky-social-specs';
import { describe, expect, it, vi } from 'vitest';
import { toast } from '@/molecules/Toaster/toast';
import { PubchiAnswerSources, type PubchiAnswerSourcesProps } from './PubchiAnswerSources';

vi.mock('@/molecules/Toaster/toast');

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const AUTHOR = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

const base: PubchiAnswerSourcesProps = {
  runId: 'answer-1',
  trace: { tools: ['top_posts'], call_count: 1, truncated: false },
};

describe('PubchiAnswerSources', () => {
  it('keeps the details closed until the user opens them', () => {
    render(<PubchiAnswerSources {...base} />);
    const toggle = screen.getByRole('button', { name: 'Sources: posts' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('1 lookup.')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('1 lookup.')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByText('1 lookup.')).not.toBeInTheDocument();
  });

  it('lists an address once, also when the answer names it for two versions of a post', () => {
    const post = buildUri(AUTHOR, 'post', '0035Q0HAH8V60');
    render(<PubchiAnswerSources {...base} uris={[post, post]} />);
    fireEvent.click(screen.getByRole('button', { name: /Sources/ }));
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('says when results were left out', () => {
    render(<PubchiAnswerSources {...base} trace={{ tools: ['top_posts'], call_count: 2, truncated: true }} />);
    fireEvent.click(screen.getByRole('button', { name: /Sources/ }));
    expect(screen.getByText('2 lookups. Some results were left out.')).toBeInTheDocument();
  });

  it('says that the model answered by itself when nothing was looked up', () => {
    render(<PubchiAnswerSources {...base} trace={{ tools: [], call_count: 0, truncated: false }} />);
    expect(screen.getByRole('button', { name: 'No sources. The model answered by itself.' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('links to the posts and profiles it read, and shows the full address of anything else as text', () => {
    const post = buildUri(AUTHOR, 'post', '0035Q0HAH8V60');
    const author = buildUri(AUTHOR, 'user');
    const own = buildUri(OWNER, 'user');
    const other = `pubky://${AUTHOR}/pub/example.app/notes/1`;
    render(<PubchiAnswerSources {...base} uris={[post, author, own, other]} currentUserPubky={OWNER} />);
    fireEvent.click(screen.getByRole('button', { name: /Sources/ }));

    // The visible address is shortened, so the title holds all of it.
    expect(screen.getByTitle(post)).toHaveAttribute('href', `/post/${AUTHOR}/0035Q0HAH8V60`);
    expect(screen.getByTitle(author)).toHaveAttribute('href', `/profile/${AUTHOR}`);
    expect(screen.getByTitle(own)).toHaveAttribute('href', '/profile');
    expect(screen.getByText(other)).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('lists the cited pages with their excerpts', () => {
    render(
      <PubchiAnswerSources
        {...base}
        citations={[
          { kind: 'knowledge', title: 'Homeservers', url: 'https://docs.pubky.org/a', snippet: 'Where data lives.' },
          { kind: 'web', title: 'Pubky', url: 'https://pubky.org/' },
        ]}
      />,
    );
    const pages = within(screen.getByRole('list', { name: 'Pages used for this answer' })).getAllByRole('listitem');
    expect(pages.map((page) => page.textContent)).toEqual(['HomeserversWhere data lives.', 'Pubky']);
    expect(within(pages[1]).getByRole('link', { name: 'Pubky' })).toHaveAttribute('href', 'https://pubky.org/');
  });

  it('copies the whole answer ID, which is shown shortened', async () => {
    const user = userEvent.setup();
    const runId = `run-${'a'.repeat(30)}-${'b'.repeat(29)}`;
    render(<PubchiAnswerSources {...base} runId={runId} />);
    await user.click(screen.getByRole('button', { name: /Sources/ }));
    expect(screen.getByText(/^Answer ID: run-a+\.\.\.b+$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy answer ID' }));
    expect(await navigator.clipboard.readText()).toBe(runId);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Copied to clipboard' }));
  });
});
