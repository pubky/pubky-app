import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
  });

  it('distinguishes both Portuguese variants and persists a manual choice at the origin root', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguagePicker />
      </NextIntlClientProvider>,
    );
    const trigger = screen.getByRole('combobox', { name: /Selecionar idioma/ });
    expect(trigger).toHaveTextContent('Português (Portugal)');
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('option', { name: 'Português (Brasil)' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/language', expect.objectContaining({ body: JSON.stringify('pt-BR') })),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
  it('opens a sheet on mobile and names the active language to assistive technology', async () => {
    vi.stubGlobal('innerWidth', 390);
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguagePicker />
      </NextIntlClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Selecionar idioma.*Português \(Portugal\)/ }));
    const choice = screen.getByRole('button', { name: 'Português (Brasil)' });
    expect(choice).toHaveTextContent('🇧🇷');
    fireEvent.click(choice);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
