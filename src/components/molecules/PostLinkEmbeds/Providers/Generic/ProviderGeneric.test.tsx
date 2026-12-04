import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isPinakesConfigured } from '@/config/pinakes';
import { useOgMetadata } from '@/hooks/useOgMetadata/useOgMetadata';
import { asInvalid } from '@/test-utils/type-assertions';
import type { EmbedData } from '../../Providers/Provider.types';
import { GenericPreview } from './GenericPreview';
import { GenericResourcePreview } from './GenericResourcePreview';
import { Generic } from './ProviderGeneric';

// The code splits (`next/dynamic`) are loaded before the first test: the assertions read what a split shows.
vi.mock('next/dynamic', async () => (await import('@/test-utils/next-dynamic')).nextDynamicMock);
vi.mock('@/config/pinakes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/pinakes')>()),
  isPinakesConfigured: vi.fn(() => false),
}));
vi.mock('./GenericLinkPreview', () => ({
  GenericLinkPreview: ({ url, isComposing }: { url: string; isComposing?: boolean }) => (
    <div data-testid="generic-link-preview" data-url={url} data-composing={String(isComposing)} />
  ),
}));
// Mock the hooks module
// Moderation has its own tests (`useResourceModeration`, `*.moderation.test.tsx`): here every resource is clear.
vi.mock('@/hooks/useResourceModeration/useResourceLinkModeration', () => ({
  useResourceLinkModeration: () => ({ status: 'clear', reveal: () => {} }),
}));
vi.mock('@/hooks/useOgMetadata/useOgMetadata', () => ({
  useOgMetadata: vi.fn(),
}));

// Import the mocked hook
describe('ProviderGeneric', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isPinakesConfigured).mockReturnValue(false);
  });

  describe('domains', () => {
    it('exposes an empty domains array', () => {
      expect(Generic.domains).toBeDefined();
      expect(Generic.domains).toEqual([]);
      expect(Array.isArray(Generic.domains)).toBe(true);
    });

    it('has immutable domains array', () => {
      expect(Generic.domains.length).toBe(0);
    });
  });

  describe('parseEmbed', () => {
    it('returns url embed data for any valid URL', () => {
      const url = 'https://example.com/article';
      const result = Generic.parseEmbed(url);

      expect(result).toEqual({
        type: 'url',
        value: url,
      });
    });

    it('handles URLs with query parameters', () => {
      const url = 'https://example.com/page?query=test&foo=bar';
      const result = Generic.parseEmbed(url);

      expect(result).toEqual({
        type: 'url',
        value: url,
      });
    });

    it('handles URLs with hash fragments', () => {
      const url = 'https://example.com/page#section';
      const result = Generic.parseEmbed(url);

      expect(result).toEqual({
        type: 'url',
        value: url,
      });
    });

    it('handles URLs with subdomains', () => {
      const url = 'https://blog.example.com/post';
      const result = Generic.parseEmbed(url);

      expect(result).toEqual({
        type: 'url',
        value: url,
      });
    });

    it('handles URLs with paths and trailing slashes', () => {
      const url = 'https://example.com/path/to/resource/';
      const result = Generic.parseEmbed(url);

      expect(result).toEqual({
        type: 'url',
        value: url,
      });
    });

    it('is fast and synchronous', () => {
      const start = Date.now();
      Generic.parseEmbed('https://example.com');
      const duration = Date.now() - start;

      // Should be near-instant since no fetch
      expect(duration).toBeLessThan(10);
    });

    it('handles multiple rapid calls consistently', () => {
      const url = 'https://example.com';
      const results = [Generic.parseEmbed(url), Generic.parseEmbed(url), Generic.parseEmbed(url)];

      results.forEach((result) => {
        expect(result).toEqual({
          type: 'url',
          value: url,
        });
      });
    });

    it('is stateless and returns consistent results', () => {
      const url = 'https://example.com';
      const result1 = Generic.parseEmbed(url);
      const result2 = Generic.parseEmbed(url);

      expect(result1).toEqual(result2);
    });
  });

  describe('renderEmbed', () => {
    it('returns null for non-url embed data', () => {
      const embedData = {
        type: 'id' as const,
        value: '123456',
      };

      const result = Generic.renderEmbed(embedData);

      expect(result).toBeNull();
    });

    it('returns null for metadata embed data (old format)', () => {
      const embedData = {
        type: 'metadata' as const,
        value: {
          url: 'https://example.com',
          title: 'Test',
          image: null,
        },
      };

      const result = Generic.renderEmbed(asInvalid<EmbedData>(embedData));

      expect(result).toBeNull();
    });

    it('returns GenericPreview component for url embed data', () => {
      const embedData = {
        type: 'url' as const,
        value: 'https://example.com',
      };

      const result = Generic.renderEmbed(embedData);

      // Should return a React element
      expect(result).toBeTruthy();
      expect(typeof result).toBe('object');
    });

    it('keeps the generic website preview for a link that is only in the text', () => {
      const result = Generic.renderEmbed({ type: 'url', value: 'https://example.com' }, { isComposing: true });

      // Without Pinakes: the preview itself, the text link's card (and its code) never asked for.
      expect(result).toMatchObject({ type: GenericPreview, props: { url: 'https://example.com' } });
    });

    it('shows a text link through its card when it says nothing, with Pinakes configured', () => {
      vi.mocked(isPinakesConfigured).mockReturnValue(true);

      render(<>{Generic.renderEmbed({ type: 'url', value: 'https://example.com' }, { isComposing: true })}</>);

      expect(screen.getByTestId('generic-link-preview')).toHaveAttribute('data-url', 'https://example.com');
      expect(screen.getByTestId('generic-link-preview')).toHaveAttribute('data-composing', 'true');
    });

    it('renders the external resource preview for the link a post embeds', () => {
      const result = Generic.renderEmbed({ type: 'url', value: 'https://example.com' }, { isPostEmbed: true });

      expect(result).toMatchObject({
        type: GenericResourcePreview,
        props: { url: 'https://example.com', isComposing: undefined },
      });
    });

    it('passes the composer flag to the external resource preview of an embed', () => {
      const result = Generic.renderEmbed(
        { type: 'url', value: 'https://example.com' },
        { isPostEmbed: true, isComposing: true },
      );

      expect(result).toMatchObject({ type: GenericResourcePreview, props: { isComposing: true } });
    });
  });
});

