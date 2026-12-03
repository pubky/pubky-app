import { NextRequest } from 'next/server';
import { FaviconController } from '@/controllers/favicon/favicon';
import { respondToServedFileError, respondWithoutServedFile, respondWithServedFile } from '@/libs/api/image-response';

/**
 * A site's icon, served from the app's origin: cards and service menus show site icons without
 * the viewer's browser asking each site (`getFaviconRouteUrl`). Takes a host name only
 * (`?host=open.spotify.com`); the server picks the address it reads (`getFaviconSource`), and for a
 * host with no icon there the one that host's page names, on the same site (`getFaviconPage`).
 *
 * The icon is served as the image type its bytes are, never as script or a document: no sniffing,
 * a sandboxing policy, and same-origin use only. Icons change rarely: a day in the browser, a week
 * on the CDN. A host with no icon is cached for an hour, a refused one for a day. While too many
 * other sites, or two other hosts of the same site, are being read the answer is 503, never cached,
 * so the next view asks again.
 */
const ICON_CACHE = 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400';
const MISS_CACHE = 'public, max-age=3600, s-maxage=3600';

export async function GET(request: NextRequest) {
  try {
    const result = await FaviconController.fetch({ host: request.nextUrl.searchParams.get('host') });
    if (!result.ok) return respondWithoutServedFile(result.statusCode, MISS_CACHE);
    return respondWithServedFile(result.icon.body, result.icon.contentType, ICON_CACHE);
  } catch (error) {
    return respondToServedFileError(error, 'api.favicon.GET');
  }
}
