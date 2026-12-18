import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import turkish from '../../../../messages/tr.json';
import { SignInHeader } from './SignIn';

vi.unmock('next-intl');

it('lets Turkish place the brand before the sign-in instruction', () => {
  render(
    <NextIntlClientProvider locale="tr" messages={turkish} timeZone="UTC">
      <SignInHeader />
    </NextIntlClientProvider>,
  );

  const heading = screen.getByRole('heading', { level: 1, name: 'Pubky hesabınıza giriş yapın.' });
  expect(heading.querySelector('span')).toHaveTextContent('Pubky');
  expect(screen.getByText('Pubky Ring').parentElement).toHaveTextContent(
    'Oturum açmak için Pubky Ring veya Bitkit ile erişime izin verin.',
  );
});
