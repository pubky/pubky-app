import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asOpaque } from '@/test-utils/type-assertions';
import { ResourceMap } from './ResourceMap';

type TFakeMapOptions = {
  container: HTMLElement;
  style: string;
  center?: [number, number];
  zoom?: number;
  bounds?: [number, number, number, number];
  interactive?: boolean;
  attributionControl?: unknown;
  cooperativeGestures?: unknown;
  locale?: Record<string, string>;
  transformRequest?: (url: string) => Record<string, unknown>;
};

const mocks = vi.hoisted(() => {
  const state = {
    isVisible: false,
    /** What the map asked the viewport observer for. */
    observed: undefined as { rootMargin?: string } | undefined,
    isLight: false,
    /** Every map made, in order. */
    maps: [] as FakeMap[],
    /** How often the library was asked for a map, made or not. */
    constructions: 0,
    imports: 0,
    setWorkerUrl: vi.fn(),
    /** Set to make the map's constructor throw, as a browser without WebGL does. */
    constructorError: null as Error | null,
    /** Whether the browser gives a WebGL2 context. */
    hasWebGl: true,
    /** Set to make the library itself fail to load. */
    importError: null as Error | null,
    /** Set to make the made map throw while its listeners are set up. */
    setupError: null as Error | null,
  };

  class FakeMap {
    listeners = new Map<string, ((event?: unknown) => void)[]>();
    removed = false;
    fitted: unknown[] = [];
    canvas = document.createElement('canvas');
    /** Each time the canvas was focused: whether its container was still inert, and the options. */
    focused: { inert: boolean; options?: FocusOptions }[] = [];
    constructor(public options: TFakeMapOptions) {
      state.constructions += 1;
      const focus = this.canvas.focus.bind(this.canvas);
      this.canvas.focus = (focusOptions?: FocusOptions) => {
        this.focused.push({ inert: options.container.hasAttribute('inert'), options: focusOptions });
        focus(focusOptions);
      };
      // As the library does: it marks the container and draws into it before WebGL may fail
      options.container.classList.add('maplibregl-map');
      this.canvas.tabIndex = 0;
      options.container.appendChild(this.canvas);
      if (state.constructorError) throw state.constructorError;
      state.maps.push(this);
    }
    getCanvas() {
      return this.canvas;
    }
    on(type: string, listener: (event?: unknown) => void) {
      if (state.setupError) throw state.setupError;
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
      return this;
    }
    fire(type: string, event?: unknown) {
      for (const listener of this.listeners.get(type) ?? []) listener(event);
    }
    remove() {
      this.removed = true;
    }
    getZoom() {
      return this.options.zoom ?? 0;
    }
    fitBounds(...args: unknown[]) {
      this.fitted.push(args);
    }
  }

  class FakeMarker {
    element: HTMLElement;
    lngLat: [number, number] | null = null;
    constructor(options: { element: HTMLElement }) {
      this.element = options.element;
    }
    setLngLat(lngLat: [number, number]) {
      this.lngLat = lngLat;
      return this;
    }
    addTo(map: FakeMap) {
      map.options.container.appendChild(this.element);
      return this;
    }
    remove() {
      this.element.remove();
    }
  }

  return { state, FakeMap, FakeMarker };
});

vi.mock('maplibre-gl', () => {
  mocks.state.imports += 1;
  if (mocks.state.importError) throw mocks.state.importError;
  return { Map: mocks.FakeMap, Marker: mocks.FakeMarker, setWorkerUrl: mocks.state.setWorkerUrl };
});
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('@/hooks/useViewportObserver/useViewportObserver', () => ({
  useViewportObserver: (options?: { rootMargin?: string }) => {
    mocks.state.observed = options;
    return { ref: vi.fn(), isVisible: mocks.state.isVisible };
  },
}));
vi.mock('@/hooks/useThemePreference/useThemePreference', () => ({
  useThemePreference: () => ({ isLightApplied: mocks.state.isLight }),
}));

/** The WebGL2 contexts the app itself asked for. */
const contexts: { loseContext: ReturnType<typeof vi.fn> }[] = [];

const CAFE = { id: 'cafe', point: { lat: 47.3708689, lon: 8.5418241 }, label: 'Conditorei schober' };

