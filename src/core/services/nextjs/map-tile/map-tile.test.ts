import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppError } from '@/libs/error/error';
import { ErrorCategory, ErrorService } from '@/libs/error/error.types';
import { Logger } from '@/libs/logger/logger';
import * as errorReporting from '@/libs/observability/sentry';
import { shouldDropAppErrorFromSentry } from '@/libs/observability/sentry.utils';
import { toMapTileRequest } from '@/pipes/map-tile/map-tile';
import { MAP_TILE_FAILED, MAP_TILE_MAX_BYTES, NextJsMapTileService } from './map-tile';

const fetchMock = vi.fn();
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const tile = toMapTileRequest('planet/20261115_080022_pt/10/536/358.pbf')!;
const relief = toMapTileRequest('natural_earth/ne2sr/2/1/1.png')!;
const TILE_URL = 'https://tiles.openfreemap.org/planet/20261115_080022_pt/10/536/358.pbf';
/** What every report of the host says of itself. */
const REPORT = { service: ErrorService.NextJsServer, operation: 'fetchMapTile' };

describe('NextJsMapTileService.fetch', () => {
  const captured = () => vi.mocked(errorReporting.captureAppError).mock.calls.map(([error]) => error as AppError);

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(errorReporting, 'captureAppError').mockImplementation(() => {});
    vi.spyOn(Logger, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads the one host at the allowed path, with nothing of the viewer’s and no redirect', async () => {
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toEqual(new Uint8Array([1, 2, 3]));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(TILE_URL);
    expect(init).toMatchObject({ redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(Object.keys(init.headers)).toEqual(['User-Agent', 'Accept']);
    expect(init.headers['User-Agent']).toMatch(/^PubkyApp\/.+ \(\+https:\/\/pubky\.app\)$/);
    expect(errorReporting.captureAppError).not.toHaveBeenCalled();
  });

  it('serves a PNG file only when its bytes are one', async () => {
    fetchMock.mockResolvedValueOnce(new Response(PNG)).mockResolvedValueOnce(new Response('<html>'));

    await expect(NextJsMapTileService.fetch(relief)).resolves.toEqual(PNG);
    await expect(NextJsMapTileService.fetch(relief)).resolves.toBeNull();
  });

  it('refuses a file larger than the cap, declared or read', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('x', { headers: { 'content-length': String(MAP_TILE_MAX_BYTES + 1) } }))
      .mockResolvedValueOnce(new Response(new Uint8Array(MAP_TILE_MAX_BYTES + 1)));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBeNull();
    await expect(NextJsMapTileService.fetch(tile)).resolves.toBeNull();
  });

  it.each([400, 403, 404])('answers a %i as no file: a plain answer, with no error built', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBeNull();
    expect(errorReporting.captureAppError).not.toHaveBeenCalled();
  });

  it.each([
    [301, ErrorCategory.Server],
    [500, ErrorCategory.Server],
    [503, ErrorCategory.Server],
    [504, ErrorCategory.Timeout],
  ])('answers a %i as failed and reports it', async (status, category) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBe(MAP_TILE_FAILED);
    expect(errorReporting.captureAppError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ...REPORT, category, context: { endpoint: TILE_URL, statusCode: status } }),
    );
    expect(shouldDropAppErrorFromSentry(captured()[0])).toBe(false);
  });

  it('answers a 429 as failed and reports the first of a minute, the repeats marked to be dropped', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 429 }));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBe(MAP_TILE_FAILED);
    await expect(NextJsMapTileService.fetch(relief)).resolves.toBe(MAP_TILE_FAILED);

    const [first, repeat] = captured();
    expect(first).toMatchObject({ ...REPORT, category: ErrorCategory.RateLimit });
    expect(shouldDropAppErrorFromSentry(first)).toBe(false);
    expect(repeat).toMatchObject({ ...REPORT, context: { reportSuppressed: true } });
    expect(shouldDropAppErrorFromSentry(repeat)).toBe(true);
  });

  it('answers failed when the body breaks off (a timeout, a dropped connection), so nothing is kept as missing', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.error(new Error('aborted'));
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(body));

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBe(MAP_TILE_FAILED);
  });

  it.each([
    ['the connection fails', new TypeError('fetch failed')],
    // What `AbortSignal.timeout` rejects with: no `AbortError`, so it is no cancellation of the app's own
    ['the host does not answer in time', new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
  ])('answers failed and reports it when %s', async (_, failure) => {
    fetchMock.mockRejectedValueOnce(failure);

    await expect(NextJsMapTileService.fetch(tile)).resolves.toBe(MAP_TILE_FAILED);
    expect(errorReporting.captureAppError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ...REPORT, category: ErrorCategory.Network, cause: failure }),
    );
    expect(captured()[0].context).toMatchObject({ url: TILE_URL });
    expect(shouldDropAppErrorFromSentry(captured()[0])).toBe(false);
  });
});
