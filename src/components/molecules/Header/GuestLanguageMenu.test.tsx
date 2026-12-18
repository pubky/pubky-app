import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import portuguese from '../../../../messages/pt-PT.json';
import { GuestLanguageMenu } from './GuestLanguageMenu';

vi.unmock('next-intl');
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([false, true])('changes the guest language in place (footer: %s)', async (footer) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  render(
    <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
      <GuestLanguageMenu footer={footer} />
    </NextIntlClientProvider>,
  );

  const trigger = screen.getByRole('button', { name: portuguese.Language.title });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const active = screen.getByRole('menuitemradio', { name: 'Português (Portugal)', checked: true });
  await waitFor(() => expect(active).toHaveFocus());
  expect(screen.queryByRole('menuitemradio', { name: 'Português (Brasil)' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Español' }));
  expect(fetch).toHaveBeenCalledWith('/api/language', expect.objectContaining({ body: JSON.stringify('es') }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
