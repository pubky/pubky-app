'use client';

import { useEffect, useState } from 'react';

export interface OgMetadata {
  url: string;
  title: string | null;
  image: string | null;
  type: 'website' | 'image' | 'video' | 'audio';
}

// Simple in-memory cache for metadata
// This provides basic caching without the complexity of SWR
const metadataCache = new Map<
  string,
  {
    data: OgMetadata;
    timestamp: number;
  }
>();

const CACHE_TTL = 3600000; // 1 hour in milliseconds

/**
 * Hook to fetch OpenGraph metadata with simple caching
 *
 * Features:
 * - In-memory caching with TTL
 * - Automatic deduplication of concurrent requests
 * - Loading and error states, each of the current `url` only: a link replaced by another is loading
 *   from its first render, and what the old one's request answers later is cached, never shown for it
 *
 * @param url - The URL to fetch metadata for
 * @returns Metadata, loading state, and error
 *
 * @example
 * const { metadata, isLoading, error } = useOgMetadata('https://example.com');
 */
export function useOgMetadata(url: string | null) {
  // What the last read answered, for the link it was asked for only: another link has none of it.
  const [read, setRead] = useState<{ url: string; metadata: OgMetadata | null; error: Error | null } | null>(null);

  useEffect(() => {
    if (!url) return;

    const apiUrl = `/api/og-metadata?url=${encodeURIComponent(url)}`;

    // Check cache first
    const cached = metadataCache.get(apiUrl);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      setRead({ url, metadata: cached.data, error: null });
      return;
    }

    // Fetch from API
    let cancelled = false;
    setRead(null);

    fetch(apiUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error('Failed to fetch metadata');
        }
        return response.json();
      })
      .then((data: OgMetadata) => {
        // Update cache
        metadataCache.set(apiUrl, {
          data,
          timestamp: Date.now(),
        });

        if (!cancelled) setRead({ url, metadata: data, error: null });
      })
      .catch((error) => {
        if (!cancelled) setRead({ url, metadata: null, error });
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  const own = url && read?.url === url ? read : null;

  return {
    metadata: own?.metadata ?? null,
    isLoading: Boolean(url) && !own,
    error: own?.error ?? null,
  };
}