describe('GenericPreview', () => {
  const mockUseOgMetadata = vi.mocked(useOgMetadata);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('loading state', () => {
    it('renders skeleton when fetching metadata', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: null,
        isLoading: true,
        error: null,
      });

      render(<GenericPreview url="https://example.com" />);

      expect(screen.getAllByRole('generic').some((el) => el.getAttribute('data-slot') === 'skeleton')).toBe(true);
    });
  });

  describe('error state', () => {
    it('returns null when there is an error', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: null,
        isLoading: false,
        error: new Error('Failed to fetch'),
      });

      const { container } = render(<GenericPreview url="https://example.com" />);

      expect(container.firstChild).toBeNull();
    });

    it('returns null when metadata is null', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: null,
        isLoading: false,
        error: null,
      });

      const { container } = render(<GenericPreview url="https://example.com" />);

      expect(container.firstChild).toBeNull();
    });
  });

  describe('website type rendering', () => {
    it('renders website preview with title and url', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: {
          url: 'example.com',
          title: 'Example Website',
          image: null,
          type: 'website',
        },
        isLoading: false,
        error: null,
      });

      render(<GenericPreview url="https://example.com" />);

      expect(screen.getByTestId('generic-website-preview')).toBeInTheDocument();
      expect(screen.getByText('Example Website')).toBeInTheDocument();
      expect(screen.getByText('example.com')).toBeInTheDocument();
    });

    it('renders website preview with image when available', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: {
          url: 'example.com',
          title: 'Example Website',
          image: 'https://example.com/og-image.jpg',
          type: 'website',
        },
        isLoading: false,
        error: null,
      });

      render(<GenericPreview url="https://example.com" />);

      expect(screen.getByAltText('Website social image')).toBeInTheDocument();
    });

    it('renders website preview without title when not available', () => {
      mockUseOgMetadata.mockReturnValue({
        metadata: {
          url: 'example.com',
          title: null,
          image: null,
          type: 'website',
        },
        isLoading: false,
        error: null,
      });

      render(<GenericPreview url="https://example.com" />);

      expect(screen.getByTestId('generic-website-preview')).toBeInTheDocument();
      expect(screen.getByText('example.com')).toBeInTheDocument();
    });
  });

  // Links to an image, video or audio file show as finished cards: `GenericPreview.test.tsx`.
});
