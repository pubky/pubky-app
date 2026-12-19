import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAP_TILE_ROUTE } from '@/config/maps';
import { toPrivateMapRequest } from './maplibre';

/** What the lazily loaded unit (`maplibre.runtime`) exports: stood in for, so no test loads MapLibre GL. */
const mapLibrary = { Map: class {}, Marker: class {} };

describe('loadMapLibrary', () => {
  let loadMapLibrary: typeof import('./maplibre').loadMapLibrary;
  let loads: number;

  /** The runtime as it arrives from now on: loaded, or lost on the way (a dropped connection). */
  const runtimeArrives = (arrives = true) =>
    vi.doMock('./maplibre.runtime', () => {
      loads += 1;
      if (!arrives) throw new Error('offline');
      return { mapLibrary };
    });

  beforeEach(async () => {
    // A page load of its own for each test: the library is kept once per page load.
    vi.resetModules();
    loads = 0;
    runtimeArrives();
    ({ loadMapLibrary } = await import('./maplibre'));
  });

  it('loads nothing before a map asks for it', () => {
    expect(loads).toBe(0);
  });

  it('loads the library once for every map of the page', async () => {
    const first = loadMapLibrary();
    expect(loadMapLibrary()).toBe(first);
    expect(await first).toBe(mapLibrary);
    expect(await loadMapLibrary()).toBe(mapLibrary);
    expect(loads).toBe(1);
  });

  it('tries a failed load again for the next map, and keeps the one that arrived', async () => {
    runtimeArrives(false);

    const first = loadMapLibrary();
    // The maps already waiting share the one failed load, and each is told it failed.
    expect(loadMapLibrary()).toBe(first);
    await expect(first).rejects.toThrow();
    expect(loads).toBe(1);

    runtimeArrives();
    const second = loadMapLibrary();
    expect(second).not.toBe(first);
    expect(await second).toBe(mapLibrary);
    expect(loadMapLibrary()).toBe(second);
    expect(loads).toBe(2);
  });
});

describe('toPrivateMapRequest', () => {
  const route = `${window.location.origin}${MAP_TILE_ROUTE}`;

  it.each([
    ['https://tiles.openfreemap.org/styles/dark', 'styles/dark'],
    [
      'https://tiles.openfreemap.org/planet/20261115_080022_pt/10/536/358.pbf',
      'planet/20261115_080022_pt/10/536/358.pbf',
    ],
    ['https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf', 'fonts/Noto%20Sans%20Regular/0-255.pbf'],
  ])('sends a request for the tile host (%s) to the app’s own map route', (url, path) => {
    const request = toPrivateMapRequest(url);

    expect(request.url).toBe(`${route}?${new URLSearchParams({ p: path })}`);
    expect(new URL(request.url).origin).toBe(window.location.origin);
  });

  it.each([
    'https://tiles.example.com/styles/dark',
    'http://tiles.openfreemap.org/styles/dark',
    'https://tiles.openfreemap.org/styles/dark?key=1',
    'not an address',
  ])('sends any other address (%s) to the route with no path, never to its host', (url) => {
    expect(toPrivateMapRequest(url).url).toBe(route);
  });

  it('sends every request without credentials and without a referrer', () => {
    for (const url of ['https://tiles.openfreemap.org/styles/dark', 'https://tiles.example.com/styles/dark']) {
      expect(toPrivateMapRequest(url)).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    }
  });
});
