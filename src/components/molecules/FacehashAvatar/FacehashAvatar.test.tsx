import { render } from '@testing-library/react';
import { stringHash } from 'facehash';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTagDayPalette } from '@/libs/utils/tagPalette';
import { asOpaque } from '@/test-utils/type-assertions';
import { FacehashAvatar } from './FacehashAvatar';
import { FACEHASH_AVATAR_COLORS } from './FacehashAvatar.constants';

function renderAvatar(seed: string) {
  const { container } = render(<FacehashAvatar seed={seed} initial="A" />);
  const avatar = container.querySelector<HTMLElement>('[data-facehash]');
  if (!avatar) throw new Error('Facehash wrapper not rendered');
  return avatar;
}

describe('FacehashAvatar', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('paints the seed colour through the theme-aware tag palette', () => {
    const seed = 'alice-pubky';
    const color = FACEHASH_AVATAR_COLORS[stringHash(seed) % FACEHASH_AVATAR_COLORS.length];
    const day = getTagDayPalette(color);
    const avatar = renderAvatar(seed);

    expect(avatar).toHaveClass('tag-palette', 'text-background', 'light:text-(--tag-day-label)');
    expect(avatar.style.backgroundColor).toBe('var(--tag-fill)');
    expect(avatar.style.getPropertyValue('--tag-night-fill')).toBe(color);
    expect(avatar.style.getPropertyValue('--tag-day-fill')).toBe(day.background);
    expect(avatar.style.getPropertyValue('--tag-day-label')).toBe(day.label);
  });

  it('gives the same seed the same colour', () => {
    expect(renderAvatar('bob').style.getPropertyValue('--tag-night-fill')).toBe(
      renderAvatar('bob').style.getPropertyValue('--tag-night-fill'),
    );
  });

  it('renders the initial in the mouth', () => {
    const avatar = renderAvatar('carol');
    expect(avatar.querySelector('[data-testid="avatar-fallback-initial"]')).toHaveTextContent('A');
  });

  it('pauses its blink while outside the viewport', () => {
    let report: ((isIntersecting: boolean) => void) | undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          report = (isIntersecting) =>
            this.callback(
              [asOpaque<IntersectionObserverEntry>({ target, isIntersecting })],
              asOpaque<IntersectionObserver>(this),
            );
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const avatar = renderAvatar('dave');

    report?.(false);
    expect(avatar).toHaveAttribute('data-offscreen');
    report?.(true);
    expect(avatar).not.toHaveAttribute('data-offscreen');
  });

  it('runs no endless animation between blinks', () => {
    const avatar = renderAvatar('erin');
    const animated = [...avatar.querySelectorAll<SVGElement | HTMLElement>('*')].filter((e) => e.style.animation);
    expect(animated).toEqual([]);
  });

  it('blinks only while the page-wide blink flags it', () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<FacehashAvatar seed="frank" initial="F" />);
    const avatar = container.querySelector('[data-facehash]');

    expect(avatar).not.toHaveAttribute('data-blink');
    vi.advanceTimersToNextTimer();
    expect(avatar).toHaveAttribute('data-blink');
    vi.advanceTimersToNextTimer();
    expect(avatar).not.toHaveAttribute('data-blink');
    unmount();
  });
});
