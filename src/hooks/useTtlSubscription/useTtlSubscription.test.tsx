import { act, render, renderHook } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTtlSubscription } from './useTtlSubscription';
import type { UseTtlSubscriptionOptions } from './useTtlSubscription.types';

// Mock TtlCoordinator
const mockSubscribePost = vi.fn();
const mockUnsubscribePost = vi.fn();
const mockSubscribeUser = vi.fn();
const mockUnsubscribeUser = vi.fn();

vi.mock('@/coordinators/ttl/ttl', () => ({
  TtlCoordinator: {
    getInstance: () => ({
      subscribePost: mockSubscribePost,
      unsubscribePost: mockUnsubscribePost,
      subscribeUser: mockSubscribeUser,
      unsubscribeUser: mockUnsubscribeUser,
    }),
  },
}));

// Mock IntersectionObserver
const originalWindowIntersectionObserver = window.IntersectionObserver;
const originalGlobalIntersectionObserver = global.IntersectionObserver;
let intersectionCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null;
const mockObserve = vi.fn();
const mockUnobserve = vi.fn();
const mockDisconnect = vi.fn();
const mockObserverOptions = vi.fn();

class MockIntersectionObserver {
  constructor(callback: (entries: IntersectionObserverEntry[]) => void, options?: IntersectionObserverInit) {
    intersectionCallback = callback;
    mockObserverOptions(options);
  }

  observe = mockObserve;
  unobserve = mockUnobserve;
  disconnect = mockDisconnect;
}

Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
});

Object.defineProperty(global, 'IntersectionObserver', {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
});

/** Reports an intersection change to the latest observer; a real observer also reports once as it starts observing. */
function simulateVisibility(isIntersecting: boolean) {
  act(() => {
    intersectionCallback?.([{ isIntersecting } as IntersectionObserverEntry]);
  });
}

const onRender = vi.fn();

/** React owns the ref, as in the app: it attaches on mount, detaches on unmount and swaps it when options change. */
function Host(props: UseTtlSubscriptionOptions) {
  onRender();
  const { ref } = useTtlSubscription(props);
  return <div ref={ref} />;
}

function mount(props: UseTtlSubscriptionOptions) {
  const view = render(<Host {...props} />);
  return {
    rerender: (next: UseTtlSubscriptionOptions) => view.rerender(<Host {...next} />),
    unmount: view.unmount,
  };
}

