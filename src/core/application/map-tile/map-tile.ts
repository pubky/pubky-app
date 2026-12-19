import { getTileJsonRequest, getTileset, type TMapTileRequest } from '@/pipes/map-tile/map-tile';
import { MAP_TILE_FAILED, NextJsMapTileService } from '@/services/nextjs/map-tile/map-tile';
import { BOUNDED_READ_BUSY, BoundedReadCache } from '@/utils/bounded-cache';
import { KeyedSlots } from '@/utils/keyed-slots';
import { TokenBucket } from '@/utils/token-bucket';

/** The answer while the route's budget or reads are spent: nothing read now, nothing remembered. */
export const MAP_TILE_BUSY = 'busy';
/** The answer when the host could not be read for now: nothing remembered. */
export const MAP_TILE_UNAVAILABLE = 'unavailable';

/** One map file, `null` when there is none to serve, `MAP_TILE_BUSY` or `MAP_TILE_UNAVAILABLE`. */
// exported for tests
export type TMapTileRead = Uint8Array | null | typeof MAP_TILE_BUSY | typeof MAP_TILE_UNAVAILABLE;

/** Files kept in memory at most. */
const MAP_TILE_ENTRIES = 2048;
/** Bytes of files kept in memory at most, all together (each at most `MAP_TILE_MAX_BYTES`). */
const MAP_TILE_CACHE_BYTES = 64 * 1024 * 1024;
/**
 * Reads of the host running at once at most. A cold map asks for about 12-16 files at once (style,
 * TileJSON, two sprite files, two or three font ranges, 4-8 tiles: a card's map at 1440x900 or 390x844, a
 * page's larger one), two maps on a page about 20-30 with the style, sprites and fonts shared. A read past
 * this waits for a turn up to `MAP_TILE_WAIT_MS` instead of failing: a map draws no tile again that once
 * failed.
 */
// exported for tests
export const MAP_TILE_MAX_IN_FLIGHT = 24;
/** How long a read waits for its turn before the route answers busy. */
// exported for tests
export const MAP_TILE_WAIT_MS = 4_000;
/** Different files waiting or being read at once at most (a waiting one holds no body). */
const MAP_TILE_MAX_PENDING = 256;
/**
 * This server instance's budget of reads of the host, all viewers together: 300 at once (about ten
 * maps drawn), twenty a second after that. Past it a file not kept answers busy.
 */
// exported for tests
export const MAP_TILE_BURST = 300;
const MAP_TILE_PER_SECOND = 20;
/** How long the host is not asked after it failed (it may be limiting the server). */
// exported for tests
export const MAP_TILE_PAUSE_MS = 10 * 1000;
/** How long a file whose address names its version is kept; a style is kept an hour. */
const IMMUTABLE_TTL_MS = 24 * 60 * 60 * 1000;
const MUTABLE_TTL_MS = 60 * 60 * 1000;
/**
 * How long a copy's TileJSON is kept: the route tells browsers and the CDN to keep it as long
 * (`/api/map`'s TileJSON cache), so a new tile set is seen everywhere within it.
 */
// exported for tests
export const MAP_TILEJSON_TTL_MS = 10 * 60 * 1000;
/**
 * How long a tile set the TileJSON named stays served after it named another: browsers, the CDN and other
 * instances may still hold the older TileJSON, and a map never asks again for a tile that failed.
 */
// exported for tests
export const MAP_TILESET_KEPT_MS = 2 * 24 * 60 * 60 * 1000;
/** How often at most a copy's TileJSON is read past the cache for a tile set newer than every one seen. */
// exported for tests
export const MAP_TILEJSON_REREAD_MS = 60 * 1000;
/** Tile sets remembered at most, both copies together (OpenFreeMap publishes about one a week). */
const MAP_TILESETS_KEPT = 8;
/**
 * How long a copy's TileJSON may go unread before a new set it names may have had another one before it,
 * named while this instance saw no traffic (OpenFreeMap publishes about one set a week).
 */
const MAP_TILESET_GAP_MS = 24 * 60 * 60 * 1000;
/** How long a file the host has none of is remembered. */
const MISS_TTL_MS = 60 * 1000;

