import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VideoEmbedFrame } from './VideoEmbedFrame';

describe('VideoEmbedFrame', () => {
  it.each(['Vimeo', 'YouTube'] as const)(
    'labels the %s player with its video ID and applies the embed permissions',
    (provider) => {
      const url = provider === 'Vimeo' ? 'https://player.vimeo.com/video/123' : 'https://www.youtube.com/embed/123';
      render(<VideoEmbedFrame provider={provider} videoId="123" src={url} />);

      const player = screen.getByTitle(provider + ' video 123');
      expect(player).toHaveAttribute('src', url);
      expect(player.getAttribute('sandbox')?.split(' ')).toEqual(
        expect.arrayContaining(['allow-scripts', 'allow-presentation', 'allow-popups-to-escape-sandbox']),
      );
    },
  );
});