describe('useTtlSubscription', () => {
  afterAll(() => {
    Object.defineProperty(window, 'IntersectionObserver', {
      writable: true,
      configurable: true,
      value: originalWindowIntersectionObserver,
    });
    Object.defineProperty(global, 'IntersectionObserver', {
      writable: true,
      configurable: true,
      value: originalGlobalIntersectionObserver,
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    intersectionCallback = null;
  });

  afterEach(() => {
    vi.clearAllMocks();
    intersectionCallback = null;
  });

  describe('Initialization', () => {
    it('should return a ref callback', () => {
      const { result } = renderHook(() => useTtlSubscription({ type: 'post', id: 'author123:post456' }));

      expect(typeof result.current.ref).toBe('function');
    });

    it.each([
      { type: 'post', id: null },
      { type: 'post', id: undefined },
      { type: 'post', id: '' },
      { type: 'user', id: null },
      { type: 'user', id: undefined },
      { type: 'user', id: '' },
    ] as const)('should not observe or subscribe a $type without an id ($id)', ({ type, id }) => {
      mount({ type, id });
      simulateVisibility(true);

      expect(mockObserve).not.toHaveBeenCalled();
      expect(mockSubscribePost).not.toHaveBeenCalled();
      expect(mockSubscribeUser).not.toHaveBeenCalled();
    });
  });

  describe('Post Subscriptions', () => {
    it('should subscribe post when element becomes visible', () => {
      mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author123:post456' });
      expect(mockSubscribeUser).not.toHaveBeenCalled();
    });

    it('should handle malformed ID without colon', () => {
      mount({ type: 'post', id: 'malformed-id-without-colon' });
      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'malformed-id-without-colon' });
      expect(mockSubscribeUser).not.toHaveBeenCalled();
    });

    it('should unsubscribe post when element leaves viewport', () => {
      mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);
      simulateVisibility(false);

      expect(mockUnsubscribePost).toHaveBeenCalledWith({ compositePostId: 'author123:post456' });
    });
  });

  describe('User Subscriptions', () => {
    it('should subscribe user when element becomes visible', () => {
      mount({ type: 'user', id: 'user123' });
      simulateVisibility(true);

      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: 'user123' });
      expect(mockSubscribePost).not.toHaveBeenCalled();
    });

    it('should unsubscribe user when element leaves viewport', () => {
      mount({ type: 'user', id: 'user123' });
      simulateVisibility(true);
      simulateVisibility(false);

      expect(mockUnsubscribeUser).toHaveBeenCalledWith({ pubky: 'user123' });
    });
  });

  describe('ID Changes While Visible', () => {
    it('should handle post ID changes while visible - unsubscribes old, subscribes new', () => {
      const { rerender } = mount({ type: 'post', id: 'author1:post1' });
      simulateVisibility(true);
      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author1:post1' });
      vi.clearAllMocks();

      rerender({ type: 'post', id: 'author2:post2' });
      expect(mockUnsubscribePost).toHaveBeenCalledWith({ compositePostId: 'author1:post1' });
      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledTimes(1);
      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author2:post2' });
    });

    it('should handle user ID changes while visible - unsubscribes old, subscribes new', () => {
      const { rerender } = mount({ type: 'user', id: 'user1' });
      simulateVisibility(true);
      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: 'user1' });
      vi.clearAllMocks();

      rerender({ type: 'user', id: 'user2' });
      expect(mockUnsubscribeUser).toHaveBeenCalledWith({ pubky: 'user1' });
      simulateVisibility(true);

      expect(mockSubscribeUser).toHaveBeenCalledTimes(1);
      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: 'user2' });
    });

    it('should not double-subscribe when ID remains the same', () => {
      const { rerender } = mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);
      rerender({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledTimes(1);
      expect(mockUnsubscribePost).not.toHaveBeenCalled();
    });
  });

  describe('Prop Changes', () => {
    it('should switch subscriptions when type changes while visible', () => {
      const { rerender } = mount({ type: 'post', id: 'author1:post1' });
      simulateVisibility(true);
      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author1:post1' });
      vi.clearAllMocks();

      rerender({ type: 'user', id: 'user1' });
      simulateVisibility(true);

      expect(mockUnsubscribePost).toHaveBeenCalledWith({ compositePostId: 'author1:post1' });
      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: 'user1' });
    });

    it('should not subscribe when ID changes while hidden', () => {
      const { rerender } = mount({ type: 'post', id: 'author1:post1' });
      rerender({ type: 'post', id: 'author2:post2' });

      expect(mockSubscribePost).not.toHaveBeenCalled();
      expect(mockUnsubscribePost).not.toHaveBeenCalled();

      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledTimes(1);
      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author2:post2' });
    });
  });

  describe('Rapid Enter/Leave Viewport', () => {
    it.each(['post', 'user'] as const)('should end subscribed after rapid toggles ending visible (%s)', (type) => {
      mount({ type, id: type === 'post' ? 'author123:post456' : 'user123' });
      for (const visible of [true, false, true, false, true]) simulateVisibility(visible);

      const subscribe = type === 'post' ? mockSubscribePost : mockSubscribeUser;
      const unsubscribe = type === 'post' ? mockUnsubscribePost : mockUnsubscribeUser;
      expect(subscribe).toHaveBeenCalledTimes(3);
      expect(unsubscribe).toHaveBeenCalledTimes(2);
    });

    it('should not leak subscriptions after rapid toggles ending hidden', () => {
      const { unmount } = mount({ type: 'post', id: 'author123:post456' });
      for (const visible of [true, false, true, false]) simulateVisibility(visible);
      expect(mockSubscribePost).toHaveBeenCalledTimes(2);
      expect(mockUnsubscribePost).toHaveBeenCalledTimes(2);
      mockUnsubscribePost.mockClear();

      unmount();

      expect(mockUnsubscribePost).not.toHaveBeenCalled();
      expect(mockUnsubscribeUser).not.toHaveBeenCalled();
    });

    it('should maintain correct subscription count after rapid toggles', () => {
      mount({ type: 'user', id: 'user123' });
      for (let i = 0; i < 10; i++) {
        simulateVisibility(true);
        simulateVisibility(false);
      }

      expect(mockSubscribeUser).toHaveBeenCalledTimes(10);
      expect(mockUnsubscribeUser).toHaveBeenCalledTimes(10);
    });
  });

  describe('Unmount While Visible', () => {
    it('should unsubscribe post on unmount while visible', () => {
      const { unmount } = mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);
      mockUnsubscribePost.mockClear();

      unmount();

      expect(mockUnsubscribePost).toHaveBeenCalledWith({ compositePostId: 'author123:post456' });
      expect(mockDisconnect).toHaveBeenCalled();
    });

    it('should unsubscribe user on unmount while visible', () => {
      const { unmount } = mount({ type: 'user', id: 'user123' });
      simulateVisibility(true);
      mockUnsubscribeUser.mockClear();

      unmount();

      expect(mockUnsubscribeUser).toHaveBeenCalledWith({ pubky: 'user123' });
    });

    it('should not call extra unsubscribe on unmount when already hidden', () => {
      const { unmount } = mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);
      simulateVisibility(false);
      mockUnsubscribePost.mockClear();

      unmount();

      expect(mockUnsubscribePost).not.toHaveBeenCalled();
      expect(mockUnsubscribeUser).not.toHaveBeenCalled();
    });
  });

  describe('Enabled Flag', () => {
    it('should neither observe nor subscribe when enabled is false', () => {
      mount({ type: 'post', id: 'author123:post456', enabled: false });
      simulateVisibility(true);

      expect(mockObserve).not.toHaveBeenCalled();
      expect(mockSubscribePost).not.toHaveBeenCalled();
    });

    it('should disconnect and unsubscribe when enabled changes from true to false', () => {
      const { rerender } = mount({ type: 'post', id: 'author123:post456', enabled: true });
      simulateVisibility(true);
      expect(mockSubscribePost).toHaveBeenCalled();
      vi.clearAllMocks();

      rerender({ type: 'post', id: 'author123:post456', enabled: false });

      expect(mockDisconnect).toHaveBeenCalled();
      expect(mockUnsubscribePost).toHaveBeenCalledWith({ compositePostId: 'author123:post456' });
      expect(mockObserve).not.toHaveBeenCalled();
    });

    it('should subscribe once enabled changes from false to true and the element is visible', () => {
      const { rerender } = mount({ type: 'user', id: 'user123', enabled: false });
      rerender({ type: 'user', id: 'user123', enabled: true });
      expect(mockObserve).toHaveBeenCalledTimes(1);

      simulateVisibility(true);

      expect(mockSubscribeUser).toHaveBeenCalledWith({ pubky: 'user123' });
    });
  });

  describe('Configuration Options', () => {
    it('should observe 200px around the viewport by default', () => {
      mount({ type: 'post', id: 'author123:post456' });

      expect(mockObserverOptions).toHaveBeenCalledWith({ root: null, rootMargin: '200px 0px 200px 0px', threshold: 0 });
    });

    it('should pass a custom rootMargin and threshold to the observer', () => {
      mount({ type: 'user', id: 'user123', rootMargin: '100px 0px', threshold: 0.5 });

      expect(mockObserverOptions).toHaveBeenCalledWith({ root: null, rootMargin: '100px 0px', threshold: 0.5 });
    });
  });

  describe('Renders', () => {
    it('renders its host once: attaching the element and entering the viewport set no state', () => {
      mount({ type: 'post', id: 'author123:post456' });
      simulateVisibility(true);

      expect(mockSubscribePost).toHaveBeenCalledWith({ compositePostId: 'author123:post456' });
      expect(onRender).toHaveBeenCalledTimes(1);
    });
  });
});
