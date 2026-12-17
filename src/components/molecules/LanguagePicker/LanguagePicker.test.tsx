import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGE_COOKIE } from '@/i18n/locales';
import portuguese from '../../../../messages/pt-PT.json';
import { LanguagePicker } from './LanguagePicker';

vi.unmock('next-intl');
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

describe('Language selector in Settings', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  });
  afterEach(() => {
    refresh.mockClear();
    document.cookie = LANGUAGE_COOKIE + '=; Path=/; Max-Age=0';
    vi.unstubAllGlobals();
  });

  it('marks the active language and switches language using the keyboard', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguagePicker />
      </NextIntlClientProvider>,
    );
    const trigger = screen.getByRole('button', { name: /Selecionar idioma/ });
    expect(trigger).toHaveTextContent('Português (Portugal)');
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    const active = screen.getByRole('menuitemradio', { name: 'Português (Portugal)', checked: true });
    await waitFor(() => expect(active).toHaveFocus());
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).not.toContainEqual(
      expect.stringContaining('Brasil'),
    );
    const choice = screen.getByRole('menuitemradio', { name: 'Español', checked: false });
    await user.keyboard('esp');
    await waitFor(() => expect(choice).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/language', expect.objectContaining({ body: JSON.stringify('es') })),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
  it('restores keyboard focus while saving and only reopens after the request settles', async () => {
    const save = Promise.withResolvers<Response>();
    vi.mocked(fetch).mockReturnValueOnce(save.promise);
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguagePicker />
      </NextIntlClientProvider>,
    );

    const trigger = screen.getByRole('button', { name: /Selecionar idioma/ });
    await user.tab();
    await user.keyboard('{ArrowDown}{End}{Enter}');
    expect(fetch).toHaveBeenCalledWith('/api/language', expect.objectContaining({ body: JSON.stringify('id') }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard('{ArrowDown}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await act(async () => save.resolve(new Response(null, { status: 204 })));
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menu')).toBeVisible();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('opens a sheet on mobile and names the active language to assistive technology', async () => {
    vi.stubGlobal('innerWidth', 390);
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguagePicker />
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Selecionar idioma.*Português \(Portugal\)/ }));
    expect(screen.getByRole('button', { pressed: true })).toHaveAccessibleName('Português (Portugal)');
    expect(screen.queryByRole('button', { name: 'Português (Brasil)' })).not.toBeInTheDocument();
    const choice = screen.getByRole('button', { name: 'Español' });
    expect(choice).toHaveTextContent('🇪🇸');
    fireEvent.click(choice);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
