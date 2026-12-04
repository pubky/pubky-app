import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { MAP_TILE_HOST, type TMapTileRequest } from '@/pipes/map-tile/map-tile';
import { APP_USER_AGENT, readCappedBytes } from '../nextjs.utils';

/**
 * The largest map file served. Measured on 2026-11-23: a dense city's vector tile at zoom 10 is about
 * 230 KB, a sprite sheet 130 KB, a font range 77 KB, a style 25 KB; the planet's TileJSON is larger
 * (its layer list), about 40 KB. 2 MB serves every one with room.
 */
// exported for tests
export const MAP_TILE_MAX_BYTES = 2 * 1024 * 1024;
/** The whole read of one file, the body included. */
const MAP_TILE_TIMEOUT_MS = 8_000;
/**
 * A read that may pass later: no answer in time (the body included), a failed connection, a redirect, a
 * 429 or a server error.
 */
export const MAP_TILE_FAILED = 'failed';

/** The operation the host's failures are reported under. */
const MAP_TILE_OPERATION = 'fetchMapTile';

/** The PNG signature, which every PNG file starts with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The app names itself; no cookie, credential, referrer or header of the viewer's request. */
const FETCH_HEADERS = { 'User-Agent': APP_USER_AGENT, Accept: '*/*' };

/**
 * Next.js map tile service: reads one OpenFreeMap file for the `/api/map` route, at the address made of
 * `MAP_TILE_HOST` and a path the route allows (`toMapTileRequest`), never another host, naming the app
 * (`APP_USER_AGENT`). No redirect is
 * followed, `MAP_TILE_TIMEOUT_MS` for everything, `MAP_TILE_MAX_BYTES` read at most, and a PNG file only
 * served when its bytes are one. A host that fails is reported (`ErrorService.NextJsServer`,
 * `fetchMapTile`): a failed connection or no answer in time by `safeFetch`, a redirect, a 429 (the first of
 * a minute) or a server error by `httpResponseToError`. A client error is a plain answer and builds no
 * error, and a body that breaks off after its answer is a failure given as data (`readCappedBytes`).
 */
export class NextJsMapTileService {
  private constructor() {}

  /**
   * The file's bytes; `null` when there is none to serve (a client error, too large, not a PNG where one
   * is due), `MAP_TILE_FAILED` when the read may pass later. Never throws: a failure of the host is
   * reported where its error is built, and answered as `MAP_TILE_FAILED`.
   */
  static async fetch(request: TMapTileRequest): Promise<Uint8Array | null | typeof MAP_TILE_FAILED> {
    const url = `https://${MAP_TILE_HOST}/${request.path}`;
    let response: Response;
    try {
      response = await safeFetch(
        url,
        {
          headers: FETCH_HEADERS,
          redirect: 'manual',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          signal: AbortSignal.timeout(MAP_TILE_TIMEOUT_MS),
        },
        ErrorService.NextJsServer,
        MAP_TILE_OPERATION,
      );
    } catch {
      // No connection, or no answer in time: reported by its factory.
      return MAP_TILE_FAILED;
    }
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      // A redirect, a 429 or a server error may pass later; any other client error says there is none.
      const failed =
        response.status === 429 || response.status >= 500 || (response.status >= 300 && response.status < 400);
      if (!failed && response.status !== 0) return null;
      // The host failed: the error is built for its report (its factory's) and not thrown.
      httpResponseToError(response, ErrorService.NextJsServer, MAP_TILE_OPERATION, url);
      return MAP_TILE_FAILED;
    }
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAP_TILE_MAX_BYTES) {
      response.body?.cancel().catch(() => {});
      return null;
    }
    const body = await readCappedBytes(response, MAP_TILE_MAX_BYTES);
    // Past the cap there is none to serve; a read that broke off (a timeout, a dropped connection) may pass later.
    if (!body.ok) return body.reason === 'body_too_large' ? null : MAP_TILE_FAILED;
    if (request.png && !PNG_SIGNATURE.every((byte, index) => body.bytes[index] === byte)) return null;
    return body.bytes;
  }
}
