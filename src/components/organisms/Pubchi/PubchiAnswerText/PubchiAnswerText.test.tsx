import { render, screen } from '@testing-library/react';
import { buildUri } from 'pubky-social-specs';
import { describe, expect, it, vi } from 'vitest';
import { formatPublicKey } from '@/libs/utils/utils';
import { PubchiAnswerText } from './PubchiAnswerText';

const key = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const post = buildUri(key, 'post', '0035Q0HAH8V60');

describe('PubchiAnswerText', () => {
  it('renders bold text and lists as elements', () => {
    const { container } = render(<PubchiAnswerText text={'**Top tags**\n\n- bitcoin\n- nostr\n\n1. first'} />);
    expect(container.querySelector('strong')).toHaveTextContent('Top tags');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['bitcoin', 'nostr', 'first']);
  });

  it('links web pages in a new tab and Pubky objects inside the App', () => {
    render(<PubchiAnswerText text={`See [the guide](https://docs.pubky.org/guide) and [this post](${post}).`} />);
    expect(screen.getByRole('link', { name: 'the guide' })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'this post' })).toHaveAttribute('href', `/post/${key}/0035Q0HAH8V60`);
  });

  it('turns written keys and addresses into short links, with a name when it is known', () => {
    const { rerender } = render(<PubchiAnswerText text={`Ask pubky:${key}, who wrote ${post}.`} />);
    const [person, thread] = screen.getAllByRole('link');
    expect(person).toHaveAttribute('href', `/profile/${key}`);
    expect(person).toHaveTextContent(formatPublicKey({ key }));
    expect(thread).toHaveAttribute('href', `/post/${key}/0035Q0HAH8V60`);
    expect(screen.queryByText(new RegExp(key))).not.toBeInTheDocument();

    rerender(<PubchiAnswerText text={`Ask pubky:${key}.`} names={new Map([[key, 'Alice']])} />);
    expect(screen.getByRole('link', { name: 'Alice' })).toBeInTheDocument();
  });

  it('never creates HTML, images, headings or unsafe links from the text', () => {
    const { container } = render(
      <PubchiAnswerText
        text={
          '# Big\n\n<img src=x onerror=alert(1)><script>alert(1)</script>\n\n[run](javascript:alert(1)) [data](data:text/html,x) ![pic](https://evil.example/p.png)'
        }
      />,
    );
    expect(container.querySelector('h1, img, script, iframe')).toBeNull();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container).toHaveTextContent('run');
  });

  it('leaves longer text that only starts like a key alone', () => {
    const token = `pubky://${'answer'.repeat(20)}`;
    render(<PubchiAnswerText text={token} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent(token);
  });

  it('does not link private Pubky addresses', () => {
    render(<PubchiAnswerText text={`[notes](pubky://${key}/priv/app.pubchi/v1/context.json)`} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows ISO timestamps as local dates and leaves addresses alone', () => {
    const stamp = '2026-09-10T06:00:00.000Z';
    const local = new Date(stamp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    render(<PubchiAnswerText text={`Since ${stamp}: nothing. [log](https://example.com/?since=${stamp})`} />);
    expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent(`Since ${local}: nothing.`);
    expect(screen.getByRole('link')).toHaveAttribute('href', `https://example.com/?since=${stamp}`);
  });

  it('uses the interface language for dates', async () => {
    vi.resetModules();
    vi.doUnmock('next-intl');
    const { NextIntlClientProvider } = await import('next-intl');
    const { PubchiAnswerText: Localized } = await import('./PubchiAnswerText');
    const stamp = '2026-09-10T06:00:00Z';
    const local = new Date(stamp).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
    render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <Localized text={`Since ${stamp}`} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('pubchi-answer-text')).toHaveTextContent(`Since ${local}`);
  });
});