type TNotNow = typeof MAP_TILE_BUSY | typeof MAP_TILE_UNAVAILABLE;
const isNotNow = (value: unknown): value is TNotNow => value === MAP_TILE_BUSY || value === MAP_TILE_UNAVAILABLE;
type TKept = { bytes: Uint8Array; immutable: boolean; tileJson?: boolean };
/** The one key of the host's turns. */
const MAP_TILE_TURN_KEY = 'tiles.openfreemap.org';

/**
 * Map tile application service: one OpenFreeMap file (style, TileJSON, tile, font range, sprite) for the
 * `/api/map` route, so a map is drawn with no request from the viewer's browser to the tile host. Only
 * the addresses `toMapTileRequest` allows are read (`NextJsMapTileService`, one fixed host).
 *
 * A vector tile is served only from a tile set either copy's TileJSON (`planet`, `backup_planet`) named in
 * the last two days, or, on an instance that has known the copy for less than that, from the one set a copy
 * taken as named before the instance started (`takeEarlierTileset`). A set between two it saw named across a
 * long gap is busy for those two days, never missing (`isUnseenTileset`). Files are kept a day (a style an
 * hour, a TileJSON ten minutes, a missing file a
 * minute) in a cache bounded by entries and bytes (`BoundedReadCache`); concurrent requests for one file
 * share one read, at most `MAP_TILE_MAX_IN_FLIGHT` run at once, others waiting their turn up to
 * `MAP_TILE_WAIT_MS`, and reads come from this instance's budget (`MAP_TILE_BURST`).
 * After the host fails, it is not asked for `MAP_TILE_PAUSE_MS`; a read not made now answers with the
 * file kept before, expired or not, else busy or unavailable, never remembered.
 */
export class MapTileApplication {
  private constructor() {}

  private static readonly budget = new TokenBucket(MAP_TILE_BURST, MAP_TILE_PER_SECOND);
  /** The turns of reads of the host (one key: the host). */
  private static readonly turns = new KeyedSlots(MAP_TILE_MAX_IN_FLIGHT);
  private static readonly files = new BoundedReadCache<TKept | TNotNow>({
    maxEntries: MAP_TILE_ENTRIES,
    maxBytes: MAP_TILE_CACHE_BYTES,
    maxInFlight: MAP_TILE_MAX_PENDING,
    hitTtlMs: IMMUTABLE_TTL_MS,
    missTtlMs: MISS_TTL_MS,
    sizeOf: (file) => (isNotNow(file) ? 0 : file.bytes.byteLength),
    ttlOf: (file) =>
      file && !isNotNow(file) && !file.immutable ? (file.tileJson ? MAP_TILEJSON_TTL_MS : MUTABLE_TTL_MS) : undefined,
    keeps: (file) => !isNotNow(file),
  });

  /**
   * The map file `request` names (validated by `toMapTileRequest`). A vector tile is served only from a
   * tile set a TileJSON (its copy's, read through the same cache) named within `MAP_TILESET_KEPT_MS`, the
   * current one or one before it that browsers or the CDN may still ask for (counted from the rotation this
   * instance saw, `noteTileset`): any other set's address is `null` with no tile read, so made-up addresses
   * cannot each cost a read. A set older than the first one this instance saw named is the exception while
   * the instance cannot know whether it was named in that time (`takeEarlierTileset`): served when it is the
   * one taken, else busy, never `null`. So is a set between two this instance saw named across a long gap
   * (`isUnseenTileset`): busy, with no read, for as long as it may still be named.
   */
  static async fetchFile(request: TMapTileRequest): Promise<TMapTileRead> {
    if (request.tileset && !MapTileApplication.isRecentTileset(request.tileset)) {
      const tileJsonRequest = getTileJsonRequest(request.tileset);
      if (!tileJsonRequest) return null;
      // A set not named lately: its copy's TileJSON (read through the same cache) may name it now. One kept
      // past its time cannot tell, so a read not made now answers so, never with it: the set may be named.
      const tileJson = await MapTileApplication.readCached(tileJsonRequest, { keptAnswers: false });
      if (isNotNow(tileJson)) return tileJson;
      if (!MapTileApplication.isRecentTileset(request.tileset)) {
        // Not newer than every set seen: no TileJSON will name it. Missing, unless it may have been named
        // before this instance started (`takeEarlierTileset`).
        if (!MapTileApplication.isNewerTileset(request.tileset)) {
          const earlier = MapTileApplication.takeEarlierTileset(request.tileset);
          if (earlier === true) return MapTileApplication.readCached(request);
          return earlier ?? (MapTileApplication.isUnseenTileset(request.tileset) ? MAP_TILE_BUSY : null);
        }
        // Newer than every set seen: OpenFreeMap may have published it since the TileJSON was kept (another
        // instance, or a browser, read it first). Read it past the cache, at most once a minute per copy.
        const fresh = await MapTileApplication.readTileJsonAgain(tileJsonRequest);
        if (isNotNow(fresh)) return fresh;
        if (!MapTileApplication.isRecentTileset(request.tileset)) return null;
      }
    }
    return MapTileApplication.readCached(request);
  }

