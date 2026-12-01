import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { LANGUAGE_COOKIE } from '@/i18n/locales';
import portuguese from '../../../../messages/pt-PT.json';
import { GuestLanguageMenu } from './GuestLanguageMenu';

vi.unmock('next-intl');
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`;
  vi.clearAllMocks();
});

it.each([false, true])('changes the guest language in place (footer: %s)', (footer) => {
  render(
    <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
      <GuestLanguageMenu footer={footer} />
    </NextIntlClientProvider>,
  );

  const trigger = screen.getByRole('button', { name: portuguese.Language.title });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.getByRole('menuitemradio', { name: 'Português (Portugal)' })).toBeChecked();
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Português (Brasil)' }));
  expect(document.cookie).toContain(`${LANGUAGE_COOKIE}=pt-BR`);
  expect(refresh).toHaveBeenCalledOnce();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
