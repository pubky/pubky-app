import { describe, expect, it } from 'vitest';
import { MAP_FIT_MAX_ZOOM, MAP_FIT_PADDING_PX } from '@/config/maps';
import { clusterMapPoints, getPointsBounds } from './resource.cluster';

const ZURICH_CAFE = { id: 'cafe', point: { lat: 47.3708689, lon: 8.5418241 } };
const ZURICH_CHURCH = { id: 'church', point: { lat: 47.3701214, lon: 8.5439115 } };
const BERLIN = { id: 'berlin', point: { lat: 52.5173885, lon: 13.3951309 } };

const FIJI_EAST = { id: 'taveuni', point: { lat: -16.85, lon: 179.95 } };
const FIJI_WEST = { id: 'across', point: { lat: -16.8, lon: -179.95 } };

/** The side of MapLibre's world at zoom 0, in screen pixels. */
const WORLD_PX = 512;
/** Degrees of longitude that are `px` screen pixels of the map at `zoom`. */
const lonOf = (px: number, zoom: number) => (px / (WORLD_PX * 2 ** zoom)) * 360;
/** A point on the equator, `px` screen pixels east of 8.54° on the map at `zoom`. */
const eastOf = (id: string, px: number, zoom: number) => ({ id, point: { lat: 0, lon: 8.54 + lonOf(px, zoom) } });
/**
 * The zoom a map of `width` × `height` px takes to fit a box, as MapLibre's `fitBounds` does with the
 * app's padding: the box fills the room left on its tighter side, no closer than `MAP_FIT_MAX_ZOOM`.
 */
function fitZoom([west, south, east, north]: readonly number[], width: number, height: number): number {
  const y = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const across = ((east - west) / 360) * WORLD_PX;
  const down = (y(south) - y(north)) * WORLD_PX;
  const room = Math.min((width - 2 * MAP_FIT_PADDING_PX) / across, (height - 2 * MAP_FIT_PADDING_PX) / down);
  return Math.min(Math.log2(room), MAP_FIT_MAX_ZOOM);
}

describe('getPointsBounds', () => {
  it('is the box of the points: west, south, east, north', () => {
    expect(getPointsBounds([ZURICH_CAFE.point, ZURICH_CHURCH.point])).toEqual([
      8.5418241, 47.3701214, 8.5439115, 47.3708689,
    ]);
    expect(getPointsBounds([BERLIN.point])).toEqual([13.3951309, 52.5173885, 13.3951309, 52.5173885]);
    expect(getPointsBounds([])).toBeNull();
  });

  it('takes the short way round for points either side of the antimeridian: east runs on past 180°', () => {
    const [west, south, east, north] = getPointsBounds([FIJI_EAST.point, FIJI_WEST.point])!;

    expect(west).toBeCloseTo(179.95, 6);
    expect(east).toBeCloseTo(180.05, 6);
    expect([south, north]).toEqual([-16.85, -16.8]);
    // The same two the other way round
    expect(getPointsBounds([FIJI_WEST.point, FIJI_EAST.point])![0]).toBeCloseTo(179.95, 6);
  });

  it('keeps the plain box for points that are simply far apart', () => {
    expect(getPointsBounds([ZURICH_CAFE.point, { lat: 40.7, lon: -74 }])).toEqual([-74, 40.7, 8.5418241, 47.3708689]);
  });
});