  /** Each copy's read of its TileJSON past the cache that is running now. */
  private static readonly tileJsonReadsAgain = new Map<string, Promise<TMapTileRead>>();

  /** Each copy whose last read of its TileJSON past the cache could not be made, with that read's answer. */
  private static readonly tileJsonNotReadAgain = new Map<string, TNotNow>();

  /**
   * The TileJSON `request` names, read past the cache. A map asks for a new set's tiles all at once: they
   * share the read that is running, so none is answered before it noted the set. Only starting one is
   * limited (`mayReadTileJsonAgain`): `null` when the copy's last one is too recent. A read that could not
   * be made now (the host paused or failing, the budget spent, busy) answers so, never with the TileJSON
   * kept before, and so does the copy until its next read: the set may exist, so its tiles are not missing.
   */
  private static readTileJsonAgain(request: TMapTileRequest): Promise<TMapTileRead> {
    const running = MapTileApplication.tileJsonReadsAgain.get(request.path);
    if (running) return running;
    if (!MapTileApplication.mayReadTileJsonAgain(request.path)) {
      return Promise.resolve(MapTileApplication.tileJsonNotReadAgain.get(request.path) ?? null);
    }
    MapTileApplication.tileJsonNotReadAgain.delete(request.path);
    const read = MapTileApplication.readCached(request, { maxAgeMs: -1, keptAnswers: false })
      .then((tileJson) => {
        // Not after `clearCache`.
        if (isNotNow(tileJson) && MapTileApplication.tileJsonReadsAgain.get(request.path) === read) {
          MapTileApplication.tileJsonNotReadAgain.set(request.path, tileJson);
        }
        return tileJson;
      })
      .finally(() => {
        // A read started after `clearCache` for the same copy keeps its own place.
        if (MapTileApplication.tileJsonReadsAgain.get(request.path) === read) {
          MapTileApplication.tileJsonReadsAgain.delete(request.path);
        }
      });
    MapTileApplication.tileJsonReadsAgain.set(request.path, read);
    return read;
  }

  /** When each copy's TileJSON was last read past the cache for a newer tile set (epoch ms). */
  private static readonly tileJsonReadAgainAt = new Map<string, number>();

  /**
   * Whether the TileJSON of `copy` may be read past the cache now (`MAP_TILEJSON_REREAD_MS` since its last
   * time); notes it.
   */
  private static mayReadTileJsonAgain(copy: string): boolean {
    const last = MapTileApplication.tileJsonReadAgainAt.get(copy);
    if (last !== undefined && Date.now() - last < MAP_TILEJSON_REREAD_MS) return false;
    MapTileApplication.tileJsonReadAgainAt.set(copy, Date.now());
    return true;
  }

  /**
   * Whether `tileset` is newer than every set seen in its copy (sets are named by their date; the other
   * copy's sets do not count).
   */
  private static isNewerTileset(tileset: string): boolean {
    const copy = MapTileApplication.copyOf(tileset);
    return [...MapTileApplication.tilesets.keys()].every((known) => !known.startsWith(copy) || tileset > known);
  }

