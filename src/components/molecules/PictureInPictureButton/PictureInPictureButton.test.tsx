import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PictureInPictureButton } from './PictureInPictureButton';

const mocks = vi.hoisted(() => ({ usePictureInPicture: vi.fn() }));

vi.mock('@/hooks/usePictureInPicture/usePictureInPicture', () => ({
  usePictureInPicture: mocks.usePictureInPicture,
}));

const state = (overrides: Partial<{ shown: boolean; active: boolean; toggle: () => void }> = {}) => ({
  shown: true,
  active: false,
  toggle: vi.fn(),
  ...overrides,
});

describe('PictureInPictureButton', () => {
  let video: HTMLVideoElement;

  beforeEach(() => {
    video = document.createElement('video');
    mocks.usePictureInPicture.mockReset().mockReturnValue(state());
  });

  it('asks about the video it was given', () => {
    render(<PictureInPictureButton video={video} />);

    expect(mocks.usePictureInPicture).toHaveBeenCalledWith(video);
  });

  it('renders nothing where there is no picture-in-picture to offer (no video yet, or no support)', () => {
    mocks.usePictureInPicture.mockReturnValue(state({ shown: false }));

    const { container } = render(<PictureInPictureButton video={null} />);

    expect(mocks.usePictureInPicture).toHaveBeenCalledWith(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('is a button with one name in the corner of the video’s box, not pressed while the video is in the page', () => {
    render(<PictureInPictureButton video={video} />);

    const button = screen.getByRole('button', { name: 'Picture in picture' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveAttribute('data-variant', 'secondary');
    expect(button).toHaveAttribute('data-testid', 'picture-in-picture');
    expect(button).toHaveClass('absolute', 'top-2', 'right-2', 'z-10');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps its name and is pressed, in the brand variant, while the video is in its window', () => {
    mocks.usePictureInPicture.mockReturnValue(state({ active: true }));

    const { rerender } = render(<PictureInPictureButton video={video} />);

    const button = screen.getByRole('button', { name: 'Picture in picture' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('data-variant', 'brand');
    // Same place and size in both looks.
    expect(button).toHaveClass('absolute', 'top-2', 'right-2', 'z-10', 'size-8');

    // Back in the page: the plain look again.
    mocks.usePictureInPicture.mockReturnValue(state());
    rerender(<PictureInPictureButton video={video} />);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveAttribute('data-variant', 'secondary');
  });

  it('toggles the window on a press, which opens nothing around it', () => {
    const toggle = vi.fn();
    const onAround = vi.fn();
    mocks.usePictureInPicture.mockReturnValue(state({ toggle }));
    render(
      <div onClick={onAround}>
        <PictureInPictureButton video={video} />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Picture in picture' }));

    expect(toggle).toHaveBeenCalledTimes(1);
    expect(onAround).not.toHaveBeenCalled();
  });
});
