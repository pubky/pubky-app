import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceMoreMenu } from './ResourceMoreMenu';

const URI = 'https://open.spotify.com/track/5Z01UMMf7V1o0MzF86s6WJ';
const LINK = `${URI}?si=1`;

const mocks = vi.hoisted(() => ({
  isMobile: false,
  requireAuth: vi.fn(),
  shareUrl: vi.fn(),
  copyToClipboard: vi.fn(),
  toastTitles: [] as (string | undefined)[],
}));

vi.mock('@/hooks/useIsMobile/useIsMobile', () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock('@/hooks/useRequireAuth/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: false, requireAuth: mocks.requireAuth }),
}));
vi.mock('@/hooks/useShareUrl/useShareUrl', () => ({
  useShareUrl: (options: { successTitle?: string }) => {
    mocks.toastTitles.push(options.successTitle);
    return { shareUrl: mocks.shareUrl };
  },
}));
vi.mock('@/hooks/useCopyToClipboard/useCopyToClipboard', () => ({
  useCopyToClipboard: (options: { successTitle?: string }) => {
    mocks.toastTitles.push(options.successTitle);
    return { copyToClipboard: mocks.copyToClipboard };
  },
}));

const trigger = () => screen.getByRole('button', { name: 'More options' });
const open = () => {
  const button = trigger();
  fireEvent.pointerDown(button);
  fireEvent.click(button);
};
const rows = () => screen.getAllByRole('menuitem');

describe('ResourceMoreMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMobile = false;
    mocks.toastTitles = [];
    mocks.shareUrl.mockResolvedValue(true);
    mocks.copyToClipboard.mockResolvedValue(true);
  });

  it.each([
    ['muted', true],
    ['default', false],
  ] as const)('opens from the post’s More button on the %s surface', (surface, isMuted) => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} surface={surface} />);

    expect(trigger()).toHaveAttribute('data-testid', 'resource-more-button');
    expect(trigger().classList.contains('bg-card')).toBe(isMuted);
  });

  it('lists what fits a link in the post menu’s rows: its link, its page and its title', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} title="Bohemian Rhapsody" />);

    open();

    await waitFor(() =>
      expect(rows().map((row) => row.textContent)).toEqual(['Copy link', 'Copy link to page', 'Copy title']),
    );
    expect(rows().map((row) => row.getAttribute('data-cy'))).toEqual([
      'resource-menu-action-copy-link',
      'resource-menu-action-copy-page-link',
      'resource-menu-action-copy-title',
    ]);
    expect(mocks.toastTitles).toEqual(expect.arrayContaining(['Link copied to clipboard', 'Title copied']));
  });

  it('has no title row for a card without a title', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} title={null} />);

    open();

    await waitFor(() => expect(rows().map((row) => row.textContent)).toEqual(['Copy link', 'Copy link to page']));
  });

  it('copies the web link, then closes', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} title="Bohemian Rhapsody" />);
    open();

    fireEvent.click(await screen.findByText('Copy link'));

    await waitFor(() => expect(mocks.shareUrl).toHaveBeenCalledWith(LINK));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('copies the URI itself when the resource has no web link', async () => {
    render(<ResourceMoreMenu uri="isbn:9780140328721" linkUrl={null} />);
    open();

    fireEvent.click(await screen.findByText('Copy link'));

    await waitFor(() => expect(mocks.shareUrl).toHaveBeenCalledWith('isbn:9780140328721'));
  });

  it('copies the link to the resource’s page on this app', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} />);
    open();

    fireEvent.click(await screen.findByText('Copy link to page'));

    await waitFor(() =>
      expect(mocks.shareUrl).toHaveBeenCalledWith(
        `${window.location.origin}/resource?${new URLSearchParams({ uri: URI }).toString()}`,
      ),
    );
  });

  it('copies the title', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} title="Bohemian Rhapsody" />);
    open();

    fireEvent.click(await screen.findByText('Copy title'));

    await waitFor(() => expect(mocks.copyToClipboard).toHaveBeenCalledWith('Bohemian Rhapsody'));
    expect(mocks.shareUrl).not.toHaveBeenCalled();
  });

  it('opens without asking to sign in: every row only reads', async () => {
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} />);

    open();

    await screen.findByRole('menu');
    expect(mocks.requireAuth).not.toHaveBeenCalled();
  });

  it('opens as the post menu’s bottom sheet on a phone, its rows as buttons', async () => {
    mocks.isMobile = true;
    render(<ResourceMoreMenu uri={URI} linkUrl={LINK} title="Bohemian Rhapsody" />);

    fireEvent.click(trigger());

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('External resource actions')).toHaveClass('sr-only');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Copy title' }));
    await waitFor(() => expect(mocks.copyToClipboard).toHaveBeenCalledWith('Bohemian Rhapsody'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