  /**
   * One file through the cache (`maxAgeMs`: read again when kept longer than that; `-1` always). A read
   * not made now answers with the file kept before, expired or not, unless `keptAnswers` is off.
   */
  private static async readCached(
    request: TMapTileRequest,
    { maxAgeMs, keptAnswers = true }: { maxAgeMs?: number; keptAnswers?: boolean } = {},
  ): Promise<TMapTileRead> {
    const load = async () => {
      const release = await MapTileApplication.turns.acquire(MAP_TILE_TURN_KEY, MAP_TILE_WAIT_MS);
      if (!release) return MAP_TILE_BUSY;
      try {
        return await MapTileApplication.readHost(request);
      } finally {
        release();
      }
    };
    const file = keptAnswers
      ? await MapTileApplication.files.readOrStale(request.path, load, { maxAgeMs })
      : await MapTileApplication.files.read(request.path, load, { maxAgeMs });
    if (file === BOUNDED_READ_BUSY) return MAP_TILE_BUSY;
    return isNotNow(file) ? file : (file?.bytes ?? null);
  }

  /** One read of the host from the budget, pausing it when it failed. */
  private static async readHost(request: TMapTileRequest): Promise<TKept | null | TNotNow> {
    if (!MapTileApplication.budget.take()) return MAP_TILE_BUSY;
    const bytes = await NextJsMapTileService.fetch(request);
    if (bytes === MAP_TILE_FAILED) {
      MapTileApplication.budget.pause(MAP_TILE_PAUSE_MS);
      return MAP_TILE_UNAVAILABLE;
    }
    if (bytes && request.tileJson) MapTileApplication.noteTileset(bytes);
    return bytes ? { bytes, immutable: request.immutable, tileJson: request.tileJson } : null;
  }

  /** The tile sets (`<copy>/<date>_pt`) the TileJSONs named, and when they last did (epoch ms). */
  private static readonly tilesets = new Map<string, number>();

  /**
   * Notes the tile set a TileJSON just read names, the oldest forgotten past `MAP_TILESETS_KEPT`. When it is
   * newer than every set seen in its copy, the newest of those was named until some time since this
   * instance last read the TileJSON, which it cannot tell (it may have seen no traffic for days): that set
   * is kept as named until now, the rotation seen. Only a TileJSON the host sent moves it, once a new set.
   * When the TileJSON was last read longer than `MAP_TILESET_GAP_MS` before, a set between the two may have
   * been named in that time too: the gap is noted (`isUnseenTileset`).
   */
  private static noteTileset(tileJson: Uint8Array): void {
    const tileset = getTileset(tileJson);
    if (!tileset) return;
    const copy = MapTileApplication.copyOf(tileset);
    if (!MapTileApplication.firstTilesets.has(copy)) {
      MapTileApplication.firstTilesets.set(copy, { tileset, at: Date.now() });
    }
    if (MapTileApplication.isNewerTileset(tileset)) {
      const before = MapTileApplication.newestTileset(copy);
      if (before !== undefined) {
        const lastNamed = MapTileApplication.tilesets.get(before) ?? Date.now();
        if (Date.now() - lastNamed > MAP_TILESET_GAP_MS) MapTileApplication.noteGap(before, tileset);
        MapTileApplication.keepTileset(before, Date.now());
      }
    }
    MapTileApplication.keepTileset(tileset, Date.now());
  }

  /** The newest tile set seen in `copy` (`<copy>/`), if any. */
  private static newestTileset(copy: string): string | undefined {
    let newest: string | undefined;
    for (const known of MapTileApplication.tilesets.keys()) {
      if (known.startsWith(copy) && (newest === undefined || known > newest)) newest = known;
    }
    return newest;
  }

  /** Keeps `tileset` as named at `at` (epoch ms), the oldest forgotten past `MAP_TILESETS_KEPT`. */
  private static keepTileset(tileset: string, at: number): void {
    MapTileApplication.tilesets.delete(tileset);
    MapTileApplication.tilesets.set(tileset, at);
    while (MapTileApplication.tilesets.size > MAP_TILESETS_KEPT) {
      const oldest = MapTileApplication.tilesets.keys().next().value;
      if (oldest === undefined) break;
      MapTileApplication.tilesets.delete(oldest);
    }
  }

  /** The copy a tile set (`<copy>/<date>_pt`) is in, as its sets' names start (`<copy>/`). */
  private static copyOf(tileset: string): string {
    return `${tileset.split('/')[0]}/`;
  }

  /** The first tile set each copy's TileJSON named to this instance, and when (epoch ms). */
  private static readonly firstTilesets = new Map<string, { tileset: string; at: number }>();

