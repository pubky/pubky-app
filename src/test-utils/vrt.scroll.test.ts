import { afterEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { scrollElementToEnd } from '@/test-utils/vrt.scroll';

const originalIntersectionObserver = globalThis.IntersectionObserver;

function mountScroller(testId?: string) {
  const element = document.createElement('div');
  let scrollTop = 0;
  Object.defineProperty(element, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  Object.defineProperty(element, 'scrollHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => 200 });
  if (testId) {
    const sentinel = document.createElement('div');
    sentinel.dataset.testid = testId;
    element.appendChild(sentinel);
  }
  document.body.appendChild(element);
  return element;
}

function deliverIntersection(isIntersecting: boolean) {
  return class {
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => {
        this.callback(
          [asOpaque<IntersectionObserverEntry>({ isIntersecting, target })],
          asOpaque<IntersectionObserver>(this),
        );
      });
    }
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  globalThis.IntersectionObserver = originalIntersectionObserver;
});

describe('scrollElementToEnd', () => {
  it('scrolls to the end and resolves once the sentinel intersects', async () => {
    const parent = document.createElement('div');
    const element = mountScroller('who-tagged-expanded-list-sentinel');
    parent.appendChild(element);
    document.body.appendChild(parent);
    let bubbled = 0;
    parent.addEventListener('scroll', () => {
      bubbled += 1;
    });
    vi.stubGlobal('IntersectionObserver', deliverIntersection(true));

    await scrollElementToEnd(element);

    expect(element.scrollTop).toBe(element.scrollHeight);
    expect(bubbled).toBeGreaterThanOrEqual(2);
  });

  it('watches an explicit sentinel instead of the first matching test id', async () => {
    const element = mountScroller('decoy-sentinel');
    const sentinel = document.createElement('div');
    element.appendChild(sentinel);
    let observed: Element | null = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          observed = target;
          queueMicrotask(() => {
            this.callback(
              [asOpaque<IntersectionObserverEntry>({ isIntersecting: true, target })],
              asOpaque<IntersectionObserver>(this),
            );
          });
        }
        unobserve() {}
        disconnect() {}
      },
    );

    await scrollElementToEnd(element, { sentinel });

    expect(observed).toBe(sentinel);
  });

  it('resolves without waiting when the sentinel is already gone', async () => {
    const element = mountScroller();
    const sentinel = document.createElement('div');

    await scrollElementToEnd(element, { sentinel });

    expect(element.scrollTop).toBe(element.scrollHeight);
  });

  it('resolves when the sentinel unmounts before it intersects', async () => {
    const element = mountScroller('list-sentinel');
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe(target: Element) {
          target.remove();
        }
        unobserve() {}
        disconnect() {}
      },
    );

    await scrollElementToEnd(element);

    expect(element.scrollTop).toBe(element.scrollHeight);
    expect(element.querySelector('[data-testid="list-sentinel"]')).toBeNull();
  });

  it('scrolls to the end when the container has no sentinel', async () => {
    const element = mountScroller();

    await scrollElementToEnd(element);

    expect(element.scrollTop).toBe(800);
  });

  it('names the scroll position when the sentinel never intersects', async () => {
    const element = mountScroller('list-sentinel');
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );

    await expect(scrollElementToEnd(element)).rejects.toThrow(
      /VRT scroll timed out after 2000ms before the sentinel intersected \(scrollTop=800 shortBy=-200 sentinelOverlap=0\)/,
    );
  });
});
