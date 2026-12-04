import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { HttpStatusCode } from '@/libs/http/http.types';
import { Logger } from '@/libs/logger/logger';
import { respondToServedFileError, respondWithoutServedFile, respondWithServedFile } from './image-response';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FILE_CACHE = 'public, max-age=86400';
const MISS_CACHE = 'public, max-age=300, s-maxage=300';

const expectSafeHeaders = (response: Response) => {
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
  expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
};

afterEach(() => vi.restoreAllMocks());

describe('respondWithServedFile', () => {
  it.each([
    ['a buffer', PNG.buffer],
    ['bytes', PNG],
  ])('serves %s as the type given, with its length, the route’s cache and the hardening headers', async (_, body) => {
    const response = respondWithServedFile(body, 'image/png', FILE_CACHE);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-length')).toBe(String(PNG.byteLength));
    expect(response.headers.get('cache-control')).toBe(FILE_CACHE);
    expectSafeHeaders(response);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
  });
});

describe('respondWithoutServedFile', () => {
  it.each([
    [HttpStatusCode.BAD_REQUEST, 'public, max-age=86400, s-maxage=86400'],
    [HttpStatusCode.NOT_FOUND, MISS_CACHE],
    [HttpStatusCode.BAD_GATEWAY, 'no-store'],
    [HttpStatusCode.SERVICE_UNAVAILABLE, 'no-store'],
  ] as const)('answers %i empty, cached as its status says (%s)', async (statusCode, cacheControl) => {
    const response = respondWithoutServedFile(statusCode, MISS_CACHE);

    expect(response.status).toBe(statusCode);
    expect(response.headers.get('cache-control')).toBe(cacheControl);
    expectSafeHeaders(response);
    expect(await response.text()).toBe('');
  });
});

describe('respondToServedFileError', () => {
  it('reports what it does not expect and answers an empty 500, never cached, with no error text', async () => {
    const logged = vi.spyOn(Logger, 'error').mockImplementation(() => {});

    const response = respondToServedFileError(new TypeError('unexpected'), 'api.image.GET');

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBeNull();
    expectSafeHeaders(response);
    expect(await response.text()).toBe('');
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('api.image.GET'), 'unexpected', undefined);
  });

  it('answers with the status an app error names, as every API route does, still empty', async () => {
    vi.spyOn(Logger, 'error').mockImplementation(() => {});
    const error = Err.server(ServerErrorCode.SERVICE_UNAVAILABLE, 'Pinakes is down', {
      service: ErrorService.Local,
      operation: 'readCard',
      context: { statusCode: HttpStatusCode.SERVICE_UNAVAILABLE },
    });

    const response = respondToServedFileError(error, 'api.favicon.GET');

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expectSafeHeaders(response);
    expect(await response.text()).toBe('');
  });
});
