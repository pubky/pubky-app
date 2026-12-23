import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import enUS from '../../../../../messages/en-US.json';
import es from '../../../../../messages/es.json';
import id from '../../../../../messages/id.json';
import ptBR from '../../../../../messages/pt-BR.json';
import ptPT from '../../../../../messages/pt-PT.json';
import tr from '../../../../../messages/tr.json';
import { PubchiReadOnlyNotice } from './PubchiReadOnlyNotice';

vi.unmock('next-intl');

describe('PubchiReadOnlyNotice', () => {
  it('says why nothing can be approved and links to the permission level', () => {
    render(
      <NextIntlClientProvider locale="en-US" messages={enUS} timeZone="UTC">
        <PubchiReadOnlyNotice />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('pubchi-read-only-notice')).toHaveTextContent(
      'Your Pubchi is Read-only right now. Change its permission level to approve this.',
    );
    expect(screen.getByRole('link', { name: 'Change its permission level' })).toHaveAttribute(
      'href',
      '/settings/pubchi#tier',
    );
  });

  it.each(Object.entries({ es, id, 'pt-BR': ptBR, 'pt-PT': ptPT, tr }))(
    'keeps the link inside the sentence in %s',
    (locale, messages) => {
      render(
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
          <PubchiReadOnlyNotice />
        </NextIntlClientProvider>,
      );
      const link = screen.getByRole('link', { name: /\S/ });
      expect(link).toHaveAttribute('href', '/settings/pubchi#tier');
      const sentence = screen.getByTestId('pubchi-read-only-notice').textContent ?? '';
      expect(sentence.length).toBeGreaterThan((link.textContent ?? '').length);
    },
  );
});
