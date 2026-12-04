import dynamic from 'next/dynamic';
import { isPinakesConfigured } from '@/config/pinakes';
import type { EmbedData, EmbedProvider, EmbedRenderOptions } from '../Provider.types';
import { GenericPreview } from './GenericPreview';
import { GenericPreviewSkeleton } from './GenericPreview.skeleton';
import { GenericResourcePreview } from './GenericResourcePreview';

/**
 * A text link's card (a preview that says nothing, read by Pinakes) is drawn only with Pinakes configured, so
 * its code loads on demand, the preview's skeleton holding the place as while the link's metadata is read.
 */
const GenericLinkPreview = dynamic(() => import('./GenericLinkPreview').then((module) => module.GenericLinkPreview), {
  loading: GenericPreviewSkeleton,
});

/**
 * Generic embed provider
 * Implements the standard EmbedProvider interface
 * Uses client-side SWR for caching and deduplication
 */
export const Generic: EmbedProvider = {
  /**
   * This provider will support all domains not included in the others
   */
  domains: [],

  /**
   * Parse Generic URL and return embed information
   * Returns the URL immediately - fetching happens in the component with SWR
   */
  parseEmbed: (url: string): EmbedData => {
    // Just return the URL - the component will handle fetching with SWR
    return { type: 'url', value: url };
  },

  /**
   * Render the link a post embeds as an external resource card (when Pinakes is configured); a link
   * that is only in the post's text keeps the generic website preview, or its card when that preview
   * says nothing (`GenericLinkPreview`)
   */
  renderEmbed: (embedData: EmbedData, options?: EmbedRenderOptions) => {
    // Type guard: ensure we have a URL type
    if (embedData.type !== 'url') return null;

    if (!options?.isPostEmbed) {
      // Without Pinakes a text link only ever shows its own preview (as `GenericLinkPreview` would).
      if (!isPinakesConfigured()) return <GenericPreview url={embedData.value} />;
      return <GenericLinkPreview url={embedData.value} isComposing={options?.isComposing} />;
    }

    return <GenericResourcePreview url={embedData.value} isComposing={options.isComposing} />;
  },
};