  /** Each copy's set taken as the one named before this instance started. */
  private static readonly earlierTilesets = new Map<string, string>();

  /**
   * What to do with a tile of `tileset`, a set no TileJSON named to this instance and not newer than every
   * one seen. A TileJSON names its copy's sets in the order of their dates, so only a set older than the
   * first one seen here (`firstTilesets`) can have been named before, and this instance cannot know whether
   * that was within `MAP_TILESET_KEPT_MS` until it has known the copy that long: a browser or the CDN may
   * still hold that TileJSON, and a map never asks again for a tile that failed. The instance cannot tell
   * such a set from a made-up one, and asking the host for each would cost a read for every made-up name,
   * so the first one asked is taken as it, first come, first served, one a copy: kept as named when the
   * instance first read the copy (`true`: its tiles are read). Any other older set is busy until then
   * (nothing read, never cached: no `null` that the CDN would keep for a set that may be real), so a
   * made-up address costs one more set a copy at most; when a made-up one is asked first, the real one
   * is answered busy like the rest. After that time, and for any other set, `null` as on an instance
   * that saw every set named.
   */
  private static takeEarlierTileset(tileset: string): true | null | typeof MAP_TILE_BUSY {
    const copy = MapTileApplication.copyOf(tileset);
    const first = MapTileApplication.firstTilesets.get(copy);
    if (!first || tileset >= first.tileset || Date.now() - first.at > MAP_TILESET_KEPT_MS) return null;
    const taken = MapTileApplication.earlierTilesets.get(copy);
    if (taken !== undefined && taken !== tileset) return MAP_TILE_BUSY;
    MapTileApplication.earlierTilesets.set(copy, tileset);
    MapTileApplication.keepTileset(tileset, first.at);
    return true;
  }

  /**
   * The rotations this instance saw across a long gap: from the set named before (`from`) to the one named
   * then (`to`), at that time (epoch ms), at most `MAP_TILESETS_KEPT`.
   */
  private static readonly gaps: { from: string; to: string; at: number }[] = [];

  /** Notes a rotation from `from` to `to` seen across a long gap, the expired and oldest forgotten. */
  private static noteGap(from: string, to: string): void {
    const gaps = MapTileApplication.gaps;
    const kept = gaps.filter((gap) => Date.now() - gap.at <= MAP_TILESET_KEPT_MS);
    gaps.splice(0, gaps.length, ...kept, { from, to, at: Date.now() });
    if (gaps.length > MAP_TILESETS_KEPT) gaps.splice(0, gaps.length - MAP_TILESETS_KEPT);
  }

  /**
   * Whether `tileset` is dated between the two sets of a rotation seen across a long gap within
   * `MAP_TILESET_KEPT_MS`: a TileJSON may have named it in that gap, which this instance cannot know, and
   * asking the host for each such set would cost a read for every made-up name. Its tiles are busy (nothing
   * read, never cached: no `null` that the CDN would keep for a set that may be real) until the rotation is
   * that old; a made-up one in that range is answered the same, with no read.
   */
  private static isUnseenTileset(tileset: string): boolean {
    return MapTileApplication.gaps.some(
      (gap) => gap.from < tileset && tileset < gap.to && Date.now() - gap.at <= MAP_TILESET_KEPT_MS,
    );
  }

  /** Whether a TileJSON named `tileset` within `MAP_TILESET_KEPT_MS`. */
  private static isRecentTileset(tileset: string): boolean {
    const seen = MapTileApplication.tilesets.get(tileset);
    return seen !== undefined && Date.now() - seen <= MAP_TILESET_KEPT_MS;
  }

  /** Empties the cache, fills the budget and ends any pause (tests). */
  static clearCache(): void {
    MapTileApplication.files.clear();
    MapTileApplication.turns.clear();
    MapTileApplication.tilesets.clear();
    MapTileApplication.firstTilesets.clear();
    MapTileApplication.earlierTilesets.clear();
    MapTileApplication.gaps.length = 0;
    MapTileApplication.tileJsonReadAgainAt.clear();
    MapTileApplication.tileJsonReadsAgain.clear();
    MapTileApplication.tileJsonNotReadAgain.clear();
    MapTileApplication.budget.reset();
  }
}
