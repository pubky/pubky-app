import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VideoEmbedFrame } from './VideoEmbedFrame';

describe('VideoEmbedFrame', () => {
  it.each(['Vimeo', 'YouTube'] as const)(
    'labels the %s player with its video ID and applies the embed permissions',
    (provider) => {
      const url =
        provider === 'Vimeo' ? 'https://player.vimeo.com/video/123' : 'https://www.youtube-nocookie.com/embed/123';
      render(<VideoEmbedFrame provider={provider} videoId="123" src={url} />);

      const player = screen.getByTitle(provider + ' video 123');
      expect(player).toHaveAttribute('src', url);
      expect(player.getAttribute('sandbox')?.split(' ')).toEqual(
        expect.arrayContaining(['allow-scripts', 'allow-presentation', 'allow-popups-to-escape-sandbox']),
      );
    },
  );

  // The frame runs scripts with its own origin, so anything but a listed player origin (a user-supplied
  // address, the app's own origin, a `javascript:` URL) must never reach `src`.
  it.each([
    'https://evil.example/embed/123',
    'https://www.youtube-nocookie.com.evil.example/embed/123',
    'http://www.youtube-nocookie.com/embed/123',
    'https://player.vimeo.com@evil.example/video/123',
    `${window.location.origin}/post/abc/def`,
    'javascript:alert(1)//https://player.vimeo.com/video/123',
    'data:text/html,<script>alert(1)</script>',
    'not a url',
  ])('renders no frame for %s', (src) => {
    const { container } = render(<VideoEmbedFrame provider="YouTube" videoId="123" src={src} />);

    expect(container.querySelector('iframe')).toBeNull();
  });
});
