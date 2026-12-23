import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAVICON_MAX_BYTES } from '@/services/nextjs/favicon/favicon';
import {
  FAVICON_CACHE_BYTES,
  FAVICON_CACHE_ENTRIES,
  FAVICON_MAX_IN_FLIGHT,
  FAVICON_READS_PER_SITE,
  FAVICON_SITE_WAIT_MS,
  FaviconApplication,
} from './favicon';

const { mockServiceFetch } = vi.hoisted(() => ({ mockServiceFetch: vi.fn() }));

vi.mock('@/services/nextjs/favicon/favicon', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/nextjs/favicon/favicon')>()),
  NextJsFaviconService: { fetch: mockServiceFetch },
}));

const ICON = { body: new Uint8Array([1, 2, 3]).buffer, contentType: 'image/png' };
const largestIcon = () => ({ body: new ArrayBuffer(FAVICON_MAX_BYTES), contentType: 'image/x-icon' });

beforeEach(() => {
  FaviconApplication.clearCache();
  mockServiceFetch.mockReset();
});

afterEach(() => vi.useRealTimers());

describe('FaviconApplication.fetch', () => {
  it('reads the address the host’s icon is at', async () => {
    mockServiceFetch.mockResolvedValue(ICON);
    await FaviconApplication.fetch('open.spotify.com');
    await FaviconApplication.fetch('tycho.bandcamp.com');
    expect(mockServiceFetch.mock.calls.map(([url]) => String(url))).toEqual([
      'https://open.spotify.com/favicon.ico',
      'https://s4.bcbits.com/img/favicon/favicon-32x32.png',
    ]);
  });

  it('names the host’s own page for a site with no icon at that address, none where the address is listed', async () => {
    mockServiceFetch.mockResolvedValue(ICON);
    await FaviconApplication.fetch('www.themoviedb.org');
    await FaviconApplication.fetch('tycho.bandcamp.com');
    expect(mockServiceFetch.mock.calls.map(([, page]) => (page ? String(page) : null))).toEqual([
      'https://www.themoviedb.org/',
      null,
    ]);
  });

  it('asks a site once a day for its icon, and once an hour when it had none', async () => {
    vi.useFakeTimers();
    mockServiceFetch.mockResolvedValueOnce(ICON).mockResolvedValueOnce(null);

    await expect(FaviconApplication.fetch('a.example')).resolves.toBe(ICON);
    await expect(FaviconApplication.fetch('b.example')).resolves.toBeNull();
    await FaviconApplication.fetch('a.example');
    await FaviconApplication.fetch('b.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(2);

    mockServiceFetch.mockResolvedValue(ICON);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    await FaviconApplication.fetch('a.example');
    await expect(FaviconApplication.fetch('b.example')).resolves.toBe(ICON);
    expect(mockServiceFetch).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    await FaviconApplication.fetch('a.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(4);
  });

  it('keeps one entry for every subdomain of a site whose icon is listed', async () => {
    mockServiceFetch.mockResolvedValue(ICON);
    await FaviconApplication.fetch('a1.bandcamp.com');
    await FaviconApplication.fetch('a2.bandcamp.com');
    await FaviconApplication.fetch('bandcamp.com');
    expect(mockServiceFetch).toHaveBeenCalledTimes(1);
  });

  it('shares one read between concurrent requests for a host', async () => {
    let resolve: (value: typeof ICON) => void = () => {};
    mockServiceFetch.mockReturnValueOnce(new Promise((done) => (resolve = done)));
    const first = FaviconApplication.fetch('a.example');
    const second = FaviconApplication.fetch('a.example');
    resolve(ICON);
    await expect(Promise.all([first, second])).resolves.toEqual([ICON, ICON]);
    expect(mockServiceFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps at most 256 hosts, letting the least recently used go first', async () => {
    mockServiceFetch.mockResolvedValue(ICON);
    for (let index = 0; index < 256; index++) await FaviconApplication.fetch(`h${index}.example`);
    await FaviconApplication.fetch('h0.example');
    await FaviconApplication.fetch('h256.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(257);

    await FaviconApplication.fetch('h0.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(257);
    await FaviconApplication.fetch('h1.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(258);
  });

  it('keeps the icons’ bytes within the budget, letting the least recently used go first', async () => {
    const fit = FAVICON_CACHE_BYTES / FAVICON_MAX_BYTES;
    expect(fit).toBeLessThan(FAVICON_CACHE_ENTRIES);
    mockServiceFetch.mockImplementation(async () => largestIcon());
    for (let index = 0; index < fit; index++) await FaviconApplication.fetch(`h${index}.example`);
    await FaviconApplication.fetch('h0.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(fit);

    // One more of the largest icons: the least recently used one (h1) goes, h0 stays.
    await FaviconApplication.fetch(`h${fit}.example`);
    await FaviconApplication.fetch('h0.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(fit + 1);
    await FaviconApplication.fetch('h1.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(fit + 2);
  });

  it('counts an icon’s bytes once however often it is read again or refreshed', async () => {
    vi.useFakeTimers();
    const fit = FAVICON_CACHE_BYTES / FAVICON_MAX_BYTES;
    mockServiceFetch.mockImplementation(async () => largestIcon());
    // The same host read again after its day: still one icon's bytes, not two.
    for (let round = 0; round < 3; round++) {
      await FaviconApplication.fetch('again.example');
      vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    }
    expect(mockServiceFetch).toHaveBeenCalledTimes(3);
    // `fit` more icons push it out, and every hit on them keeps their bytes as they were.
    for (let index = 0; index < fit; index++) await FaviconApplication.fetch(`h${index}.example`);
    for (let index = 0; index < fit; index++) await FaviconApplication.fetch(`h${index}.example`);
    expect(mockServiceFetch).toHaveBeenCalledTimes(3 + fit);

    // One more icon lets only the least recently used one (h0) go.
    await FaviconApplication.fetch(`h${fit}.example`);
    for (let index = 1; index < fit; index++) await FaviconApplication.fetch(`h${index}.example`);
    expect(mockServiceFetch).toHaveBeenCalledTimes(3 + fit + 1);
    await FaviconApplication.fetch('h0.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(3 + fit + 2);
  });

  it('reads at most a fixed number of hosts at once, and remembers nothing for the ones it turned away', async () => {
    const pending: Array<(value: typeof ICON) => void> = [];
    mockServiceFetch.mockImplementation(() => new Promise((done) => pending.push(done)));
    const reads = Array.from({ length: FAVICON_MAX_IN_FLIGHT }, (_, index) =>
      FaviconApplication.fetch(`h${index}.example`),
    );

    await expect(FaviconApplication.fetch('late.example')).resolves.toBe('busy');
    // A host already being read still shares its read.
    const shared = FaviconApplication.fetch('h0.example');
    expect(mockServiceFetch).toHaveBeenCalledTimes(FAVICON_MAX_IN_FLIGHT);

    pending.forEach((resolve) => resolve(ICON));
    await expect(Promise.all([...reads, shared])).resolves.toEqual(Array(FAVICON_MAX_IN_FLIGHT + 1).fill(ICON));
    mockServiceFetch.mockResolvedValue(ICON);
    await expect(FaviconApplication.fetch('late.example')).resolves.toBe(ICON);
    expect(mockServiceFetch).toHaveBeenCalledTimes(FAVICON_MAX_IN_FLIGHT + 1);
  });
});

describe('FaviconApplication.fetch, one site’s reads', () => {
  /** Reads that stay open until `finish` answers them all. */
  const holdReads = () => {
    const pending: Array<(value: typeof ICON | null) => void> = [];
    mockServiceFetch.mockImplementation(() => new Promise((done) => pending.push(done)));
    return (value: typeof ICON | null = ICON) => pending.splice(0).forEach((resolve) => resolve(value));
  };
  const asked = () => mockServiceFetch.mock.calls.map(([url]) => (url as URL).hostname);

  it.each([
    ['a site, whatever host of it is named', (index: number) => `h${index}.wild.example`],
    ['a shared hosting domain, whose tenants are sites of their own', (index: number) => `h${index}.substack.com`],
    ['a site under a country’s registry suffix', (index: number) => `h${index}.wild.co.uk`],
  ])('reads two hosts at once at most of %s, the next waiting briefly, then busy', async (_case, host) => {
    vi.useFakeTimers();
    expect(FAVICON_READS_PER_SITE).toBe(2);
    const finish = holdReads();

    const reads = Array.from({ length: FAVICON_READS_PER_SITE }, (_, index) => FaviconApplication.fetch(host(index)));
    const waiting = FaviconApplication.fetch(host(FAVICON_READS_PER_SITE));
    // Another site is read meanwhile.
    const other = FaviconApplication.fetch('other.example');
    await vi.advanceTimersByTimeAsync(FAVICON_SITE_WAIT_MS - 1);
    expect(asked()).toEqual([host(0), host(1), 'other.example']);

    await vi.advanceTimersByTimeAsync(1);
    await expect(waiting).resolves.toBe('busy');
    // Turned away without a request, and nothing remembered: the host is read once its site has a slot.
    expect(mockServiceFetch).toHaveBeenCalledTimes(FAVICON_READS_PER_SITE + 1);
    finish();
    await expect(Promise.all([...reads, other])).resolves.toEqual([ICON, ICON, ICON]);
    mockServiceFetch.mockResolvedValue(ICON);
    await expect(FaviconApplication.fetch(host(FAVICON_READS_PER_SITE))).resolves.toBe(ICON);
    expect(asked()[FAVICON_READS_PER_SITE + 1]).toBe(host(FAVICON_READS_PER_SITE));
  });

  it('gives a waiting host the slot a finished read of its site frees, an icon or none', async () => {
    vi.useFakeTimers();
    const finish = holdReads();
    const reads = ['a.wild.example', 'b.wild.example', 'c.wild.example'].map((host) => FaviconApplication.fetch(host));
    await vi.advanceTimersByTimeAsync(FAVICON_SITE_WAIT_MS / 2);
    expect(mockServiceFetch).toHaveBeenCalledTimes(2);

    finish(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked()).toEqual(['a.wild.example', 'b.wild.example', 'c.wild.example']);
    finish();
    await expect(Promise.all(reads)).resolves.toEqual([null, null, ICON]);
  });

  it('counts a read for the site of the address it reads, and frees its slot when the read fails', async () => {
    vi.useFakeTimers();
    // Bandcamp's icon is listed at another site's address: that site is the one asked.
    mockServiceFetch
      .mockRejectedValueOnce(new TypeError('unexpected'))
      .mockRejectedValueOnce(new TypeError('unexpected'));
    await expect(FaviconApplication.fetch('tycho.bandcamp.com')).rejects.toThrow('unexpected');
    await expect(FaviconApplication.fetch('a.bcbits.com')).rejects.toThrow('unexpected');

    const finish = holdReads();
    const reads = ['b.bcbits.com', 'tycho.bandcamp.com', 'c.bcbits.com'].map((host) => FaviconApplication.fetch(host));
    await vi.advanceTimersByTimeAsync(FAVICON_SITE_WAIT_MS);
    await expect(reads[2]).resolves.toBe('busy');
    expect(asked().slice(2)).toEqual(['b.bcbits.com', 's4.bcbits.com']);
    finish();
    await expect(Promise.all(reads.slice(0, 2))).resolves.toEqual([ICON, ICON]);
  });
});
