import { NextResponse } from 'next/server';
import { HttpStatusCode } from '../http/http.types';
import { handleApiError } from './route-error-handler';

/**
 * Headers of every file the app serves from its origin on another site's behalf (`/api/favicon`,
 * `/api/image`, `/api/map`): it is served as the type its bytes are (a map file as the type its address
 * pattern says), never as script or a document. No sniffing, a sandboxing policy, and same-origin use only.
 */
const SERVED_FILE_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Input such a route never reads says the same for a day. */
const REFUSED_CACHE = 'public, max-age=86400, s-maxage=86400';
/** Busy, or the other side failing for now: never cached, so the next view asks again. */
const NOT_NOW_CACHE = 'no-store';

/** The statuses such a route answers with nothing to serve. */
export type TServedFileFailureStatus =
  | HttpStatusCode.BAD_REQUEST
  | HttpStatusCode.NOT_FOUND
  | HttpStatusCode.BAD_GATEWAY
  | HttpStatusCode.SERVICE_UNAVAILABLE;

/**
 * The file, as the type its bytes are, with the hardening headers.
 *
 * @param cacheControl - How long this route's files are kept (each route's own: an icon, an image, a map file)
 */
export function respondWithServedFile(
  body: ArrayBuffer | Uint8Array,
  contentType: string,
  cacheControl: string,
): NextResponse {
  return new NextResponse(body instanceof ArrayBuffer ? body : new Uint8Array(body), {
    status: HttpStatusCode.OK,
    headers: {
      ...SERVED_FILE_HEADERS,
      'Content-Type': contentType,
      'Content-Length': String(body.byteLength),
      'Cache-Control': cacheControl,
    },
  });
}

/**
 * The answer with nothing to serve: empty, the hardening headers, and cached by what the status says.
 * Input the route never reads (400) for a day, nothing there (404) for the route's own `missCache`,
 * busy or failing for now (502, 503) never.
 */
export function respondWithoutServedFile(statusCode: TServedFileFailureStatus, missCache: string): NextResponse {
  const cacheControl =
    statusCode === HttpStatusCode.NOT_FOUND
      ? missCache
      : statusCode === HttpStatusCode.BAD_REQUEST
        ? REFUSED_CACHE
        : NOT_NOW_CACHE;
  return new NextResponse(null, {
    status: statusCode,
    headers: { ...SERVED_FILE_HEADERS, 'Cache-Control': cacheControl },
  });
}

/**
 * The answer to a failure the route does not expect: reported and given its status as every API route's
 * (`handleApiError`), but empty, with the hardening headers and never cached: where a file is due, no
 * error text is served.
 */
export function respondToServedFileError(error: unknown, operation: string): NextResponse {
  const { status } = handleApiError(error, operation);
  return new NextResponse(null, {
    status,
    headers: { ...SERVED_FILE_HEADERS, 'Cache-Control': NOT_NOW_CACHE },
  });
}
