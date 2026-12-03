import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TResourceModerationStatus } from '@/hooks/useResourceModeration/useResourceModeration.types';
import { ResourceModerationProvider } from '@/molecules/ResourceMediaBlurred/ResourceModerationContext';
import { ResourceAudioPlayer } from './ResourceAudioPlayer';
import { getPagePlayer } from './useResourcePlayer';

const SRC = 'https://cdn.example.org/episode-1.mp3';
const EPISODE = 'https://show.example.org/episodes/1';
const PAGE = `/resource?uri=${encodeURIComponent(EPISODE)}`;

describe('ResourceAudioPlayer', () => {
  const row = (testId = 'episode') => screen.getByTestId(testId);

  it('shows the file as one row before a press: Play, its title, date and length, loading nothing', () => {
    render(
      <ResourceAudioPlayer
        src={SRC}
        resource={EPISODE}
        title="Episode one"
        date="Mar 4, 2026"
        length="45:28"
        data-testid="episode"
      />,
    );

    expect(within(row()).getByRole('button', { name: 'Play Episode one' })).toBeInTheDocument();
    expect(within(row()).getByText('Episode one')).not.toHaveClass('sr-only');
    expect(row()).toHaveTextContent('Mar 4, 2026 · 45:28');
    expect(row().querySelector('audio, iframe')).toBeNull();
    expect(screen.queryByTestId('resource-audio-controls')).not.toBeInTheDocument();
    // No page of its own: the title is no link, and a row that leads no list shows no cover.
    expect(screen.queryByTestId('play-stand-in-title')).not.toBeInTheDocument();
    expect(row().querySelector('[data-testid^="resource-audio-art"]')).toBeNull();
  });

  it('leaves out a date or a length it was not given', () => {
    render(
      <ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" length="45:28" data-testid="episode" />,
    );

    expect(row()).toHaveTextContent('45:28');
    expect(row()).not.toHaveTextContent('·');
  });

  it('opens its page from the title, in a new tab where links may not navigate', () => {
    const { rerender } = render(<ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" href={PAGE} />);

    expect(screen.getByTestId('play-stand-in-title')).toHaveAttribute('href', PAGE);
    expect(screen.getByTestId('play-stand-in-title')).not.toHaveAttribute('target');

    rerender(<ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" href={PAGE} linkTarget="_blank" />);

    expect(screen.getByTestId('play-stand-in-title')).toHaveAttribute('target', '_blank');
  });

  it('leaves the title to screen readers in a card whose heading names it', () => {
    render(<ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" hideTitle />);

    expect(screen.getByText('Episode one')).toHaveClass('sr-only');
  });

  it('shows a cover beside the row that leads its list, the type’s tile without an image', () => {
    const { rerender } = render(
      <ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" featured image="/api/image?uri=a&src=b" />,
    );

    expect(screen.getByTestId('resource-audio-art')).toBeInTheDocument();

    rerender(<ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" featured />);

    expect(screen.getByTestId('resource-audio-art-tile')).toBeInTheDocument();
  });

  it('replaces the row with the app’s audio player on Play, started by that press', () => {
    render(
      <ResourceAudioPlayer
        src={SRC}
        resource={EPISODE}
        title="Episode one"
        from="The show"
        href={PAGE}
        data-testid="episode"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play Episode one' }));

    const audio = within(row()).getByTestId('resource-player-audio');
    expect(audio).toHaveAttribute('src', SRC);
    expect(audio).toHaveAttribute('autoplay');
    const controls = within(row()).getByTestId('resource-audio-controls');
    expect(within(controls).getByTestId('resource-audio-title')).toHaveTextContent('Episode one');
    expect(within(controls).getByTestId('resource-audio-from')).toHaveTextContent('The show');
    // The row's own Play is gone: the player's Play/Pause stands for it.
    expect(screen.getByRole('button', { name: 'Play Episode one' })).toBe(screen.getByTestId('resource-audio-toggle'));
  });

  it('plays one at a time: Play on another row closes the first one’s player', () => {
    render(
      <>
        <ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" data-testid="first" />
        <ResourceAudioPlayer
          src="https://cdn.example.org/episode-2.mp3"
          resource="https://show.example.org/episodes/2"
          title="Episode two"
          data-testid="second"
        />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play Episode one' }));
    expect(row('first').querySelector('audio')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Play Episode two' }));

    expect(row('first').querySelector('audio')).toBeNull();
    expect(within(row('first')).getByRole('button', { name: 'Play Episode one' })).toBeInTheDocument();
    expect(within(row('second')).getByTestId('resource-player-audio')).toHaveAttribute(
      'src',
      'https://cdn.example.org/episode-2.mp3',
    );
  });

  describe('a resource the moderator tags while its audio is loaded', () => {
    const Moderated = ({ status }: { status: TResourceModerationStatus }) => (
      <ResourceModerationProvider value={{ status, reveal: () => {} }}>
        <ResourceAudioPlayer src={SRC} resource={EPISODE} title="Episode one" data-testid="episode" />
      </ResourceModerationProvider>
    );

    it('unloads the audio, back to the row whose Play only reveals, and loads nothing again once revealed', () => {
      const { rerender } = render(<Moderated status="clear" />);
      fireEvent.click(screen.getByRole('button', { name: 'Play Episode one' }));
      expect(row().querySelector('audio')).not.toBeNull();

      rerender(<Moderated status="blurred" />);

      expect(row().querySelector('audio')).toBeNull();
      expect(screen.queryByTestId('resource-audio-controls')).not.toBeInTheDocument();
      expect(getPagePlayer()).toBeNull();
      expect(within(row()).getByRole('button', { name: 'Show moderated content' })).toBeInTheDocument();

      rerender(<Moderated status="clear" />);
      expect(row().querySelector('audio')).toBeNull();
      expect(within(row()).getByRole('button', { name: 'Play Episode one' })).toBeInTheDocument();
    });

    it('keeps the audio while the tags are only read again', () => {
      const { rerender } = render(<Moderated status="clear" />);
      fireEvent.click(screen.getByRole('button', { name: 'Play Episode one' }));
      const audio = within(row()).getByTestId('resource-player-audio');

      rerender(<Moderated status="pending" />);

      expect(within(row()).getByTestId('resource-player-audio')).toBe(audio);
      expect(getPagePlayer()).not.toBeNull();
    });
  });
});
