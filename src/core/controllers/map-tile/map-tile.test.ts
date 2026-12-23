import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAP_TILE_BUSY,
  MAP_TILE_UNAVAILABLE,
  MapTileApplication,
  type TMapTileRead,
} from '@/application/map-tile/map-tile';
import { HttpStatusCode } from '@/libs/http/http.types';
import { toMapTileRequest } from '@/pipes/map-tile/map-tile';
import { MapTileController } from './map-tile';

const BYTES = new Uint8Array([1, 2, 3]);
const STYLE = 'styles/dark';
const TILEJSON = 'planet';
const TILE = 'planet/20261115_080022_pt/10/536/358.pbf';
const SPRITE = 'sprites/ofm_f384/ofm@2x.png';

describe('MapTileController', () => {
  const fetchFile = () => vi.mocked(MapTileApplication.fetchFile);

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(MapTileApplication, 'fetchFile').mockResolvedValue(BYTES);
  });

  describe('fetch', () => {
    it.each([null, '', 'styles/liberty', 'planet/20261115_080022_pt/10/536/358.pbf?x=1', '../etc/passwd'])(
      'answers 400 for a path the route never reads (%s), without asking the application',
      async (path) => {
        expect(await MapTileController.fetch({ path })).toEqual({ ok: false, statusCode: HttpStatusCode.BAD_REQUEST });
        expect(fetchFile()).not.toHaveBeenCalled();
      },
    );

    it('reads the file through the application by the request the pipe validated', async () => {
      await MapTileController.fetch({ path: TILE });

      expect(fetchFile()).toHaveBeenCalledTimes(1);
      expect(fetchFile()).toHaveBeenCalledWith(toMapTileRequest(TILE));
    });

    it.each([
      { path: STYLE, contentType: 'application/json', immutable: false, tileJson: false },
      { path: TILEJSON, contentType: 'application/json', immutable: false, tileJson: true },
      { path: TILE, contentType: 'application/x-protobuf', immutable: true, tileJson: false },
      { path: SPRITE, contentType: 'image/png', immutable: true, tileJson: false },
    ])('serves $path with the type and the caching its address names', async ({ path, ...served }) => {
      expect(await MapTileController.fetch({ path })).toEqual({ ok: true, file: { body: BYTES, ...served } });
    });

    it.each<{ read: TMapTileRead; statusCode: HttpStatusCode; when: string }>([
      { read: null, statusCode: HttpStatusCode.NOT_FOUND, when: 'the host has no such file' },
      { read: MAP_TILE_UNAVAILABLE, statusCode: HttpStatusCode.BAD_GATEWAY, when: 'the host failed for now' },
      { read: MAP_TILE_BUSY, statusCode: HttpStatusCode.SERVICE_UNAVAILABLE, when: 'the route is past its budget' },
    ])('answers $statusCode when $when', async ({ read, statusCode }) => {
      fetchFile().mockResolvedValue(read);

      expect(await MapTileController.fetch({ path: TILE })).toEqual({ ok: false, statusCode });
    });
  });
});
