import { render } from '@testing-library/react';
import * as intl from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { LanguageSync } from './LanguageSync';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  refresh.mockClear();
});

it('coalesces language changes received offline and cancels the pending refresh on unmount', () => {
  let deliver: (event: { data: string }) => void = () => {};
  class Channel {
    set onmessage(handler: typeof deliver) {
      deliver = handler;
    }
    close() {}
  }
  vi.stubGlobal('BroadcastChannel', Channel);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { unmount } = render(<LanguageSync />);
  deliver({ data: 'tr' });
  deliver({ data: 'pt-PT' });
  expect(refresh).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  expect(refresh).toHaveBeenCalledOnce();
  online.mockReturnValue(false);
  deliver({ data: 'es' });
  unmount();
  window.dispatchEvent(new Event('online'));
  expect(refresh).toHaveBeenCalledOnce();
});

it('updates the existing Plausible script attribute after a language switch', () => {
  const locale = vi.spyOn(intl, 'useLocale').mockReturnValue('en-US');
  const script = document.createElement('script');
  script.setAttribute('event-locale', 'en-US');
  document.head.appendChild(script);
  try {
    const view = render(<LanguageSync />);
    locale.mockReturnValue('pt-PT');
    view.rerender(<LanguageSync />);
    expect(script).toHaveAttribute('event-locale', 'pt-PT');
    expect(document.querySelectorAll('script[event-locale]')).toHaveLength(1);
  } finally {
    script.remove();
  }
});