describe('clusterMapPoints', () => {
  it('groups points that are neighbours across the antimeridian, though their longitudes are far apart as numbers', () => {
    const [cluster, ...rest] = clusterMapPoints([FIJI_EAST, FIJI_WEST], 6);

    expect(rest).toEqual([]);
    expect(cluster.ids).toEqual(['taveuni', 'across']);
    // The pin stands between them, on the antimeridian, not on the other side of the world
    expect(Math.abs(cluster.point.lon)).toBeCloseTo(180, 6);
    expect(cluster.bounds?.[0]).toBeCloseTo(179.95, 6);
    expect(cluster.bounds?.[2]).toBeCloseTo(180.05, 6);
  });

  it('shows points that are far apart on the map as pins of their own', () => {
    const clusters = clusterMapPoints([ZURICH_CAFE, BERLIN], 5);

    expect(clusters.map((cluster) => cluster.ids)).toEqual([['cafe'], ['berlin']]);
    expect(clusters[0]).toMatchObject({ point: ZURICH_CAFE.point, bounds: null });
  });

  it('groups points too close to tell apart at the map’s zoom, with the area they lie in', () => {
    const [cluster, other] = clusterMapPoints([ZURICH_CAFE, BERLIN, ZURICH_CHURCH], 5);

    expect(cluster.ids).toEqual(['cafe', 'church']);
    expect(cluster.bounds).toEqual([8.5418241, 47.3701214, 8.5439115, 47.3708689]);
    // The pin stands in the middle of its points
    expect(cluster.point.lat).toBeCloseTo((47.3708689 + 47.3701214) / 2, 6);
    expect(cluster.point.lon).toBeCloseTo((8.5418241 + 8.5439115) / 2, 6);
    expect(other.ids).toEqual(['berlin']);
  });

  it('tells the same points apart once the map is close enough', () => {
    expect(clusterMapPoints([ZURICH_CAFE, ZURICH_CHURCH], 17).map((cluster) => cluster.ids)).toEqual([
      ['cafe'],
      ['church'],
    ]);
  });

  it('keeps results at one spot as one pin at any zoom, with no area to zoom into', () => {
    const tonight = { id: 'tonight', point: ZURICH_CAFE.point };
    const [cluster] = clusterMapPoints([ZURICH_CAFE, tonight], 22);

    expect(cluster.ids).toEqual(['cafe', 'tonight']);
    expect(cluster.bounds).toBeNull();
  });

  it('gives each pin an id that stays the same for the same results', () => {
    const first = clusterMapPoints([ZURICH_CAFE, ZURICH_CHURCH, BERLIN], 5).map((cluster) => cluster.id);
    const again = clusterMapPoints([ZURICH_CAFE, ZURICH_CHURCH, BERLIN], 5).map((cluster) => cluster.id);

    expect(first).toEqual(again);
    expect(new Set(first).size).toBe(2);
  });

  it('has no pins without points', () => {
    expect(clusterMapPoints([], 5)).toEqual([]);
  });

  it('measures nearness in the map’s own screen pixels: a 512 px world at zoom 0', () => {
    const here = eastOf('here', 0, 10);

    // 60 px apart on screen are two pins, 30 px one
    expect(clusterMapPoints([here, eastOf('far', 60, 10)], 10)).toHaveLength(2);
    expect(clusterMapPoints([here, eastOf('near', 30, 10)], 10)).toHaveLength(1);
  });

  it('counts a fraction of a zoom, as the map draws it: the same points part between two whole zooms', () => {
    // 35 px apart at zoom 10 are about 49 px apart at zoom 10.5
    const points = [eastOf('here', 0, 10), eastOf('there', 35, 10)];

    expect(clusterMapPoints(points, 10)).toHaveLength(1);
    expect(clusterMapPoints(points, 10.5)).toHaveLength(2);
  });

  // A phone's map of results (`h-80`), and spans whose fitted zooms have every fraction of a zoom
  it.each(Array.from({ length: 10 }, (_, step) => 0.02 * 2 ** (step / 10)))(
    'parts a group once the map has fitted its area, so a press on its pin never fits the same group again (%f°)',
    (span) => {
      // The first result lies between the two others: every one joins its pin
      const points = [
        { id: 'middle', point: { lat: 47.37, lon: 8.54 } },
        { id: 'west', point: { lat: 47.37, lon: 8.54 - span / 2 } },
        { id: 'east', point: { lat: 47.37, lon: 8.54 + span / 2 } },
      ];
      const [group, ...rest] = clusterMapPoints(points, 9);
      expect(rest).toEqual([]);
      expect(group.bounds).not.toBeNull();

      const fitted = fitZoom(group.bounds!, 343, 320);

      expect(fitted).toBeLessThan(MAP_FIT_MAX_ZOOM);
      expect(clusterMapPoints(points, fitted).map((cluster) => cluster.ids)).toEqual([['middle'], ['west'], ['east']]);
    },
  );
});
