import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOgMetadata } from './useOgMetadata';

/** Two links no other test has read: a preview is kept for the page load. */
const links = (name: string) => [`https://example.invalid/${name}/first`, `https://example.invalid/${name}/second`];

describe('useOgMetadata', () => {
  /** The requests sent, answered when the test says so. */
  let requests: { address: string; answer: (response: Response) => Promise<void> }[] = [];
  const preview = (title: string) =>
    new Response(JSON.stringify({ url: 'https://example.invalid', title, image: null, type: 'website' }));
  const refused = () => new Response(null, { status: 500 });

  beforeEach(() => {
    requests = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (address: string) =>
          new Promise<Response>((resolve) =>
            requests.push({ address, answer: (response) => act(async () => resolve(response)) }),
          ),
      ),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives a new link nothing of the old one: not its preview, nor its failure', async () => {
    const [first, second] = links('failure');
    const { result, rerender } = renderHook(({ url }) => useOgMetadata(url), { initialProps: { url: first } });
    await requests[0].answer(preview('First'));
    expect(result.current.metadata?.title).toBe('First');

    rerender({ url: second });
    expect(result.current).toEqual({ metadata: null, isLoading: true, error: null });
    await requests[1].answer(refused());
    expect(result.current).toMatchObject({ metadata: null, isLoading: false, error: expect.any(Error) });

    // Read before: known at once, the other link's failure gone.
    rerender({ url: first });
    expect(result.current).toMatchObject({ metadata: { title: 'First' }, isLoading: false, error: null });
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['last', [1, 0]],
    ['first', [0, 1]],
  ])('shows the link asked for when the one before it answers %s', async (name, order) => {
    const [first, second] = links(name);
    const { result, rerender } = renderHook(({ url }) => useOgMetadata(url), { initialProps: { url: first } });
    rerender({ url: second });
    for (const index of order) await requests[index].answer(preview(['First', 'Second'][index]));

    expect(result.current).toMatchObject({ metadata: { title: 'Second' }, isLoading: false, error: null });
  });

  it('sends one request for a link several readers ask for at once', async () => {
    const [link] = links('shared');
    const readers = [renderHook(() => useOgMetadata(link)), renderHook(() => useOgMetadata(link))];
    expect(requests.map(({ address }) => address)).toEqual([`/api/og-metadata?url=${encodeURIComponent(link)}`]);

    await requests[0].answer(preview('Shared'));
    for (const { result } of readers) expect(result.current.metadata?.title).toBe('Shared');
  });

  it('answers the readers left when the one that sent the request is gone', async () => {
    const [link] = links('left');
    const first = renderHook(() => useOgMetadata(link));
    const second = renderHook(() => useOgMetadata(link));
    first.unmount();
    await requests[0].answer(preview('Shared'));

    expect(second.result.current.metadata?.title).toBe('Shared');
  });

  it('asks again for a link whose request failed', async () => {
    const [link] = links('again');
    const readers = [renderHook(() => useOgMetadata(link)), renderHook(() => useOgMetadata(link))];
    await requests[0].answer(refused());
    for (const { result } of readers) expect(result.current.error).toBeInstanceOf(Error);

    const later = renderHook(() => useOgMetadata(link));
    expect(requests).toHaveLength(2);
    await requests[1].answer(preview('Back'));
    expect(later.result.current.metadata?.title).toBe('Back');
  });

  it('reads nothing without a link', async () => {
    const { result } = renderHook(() => useOgMetadata(null));

    await waitFor(() => expect(result.current).toEqual({ metadata: null, isLoading: false, error: null }));
    expect(requests).toHaveLength(0);
  });

  it.each([
    'https://alice@example.invalid/og-a',
    'https://alice:secret@example.invalid/og-b',
    'https://alice%40home:s%3Acret@example.invalid/og-c',
    '<https://alice@example.invalid/og-d>',
    'https://ali\tce:secret@example.invalid/og-f',
    'https://example.invalid/og-g?u=https://alice:secret@other.invalid/',
  ])('never sends %s, a link with a username or password', (url) => {
    const { result } = renderHook(() => useOgMetadata(url));

    expect(requests).toHaveLength(0);
    expect(result.current).toEqual({ metadata: null, isLoading: false, error: null });
  });

  it('reads an ordinary link, @ in its path included', async () => {
    const url = 'https://example.invalid/@alice/og-e';
    const { result } = renderHook(() => useOgMetadata(url));
    await requests[0].answer(preview('Title'));

    expect(result.current.metadata?.title).toBe('Title');
    expect(requests.map(({ address }) => address)).toEqual([`/api/og-metadata?url=${encodeURIComponent(url)}`]);
  });
});
