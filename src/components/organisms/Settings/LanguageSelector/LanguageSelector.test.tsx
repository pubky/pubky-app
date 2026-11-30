import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGE_COOKIE } from '@/i18n/locales';
import portuguese from '../../../../../messages/pt-PT.json';
import { LanguageSelector } from './LanguageSelector';

vi.unmock('next-intl');
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

describe('Language selector in Settings', () => {
  afterEach(() => {
    document.cookie = LANGUAGE_COOKIE + '=; Path=/; Max-Age=0';
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
  });

  it('distinguishes both Portuguese variants and persists a manual choice at the origin root', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    render(
      <NextIntlClientProvider locale="pt-PT" messages={portuguese} timeZone="UTC">
        <LanguageSelector />
      </NextIntlClientProvider>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Selecionar idioma' });
    expect(trigger).toHaveTextContent('Português (Portugal)');
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('option', { name: 'Português (Brasil)' }));
    expect(document.cookie).toContain(LANGUAGE_COOKIE + '=pt-BR');
    expect(refresh).toHaveBeenCalled();
  });
});
