import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHomeStore } from '@/stores/home/home.store';
import { CONTENT } from '@/stores/home/home.types';
import { useResourceFiltersTab } from './useResourceFiltersTab';

const url = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(url.search) }));
// Whether a Pinakes is configured; on unless a case turns it off
const pinakes = vi.hoisted(() => ({ configured: true }));
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: () => pinakes.configured,
}));

// The layout of the page's feed; Columns unless a case picks Visual
const layout = vi.hoisted(() => ({ isVisualActive: false }));
vi.mock('@/hooks/useFeedLayoutResolution/useFeedLayoutResolution', () => ({
  useFeedLayoutResolution: () => layout,
}));

describe('useResourceFiltersTab', () => {
  beforeEach(() => {
    layout.isVisualActive = false;
    useHomeStore.setState({ content: CONTENT.ALL });
    window.history.replaceState(null, '', '/home');
  });
  afterEach(() => {
    pinakes.configured = true;
    url.search = '';
    window.history.replaceState(null, '', '/');
  });

  it('opens the External resources tab for a URL with its filters', () => {
    url.search = 'kind=event&when=week';
    renderHook(() => useResourceFiltersTab({ feed: true }));

    expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);
  });

  it('opens nothing without Pinakes, where no filter can apply', () => {
    pinakes.configured = false;
    url.search = 'kind=event&when=week&by=hkdrfoddu3rmeucj1mazu4aeg11nxj7uaxybnmots5o9s5hd3t6y';
    renderHook(() => useResourceFiltersTab({ feed: true }));
    renderHook(() => useResourceFiltersTab());

    expect(useHomeStore.getState().content).toBe(CONTENT.ALL);
  });

  it('leaves a feed’s Content alone for Search’s own filters', () => {
    url.search = 'by=hkdrfoddu3rmeucj1mazu4aeg11nxj7uaxybnmots5o9s5hd3t6y&match=all&and=jazz';
    renderHook(() => useResourceFiltersTab({ feed: true }));
    expect(useHomeStore.getState().content).toBe(CONTENT.ALL);

    // Search opens the tab for them
    renderHook(() => useResourceFiltersTab());
    expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);
  });

  it('drops the filters from the URL when another Content is picked', () => {
    url.search = 'kind=event&when=week';
    window.history.replaceState(null, '', '/home?kind=event&when=week&q=x');
    const { rerender } = renderHook(() => useResourceFiltersTab({ feed: true }));
    expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);

    useHomeStore.setState({ content: CONTENT.LINKS });
    rerender();
    expect(window.location.search).toBe('?q=x');
  });

  it.each([[{ feed: true }], [{}]])(
    'keeps the filters when the Visual layout turns the tab into All (%o)',
    (options) => {
      layout.isVisualActive = true;
      url.search = 'kind=music';
      window.history.replaceState(null, '', '/search?tags=bitcoin&kind=music');
      const { rerender } = renderHook(() => useResourceFiltersTab(options));
      expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);

      // What the feed does under Visual, which has no External resources tab
      useHomeStore.setState({ content: CONTENT.ALL });
      rerender();
      expect(window.location.search).toBe('?tags=bitcoin&kind=music');

      // The filters open the tab again in a layout that has it
      layout.isVisualActive = false;
      rerender();
      expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);
      expect(window.location.search).toBe('?tags=bitcoin&kind=music');
    },
  );

  it('leaves the Content at External resources when the last filter is reset under the Visual layout', () => {
    layout.isVisualActive = true;
    url.search = 'kind=music';
    window.history.replaceState(null, '', '/search?tags=bitcoin&kind=music');
    const { rerender } = renderHook(() => useResourceFiltersTab());
    expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);

    // All kinds: Search still lists external resources by it (`Search`)
    url.search = '';
    window.history.replaceState(null, '', '/search?tags=bitcoin');
    rerender();
    expect(useHomeStore.getState().content).toBe(CONTENT.RESOURCES);
    expect(window.location.search).toBe('?tags=bitcoin');
  });

  it('drops the filters when a post type is picked under the Visual layout', () => {
    layout.isVisualActive = true;
    url.search = 'kind=music';
    window.history.replaceState(null, '', '/search?tags=bitcoin&kind=music');
    const { rerender } = renderHook(() => useResourceFiltersTab());
    useHomeStore.setState({ content: CONTENT.ALL });
    rerender();

    useHomeStore.setState({ content: CONTENT.IMAGES });
    rerender();
    expect(window.location.search).toBe('?tags=bitcoin');
  });
});