const renderMap = (props: Partial<React.ComponentProps<typeof ResourceMap>> = {}) =>
  render(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" {...props} />);

/** The one map made so far, once the library has loaded. */
const madeMap = async () => {
  await waitFor(() => expect(mocks.state.maps).toHaveLength(1));
  return mocks.state.maps[0];
};

describe('ResourceMap', () => {
  beforeEach(() => {
    mocks.state.isVisible = false;
    mocks.state.isLight = false;
    mocks.state.maps.length = 0;
    mocks.state.constructorError = null;
    mocks.state.importError = null;
    mocks.state.setupError = null;
    mocks.state.hasWebGl = true;
    mocks.state.constructions = 0;
    contexts.length = 0;
    // jsdom draws nothing: each canvas asked for a context is given one, or none
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type: string) => {
      if (type !== 'webgl2' || !mocks.state.hasWebGl) return null;
      const loseContext = vi.fn();
      contexts.push({ loseContext });
      return asOpaque<RenderingContext>({
        getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('visibility gate', () => {
    it('loads nothing while the map is off screen: no library, no map, no credit', async () => {
      const importsBefore = mocks.state.imports;
      renderMap();
      await act(async () => {});

      expect(mocks.state.imports).toBe(importsBefore);
      expect(mocks.state.maps).toHaveLength(0);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');
      expect(screen.queryByTestId('resource-map-attribution')).toBeNull();
    });

    it('shows a loading map from the first render, before the viewport is known to show it, loading nothing yet', async () => {
      const importsBefore = mocks.state.imports;
      renderMap();
      await act(async () => {});

      // Not an empty box, which reads as a map that failed
      expect(screen.getByTestId('resource-map-loading')).toBeInTheDocument();
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');
      expect(mocks.state.imports).toBe(importsBefore);
      expect(mocks.state.maps).toHaveLength(0);
    });

    it('counts as on screen only what is in the viewport itself, with no margin around it', () => {
      renderMap();

      expect(mocks.state.observed).toEqual({ rootMargin: '0px' });
    });

    it('makes the map once it is on screen, centred on its point', async () => {
      mocks.state.isVisible = true;
      renderMap();

      const map = await madeMap();
      expect(map.options.container).toBe(screen.getByTestId('resource-map-canvas'));
      expect(map.options.center).toEqual([8.5418241, 47.3708689]);
      expect(map.options.style).toBe('https://tiles.openfreemap.org/styles/dark');
      // The library is told where its worker file is, once
      expect(mocks.state.setWorkerUrl).toHaveBeenCalledTimes(1);
      expect(mocks.state.setWorkerUrl).toHaveBeenCalledWith(expect.stringContaining('maplibre-gl-worker.mjs'));
    });
  });

  describe('layout', () => {
    it('sizes the container the library draws into by its box, not by positioning the library’s stylesheet overrides', async () => {
      mocks.state.isVisible = true;
      renderMap();
      await madeMap();

      // `.maplibregl-map` sets `position: relative` outside any layer, which beats Tailwind's layered
      // `absolute`: an `absolute inset-0` container collapses to no height and the map is not seen
      const canvas = screen.getByTestId('resource-map-canvas');
      expect(canvas).toHaveClass('size-full');
      expect(canvas).not.toHaveClass('absolute');
    });

    it('keeps the library’s own overlays inside the map’s box, under the app’s menus and bars', () => {
      renderMap();

      // The library's gesture hint has a z-index far above the app's scale
      expect(screen.getByTestId('resource-map')).toHaveClass('isolate');
    });

    it('draws a 1px border around the map’s box while it loads and once it is drawn', async () => {
      mocks.state.isVisible = true;
      renderMap();
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'loading');
      expect(screen.getByTestId('resource-map')).toHaveClass('border', 'border-input', 'rounded-md');
      const map = await madeMap();
      act(() => map.fire('load'));
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'ready');
      expect(screen.getByTestId('resource-map')).toHaveClass('border', 'border-input', 'rounded-md');
    });
  });

  describe('what the tile host gets', () => {
    it('sends every map request to the app’s own map route, without credentials or a referrer', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();

      const tile = 'https://tiles.openfreemap.org/planet/20261111_001001_pt/14/8581/5735.pbf';
      expect(map.options.transformRequest?.(tile)).toEqual({
        url: `${window.location.origin}/api/map?p=planet%2F20261111_001001_pt%2F14%2F8581%2F5735.pbf`,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      const font = 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf';
      expect(map.options.transformRequest?.(font)?.url).toBe(
        `${window.location.origin}/api/map?p=fonts%2FNoto%2520Sans%2520Regular%2F0-255.pbf`,
      );
    });

    it('credits the map once it is drawn, each part linked, and draws no second credit of the library’s own', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      expect(screen.queryByTestId('resource-map-attribution')).toBeNull();

      act(() => map.fire('load'));

      const credit = screen.getByTestId('resource-map-attribution');
      expect(credit).toHaveTextContent('OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
      const links = Array.from(credit.querySelectorAll('a')).map((link) => link.getAttribute('href'));
      expect(links).toEqual([
        'https://openfreemap.org',
        'https://www.openmaptiles.org/',
        'https://www.openstreetmap.org/copyright',
      ]);
      expect(map.options.attributionControl).toBe(false);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'ready');
    });
  });

  describe('drawing', () => {
    it('shows its pins and credit and ends the loading map once the style is read, before every tile is', async () => {
      mocks.state.isVisible = true;
      const onZoom = vi.fn();
      renderMap({ markers: [CAFE], mode: 'explore', onZoom });
      const map = await madeMap();
      map.options.zoom = 14;
      expect(screen.getByTestId('resource-map-loading')).toBeInTheDocument();

      // The style is read; the tiles, sprites and fonts (`load`) are still on their way
      act(() => map.fire('style.load'));

      expect(await screen.findByRole('button', { name: 'Conditorei schober' })).toBeInTheDocument();
      expect(screen.queryByTestId('resource-map-loading')).toBeNull();
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'ready');
      expect(screen.getByTestId('resource-map-attribution')).toBeInTheDocument();
      expect(onZoom).toHaveBeenCalledWith(14);

      // The whole first drawing changes nothing more, and tells the zoom only once
      act(() => map.fire('load'));
      expect(onZoom).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Conditorei schober' })).toBeInTheDocument();
    });

    it('still falls back when a tile fails after the style is read, before the map is first drawn whole', async () => {
      mocks.state.isVisible = true;
      renderMap({ mode: 'explore' });
      const map = await madeMap();
      act(() => map.fire('style.load'));
      await screen.findByRole('button', { name: 'Conditorei schober' });

      act(() => map.fire('error', { error: new Error('Failed to fetch') }));

      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Conditorei schober' })).toBeNull();
      await act(async () => {});
      expect(map.removed).toBe(true);
    });
  });

  describe('cleanup', () => {
    it('removes the map when it leaves the screen and makes a new one when it comes back', async () => {
      mocks.state.isVisible = true;
      const { rerender } = renderMap();
      const first = await madeMap();

      mocks.state.isVisible = false;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);

      expect(first.removed).toBe(true);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');
      expect(screen.queryByTestId('resource-map-attribution')).toBeNull();

      mocks.state.isVisible = true;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);
      await waitFor(() => expect(mocks.state.maps).toHaveLength(2));
      expect(mocks.state.maps[1].removed).toBe(false);
    });

    it('removes the map when its card goes away', async () => {
      mocks.state.isVisible = true;
      const { unmount } = renderMap();
      const map = await madeMap();

      unmount();

      expect(map.removed).toBe(true);
    });

    it('makes no map for a card that went away while the library was loading', async () => {
      mocks.state.isVisible = true;
      const { unmount } = renderMap();
      unmount();
      await act(async () => {});

      expect(mocks.state.maps).toHaveLength(0);
    });
  });

  describe('a card’s preview', () => {
    it('cannot be moved, scrolled or focused until it is tapped, so scrolling the page never stops on it', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));

      const canvas = screen.getByTestId('resource-map-canvas');
      expect(canvas).toHaveAttribute('inert');

      fireEvent.click(screen.getByRole('button', { name: 'Interact with the map' }));

      expect(canvas).not.toHaveAttribute('inert');
      expect(screen.queryByRole('button', { name: 'Interact with the map' })).toBeNull();
      // The keyboard goes on to the map itself, not back to the top of the page: once the map is no
      // longer inert (a browser focuses nothing inside an inert part), and without scrolling to it
      expect(map.getCanvas()).toHaveFocus();
      expect(map.focused).toEqual([{ inert: false, options: { preventScroll: true } }]);
    });

    it('asks for two fingers or a modifier key to move the map, so a tapped map does not trap the page’s scroll either', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();

      expect(map.options.cooperativeGestures).toBe(true);
    });

    it('hands the library its own words that show here, exactly as the library writes them in English', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();

      // maplibre-gl's `defaultLocale` entries for the canvas's name and the three gesture hints
      expect(map.options.locale).toEqual({
        'Map.Title': 'Map',
        'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + scroll to zoom the map',
        'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + scroll to zoom the map',
        'CooperativeGesturesHandler.MobileHelpText': 'Use two fingers to move the map',
      });
    });

    it('is a preview again after it left the screen', async () => {
      mocks.state.isVisible = true;
      const { rerender } = renderMap();
      act(() => mocks.state.maps[0]?.fire('load'));
      const first = await madeMap();
      act(() => first.fire('load'));
      fireEvent.click(screen.getByRole('button', { name: 'Interact with the map' }));

      mocks.state.isVisible = false;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);
      mocks.state.isVisible = true;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);
      await waitFor(() => expect(mocks.state.maps).toHaveLength(2));
      act(() => mocks.state.maps[1].fire('load'));

      expect(screen.getByTestId('resource-map-canvas')).toHaveAttribute('inert');
    });

    it('shows its point as a pin that is no control', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));

      const pin = await screen.findByTestId('resource-map-pin');
      expect(map.options.container).toContainElement(pin);
      expect(pin.closest('button')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Conditorei schober' })).toBeNull();
    });
  });

  describe('fallback', () => {
    it('says the map is unavailable where WebGL is, keeps the corner control and credits nothing', async () => {
      mocks.state.isVisible = true;
      mocks.state.constructorError = new Error('Failed to initialize WebGL');
      renderMap({ corner: <button type="button">Open in Maps</button> });

      const fallback = await screen.findByTestId('resource-map-fallback');
      expect(fallback).toHaveTextContent('Map unavailable');
      expect(fallback).toHaveTextContent('47.37087, 8.54182');
      expect(screen.getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();
      expect(screen.queryByTestId('resource-map-attribution')).toBeNull();
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'failed');
      expect(screen.getByTestId('resource-map')).toHaveClass('border', 'border-input', 'rounded-md');
      // What the library left in the container before it failed is gone
      expect(screen.getByTestId('resource-map-canvas')).toBeEmptyDOMElement();
      expect(screen.getByTestId('resource-map-canvas')).not.toHaveClass('maplibregl-map');
    });

    describe('where the browser gives no WebGL2 context', () => {
      const shown = (isVisible: boolean, mode: 'preview' | 'explore') => {
        mocks.state.isVisible = isVisible;
        return <ResourceMap markers={[CAFE]} label="Map of Conditorei schober" mode={mode} />;
      };

      it.each(['preview', 'explore'] as const)(
        'never asks the library for a map (%s), however often it comes on screen: a failed one is never freed',
        async (mode) => {
          mocks.state.hasWebGl = false;
          const { rerender } = render(shown(true, mode));
          for (let entry = 0; entry < 5; entry++) {
            expect(await screen.findByTestId('resource-map-fallback')).toHaveTextContent('Map unavailable');
            rerender(shown(false, mode));
            expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');
            rerender(shown(true, mode));
          }

          expect(mocks.state.constructions).toBe(0);
        },
      );

      it('makes the map on a later return once the browser gives a context again', async () => {
        mocks.state.hasWebGl = false;
        const { rerender } = render(shown(true, 'preview'));
        await screen.findByTestId('resource-map-fallback');

        mocks.state.hasWebGl = true;
        rerender(shown(false, 'preview'));
        rerender(shown(true, 'preview'));

        const map = await madeMap();
        act(() => map.fire('load'));
        expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'ready');
      });

      it('gives back every context it asks for to find out', async () => {
        const { rerender } = render(shown(true, 'preview'));
        await madeMap();
        rerender(shown(false, 'preview'));
        rerender(shown(true, 'preview'));
        await waitFor(() => expect(mocks.state.maps).toHaveLength(2));

        expect(contexts).toHaveLength(2);
        for (const { loseContext } of contexts) expect(loseContext).toHaveBeenCalledTimes(1);
      });
    });

    it('tries again on its return after the library failed to make a map the browser has a context for', async () => {
      mocks.state.isVisible = true;
      mocks.state.constructorError = new Error('Failed to initialize WebGL');
      const { rerender } = renderMap();
      await screen.findByTestId('resource-map-fallback');

      mocks.state.constructorError = null;
      mocks.state.isVisible = false;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);
      mocks.state.isVisible = true;
      rerender(<ResourceMap markers={[CAFE]} label="Map of Conditorei schober" />);

      expect((await madeMap()).removed).toBe(false);
    });

    it('falls back when setting the made map up throws, and removes the map', async () => {
      mocks.state.isVisible = true;
      mocks.state.setupError = new Error('Map is not ready');
      renderMap();

      expect(await screen.findByTestId('resource-map-fallback')).toHaveTextContent('Map unavailable');
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'failed');
      await act(async () => {});
      expect(mocks.state.maps[0].removed).toBe(true);
    });

    it('falls back when the style or a tile fails before the map is drawn, and removes the map', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();

      act(() => map.fire('error', { error: new Error('Failed to fetch') }));

      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();
      await act(async () => {});
      expect(map.removed).toBe(true);
    });

    it('keeps a drawn map when a later tile fails', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));

      act(() => map.fire('error', { error: new Error('Failed to fetch') }));

      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();
      expect(map.removed).toBe(false);
    });

    it('falls back when the browser loses the map’s WebGL context and does not give it back', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));
      vi.useFakeTimers();

      act(() => map.fire('webglcontextlost'));
      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();
      await act(async () => vi.advanceTimersByTime(3000));

      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();
      expect(map.removed).toBe(true);
    });

    it('keeps the map when the context comes back, as it does when the library restarts its workers', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));
      vi.useFakeTimers();

      act(() => map.fire('webglcontextlost'));
      act(() => map.fire('webglcontextrestored'));
      await act(async () => vi.advanceTimersByTime(10_000));

      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();
      expect(map.removed).toBe(false);
    });

    it('waits for the context again once the page is back in view: a page left in the background is not given up on', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));
      vi.useFakeTimers();
      const visibility = vi.spyOn(document, 'visibilityState', 'get');

      // Lost while the page goes to the background; its timers run late or all at once on return
      visibility.mockReturnValue('hidden');
      act(() => map.fire('webglcontextlost'));
      await act(async () => vi.advanceTimersByTime(5000));
      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();

      visibility.mockReturnValue('visible');
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      await act(async () => vi.advanceTimersByTime(1000));
      act(() => map.fire('webglcontextrestored'));
      await act(async () => vi.advanceTimersByTime(10_000));

      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();
      expect(map.removed).toBe(false);
    });

    it('gives up on a context that is still lost once the page has been back in view for a while', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      act(() => map.fire('load'));
      vi.useFakeTimers();
      const visibility = vi.spyOn(document, 'visibilityState', 'get');
      visibility.mockReturnValue('hidden');
      act(() => map.fire('webglcontextlost'));
      // The wait ran out in the background, where it decides nothing
      await act(async () => vi.advanceTimersByTime(5000));

      visibility.mockReturnValue('visible');
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      await act(async () => vi.advanceTimersByTime(1999));
      expect(screen.queryByTestId('resource-map-fallback')).toBeNull();
      await act(async () => vi.advanceTimersByTime(1));

      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();
      expect(map.removed).toBe(true);
    });

    it('fails a map once, however many failures the library tells of', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      let removals = 0;
      const remove = map.remove.bind(map);
      map.remove = () => {
        removals += 1;
        remove();
      };

      const container = map.options.container;
      let stillWhole: boolean | null = null;
      await act(async () => {
        map.fire('error', { error: new Error('tile 1') });
        map.fire('error', { error: new Error('tile 2') });
        // The second failure leaves the map alone until the library is done with it: it is not
        // taken for a map that was never made, whose container is emptied at once
        stillWhole = container.contains(map.getCanvas()) && container.classList.contains('maplibregl-map');
      });

      expect(stillWhole).toBe(true);
      expect(removals).toBe(1);
      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();
    });

    it('removes a failed map only after the library has finished telling of the failure', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const map = await madeMap();
      let removedWhileTelling: boolean | null = null;
      map.on('error', () => {
        removedWhileTelling = map.removed;
      });

      await act(async () => map.fire('error', { error: new Error('Failed to fetch') }));

      expect(removedWhileTelling).toBe(false);
      expect(map.removed).toBe(true);
    });

    it('shows the corner control while the map is off screen and while it loads', async () => {
      const { rerender } = renderMap({ corner: <button type="button">Open in Maps</button> });
      expect(screen.getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();

      mocks.state.isVisible = true;
      rerender(
        <ResourceMap
          markers={[CAFE]}
          label="Map of Conditorei schober"
          corner={<button type="button">Open in Maps</button>}
        />,
      );
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'loading');
      expect(screen.getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();
      await madeMap();
    });
  });

  describe('consent', () => {
    it('asks for no consent: on screen, the map is made and drawn with nothing to press before it', async () => {
      mocks.state.isVisible = true;
      renderMap();
      const box = screen.getByTestId('resource-map');

      // While it loads, the box holds no control at all, and the map is made all the same
      expect(box).toHaveAttribute('data-status', 'loading');
      expect(within(box).queryAllByRole('button')).toHaveLength(0);
      const map = await madeMap();
      expect(map.options.transformRequest?.(String(map.options.style))?.url).toBe(
        `${window.location.origin}/api/map?p=styles%2Fdark`,
      );
      act(() => map.fire('load'));

      // Drawn: its one control moves a map that is already there (the preview's tap)
      expect(box).toHaveAttribute('data-status', 'ready');
      const controls = within(box).getAllByRole('button');
      expect(controls.map((control) => control.getAttribute('aria-label'))).toEqual(['Interact with the map']);
    });
  });

  describe('theme', () => {
    it('draws the light style in the light theme', async () => {
      mocks.state.isVisible = true;
      mocks.state.isLight = true;
      renderMap();

      expect((await madeMap()).options.style).toBe('https://tiles.openfreemap.org/styles/positron');
    });
  });

  describe('a map to explore', () => {
    const HENRICI = { id: 'henrici', point: { lat: 47.3726776, lon: 8.5436817 }, label: 'Henrici' };
    const CLUSTER = {
      id: 'cluster',
      point: { lat: 47.37, lon: 8.54 },
      label: '3 results here',
      count: 3,
      bounds: [8.53, 47.36, 8.55, 47.38] as [number, number, number, number],
    };

    it('fits all its points, can be moved at once and has no tap-to-interact step', async () => {
      mocks.state.isVisible = true;
      renderMap({ markers: [CAFE, HENRICI], mode: 'explore' });
      const map = await madeMap();
      act(() => map.fire('load'));

      expect(map.options.center).toBeUndefined();
      expect(map.options.bounds).toEqual([8.5418241, 47.3708689, 8.5436817, 47.3726776]);
      expect(screen.getByTestId('resource-map-canvas')).not.toHaveAttribute('inert');
      expect(screen.queryByRole('button', { name: 'Interact with the map' })).toBeNull();
    });

    it('stays once drawn when it leaves the screen, so it comes back where the viewer left it', async () => {
      mocks.state.isVisible = true;
      const props = { markers: [CAFE, HENRICI], label: 'Map of results', mode: 'explore' as const };
      const { rerender } = render(<ResourceMap {...props} />);
      const map = await madeMap();
      act(() => map.fire('load'));

      // The viewer scrolls down to the cards under the map, and back
      mocks.state.isVisible = false;
      rerender(<ResourceMap {...props} />);

      expect(map.removed).toBe(false);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'ready');
      expect(screen.getAllByTestId('resource-map-pin')).toHaveLength(2);

      mocks.state.isVisible = true;
      rerender(<ResourceMap {...props} />);
      await act(async () => {});

      expect(mocks.state.maps).toHaveLength(1);
      expect(map.removed).toBe(false);
      expect(map.fitted).toEqual([]);
    });

    it('is still made only on screen, and released when it leaves the screen before it is drawn', async () => {
      const props = { markers: [CAFE, HENRICI], label: 'Map of results', mode: 'explore' as const };
      const { rerender } = render(<ResourceMap {...props} />);
      await act(async () => {});
      expect(mocks.state.maps).toHaveLength(0);

      mocks.state.isVisible = true;
      rerender(<ResourceMap {...props} />);
      const map = await madeMap();

      mocks.state.isVisible = false;
      rerender(<ResourceMap {...props} />);

      expect(map.removed).toBe(true);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');
    });

    it('is tried again on its return to the screen after it failed', async () => {
      mocks.state.isVisible = true;
      const props = { markers: [CAFE, HENRICI], label: 'Map of results', mode: 'explore' as const };
      const { rerender } = render(<ResourceMap {...props} />);
      const map = await madeMap();
      act(() => map.fire('error', { error: new Error('Failed to fetch') }));
      await act(async () => {});
      expect(screen.getByTestId('resource-map-fallback')).toBeInTheDocument();

      mocks.state.isVisible = false;
      rerender(<ResourceMap {...props} />);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');

      mocks.state.isVisible = true;
      rerender(<ResourceMap {...props} />);
      await waitFor(() => expect(mocks.state.maps).toHaveLength(2));
      expect(mocks.state.maps[1].removed).toBe(false);
    });

    it('is released off screen once its WebGL context stays lost, and made again on its return', async () => {
      mocks.state.isVisible = true;
      const props = { markers: [CAFE, HENRICI], label: 'Map of results', mode: 'explore' as const };
      const { rerender } = render(<ResourceMap {...props} />);
      const map = await madeMap();
      act(() => map.fire('load'));
      mocks.state.isVisible = false;
      rerender(<ResourceMap {...props} />);
      vi.useFakeTimers();

      act(() => map.fire('webglcontextlost'));
      await act(async () => vi.advanceTimersByTime(3000));
      await act(async () => vi.advanceTimersByTime(0));

      expect(map.removed).toBe(true);
      expect(screen.getByTestId('resource-map')).toHaveAttribute('data-status', 'idle');

      vi.useRealTimers();
      mocks.state.isVisible = true;
      rerender(<ResourceMap {...props} />);
      await waitFor(() => expect(mocks.state.maps).toHaveLength(2));
    });

    it('fits points either side of the antimeridian the short way round, not around the world', async () => {
      mocks.state.isVisible = true;
      const east = { id: 'east', point: { lat: -16.85, lon: 179.95 }, label: 'Taveuni' };
      const west = { id: 'west', point: { lat: -16.8, lon: -179.95 }, label: 'Across the line' };
      renderMap({ markers: [east, west], mode: 'explore' });
      const map = await madeMap();

      const [w, s, e, n] = map.options.bounds ?? [];
      expect(w).toBeCloseTo(179.95, 6);
      expect(e).toBeCloseTo(180.05, 6);
      expect([s, n]).toEqual([-16.85, -16.8]);
    });

    it('has one button per pin, named by what it is, that selects it', async () => {
      mocks.state.isVisible = true;
      const onSelect = vi.fn();
      renderMap({ markers: [CAFE, HENRICI], mode: 'explore', selectedId: 'henrici', onSelect });
      const map = await madeMap();
      act(() => map.fire('load'));

      const cafe = await screen.findByRole('button', { name: 'Conditorei schober' });
      expect(cafe).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: 'Henrici' })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(cafe);

      // With the pin itself: where on the page it is
      expect(onSelect).toHaveBeenCalledWith('cafe', cafe);
    });

    it('shows a picked pin larger and in the foreground colour, a group of results too', async () => {
      mocks.state.isVisible = true;
      const stacked = { id: 'stacked', point: { lat: 47.41, lon: 8.55 }, label: '2 results here', count: 2 };
      const { rerender } = renderMap({ markers: [CAFE, stacked], mode: 'explore' });
      const map = await madeMap();
      act(() => map.fire('load'));

      const group = () => screen.getByRole('button', { name: '2 results here' }).firstElementChild;
      const place = () => screen.getByRole('button', { name: 'Conditorei schober' }).firstElementChild;
      expect(await screen.findByRole('button', { name: '2 results here' })).toBeInTheDocument();
      expect(group()).toHaveClass('size-8', 'bg-brand');
      expect(place()).toHaveClass('size-7', 'fill-brand');

      rerender(
        <ResourceMap markers={[CAFE, stacked]} label="Map of Conditorei schober" mode="explore" selectedId="stacked" />,
      );
      expect(group()).toHaveClass('size-10', 'bg-foreground', 'text-background');
      expect(group()).not.toHaveClass('size-8', 'bg-brand');

      rerender(
        <ResourceMap markers={[CAFE, stacked]} label="Map of Conditorei schober" mode="explore" selectedId="cafe" />,
      );
      expect(place()).toHaveClass('size-9', 'fill-foreground');
      expect(group()).toHaveClass('size-8', 'bg-brand');
    });

    it('zooms into a group of pins that can be told apart, and selects one that cannot', async () => {
      mocks.state.isVisible = true;
      const onSelect = vi.fn();
      const stacked = { id: 'stacked', point: { lat: 47.41, lon: 8.55 }, label: '2 results here', count: 2 };
      renderMap({ markers: [CLUSTER, stacked], mode: 'explore', onSelect });
      const map = await madeMap();
      act(() => map.fire('load'));

      fireEvent.click(await screen.findByRole('button', { name: '3 results here' }));
      expect(map.fitted).toHaveLength(1);
      expect(map.fitted[0]).toEqual([[8.53, 47.36, 8.55, 47.38], expect.objectContaining({ maxZoom: 16 })]);
      expect(onSelect).not.toHaveBeenCalled();
      // The pin pressed is about to be replaced by the ones it stood for: the keyboard stays on the map,
      // which is not scrolled to
      expect(map.getCanvas()).toHaveFocus();
      expect(map.focused).toEqual([{ inert: false, options: { preventScroll: true } }]);

      fireEvent.click(screen.getByRole('button', { name: '2 results here' }));
      expect(onSelect).toHaveBeenCalledWith('stacked', screen.getByRole('button', { name: '2 results here' }));
      expect(screen.getByRole('button', { name: '2 results here' })).toHaveTextContent('2');
    });

    it('reports how close the map is, at first and after each zoom, so its pins can be grouped', async () => {
      mocks.state.isVisible = true;
      const onZoom = vi.fn();
      renderMap({ markers: [CAFE, HENRICI], mode: 'explore', onZoom });
      const map = await madeMap();
      map.options.zoom = 12.4;

      act(() => map.fire('load'));
      expect(onZoom).toHaveBeenLastCalledWith(12.4);

      map.options.zoom = 15;
      act(() => map.fire('zoomend'));
      expect(onZoom).toHaveBeenLastCalledWith(15);
    });

    it('keeps the map and moves its pins when they change, fitting again only when what it shows changed', async () => {
      mocks.state.isVisible = true;
      const { rerender } = renderMap({ markers: [CAFE], mode: 'explore', fit: [CAFE.point] });
      const map = await madeMap();
      act(() => map.fire('load'));
      await screen.findByRole('button', { name: 'Conditorei schober' });

      rerender(<ResourceMap markers={[HENRICI]} label="Map of Conditorei schober" mode="explore" fit={[CAFE.point]} />);
      await screen.findByRole('button', { name: 'Henrici' });
      expect(screen.queryByRole('button', { name: 'Conditorei schober' })).toBeNull();
      expect(mocks.state.maps).toHaveLength(1);
      expect(map.fitted).toHaveLength(0);

      rerender(
        <ResourceMap
          markers={[HENRICI]}
          label="Map of Conditorei schober"
          mode="explore"
          fit={[CAFE.point, HENRICI.point]}
        />,
      );
      await waitFor(() => expect(map.fitted).toHaveLength(1));
      expect(map.fitted[0]).toEqual([[8.5418241, 47.3708689, 8.5436817, 47.3726776], expect.anything()]);
    });
  });

  it('fails as a map without a point: nothing is loaded and nothing is drawn', async () => {
    mocks.state.isVisible = true;
    renderMap({ markers: [] });
    await act(async () => {});

    expect(mocks.state.maps).toHaveLength(0);
    expect(screen.queryByTestId('resource-map')).toBeNull();
  });
});
