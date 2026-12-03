import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePictureInPicture } from './usePictureInPicture';

type PictureInPictureDocument = Document & {
  pictureInPictureEnabled?: boolean;
  pictureInPictureElement?: Element | null;
};

/** The browser's picture-in-picture API, as Chromium and Safari have it. */
function installPictureInPicture() {
  const doc = document as PictureInPictureDocument;
  Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
  Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, writable: true, value: null });
  const exit = vi.fn(() => {
    const was = doc.pictureInPictureElement;
    doc.pictureInPictureElement = null;
    was?.dispatchEvent(new Event('leavepictureinpicture'));
    return Promise.resolve();
  });
  Object.defineProperty(document, 'exitPictureInPicture', { configurable: true, value: exit });
  const request = vi.fn(function (this: HTMLVideoElement) {
    doc.pictureInPictureElement = this;
    this.dispatchEvent(new Event('enterpictureinpicture'));
    return Promise.resolve({} as PictureInPictureWindow);
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', { configurable: true, value: request });
  return { request, exit, doc };
}

const makeVideo = () => document.body.appendChild(document.createElement('video'));

describe('usePictureInPicture', () => {
  let pip: ReturnType<typeof installPictureInPicture>;

  beforeEach(() => {
    pip = installPictureInPicture();
  });

  afterEach(() => {
    delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture;
    delete (document as { pictureInPictureEnabled?: unknown }).pictureInPictureEnabled;
    delete (document as { pictureInPictureElement?: unknown }).pictureInPictureElement;
    delete (document as { exitPictureInPicture?: unknown }).exitPictureInPicture;
    document.body.replaceChildren();
  });

  it('offers nothing while there is no video', () => {
    const { result } = renderHook(() => usePictureInPicture(null));

    expect(result.current).toMatchObject({ shown: false, active: false });
    act(() => result.current.toggle());
    expect(pip.request).not.toHaveBeenCalled();
  });

  it('offers the control where the browser offers picture-in-picture for the video', () => {
    const { result } = renderHook(() => usePictureInPicture(makeVideo()));

    expect(result.current).toMatchObject({ shown: true, active: false });
  });

  it.each([
    [
      'the document does not enable it (Firefox)',
      () => Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false }),
    ],
    [
      'the video has no request method (no API)',
      () => delete (HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }).requestPictureInPicture,
    ],
  ])('offers nothing where %s', (_case, withdraw) => {
    withdraw();
    const video = makeVideo();

    const { result } = renderHook(() => usePictureInPicture(video));

    expect(result.current).toMatchObject({ shown: false, active: false });
    act(() => result.current.toggle());
    expect(pip.request).not.toHaveBeenCalled();
    expect(pip.exit).not.toHaveBeenCalled();
  });

  it('offers nothing for a video that turned its picture-in-picture off', () => {
    const video = makeVideo();
    Object.defineProperty(video, 'disablePictureInPicture', { configurable: true, value: true });

    const { result } = renderHook(() => usePictureInPicture(video));

    expect(result.current.shown).toBe(false);
  });

  it('asks for the window on a press and brings the video back on the next', () => {
    const video = makeVideo();
    const { result } = renderHook(() => usePictureInPicture(video));

    act(() => result.current.toggle());
    expect(pip.request).toHaveBeenCalledTimes(1);
    expect(pip.request.mock.contexts[0]).toBe(video);
    expect(result.current.active).toBe(true);

    act(() => result.current.toggle());
    expect(pip.exit).toHaveBeenCalledTimes(1);
    expect(result.current.active).toBe(false);
  });

  it('follows the video’s own events: the browser’s control, the window’s close', () => {
    const video = makeVideo();
    const { result } = renderHook(() => usePictureInPicture(video));

    act(() => {
      video.dispatchEvent(new Event('enterpictureinpicture'));
    });
    expect(result.current.active).toBe(true);

    act(() => {
      video.dispatchEvent(new Event('leavepictureinpicture'));
    });
    expect(result.current.active).toBe(false);
    expect(pip.request).not.toHaveBeenCalled();
    expect(pip.exit).not.toHaveBeenCalled();
  });

  it('says so for a video that is already in its window when the control comes', () => {
    const video = makeVideo();
    pip.doc.pictureInPictureElement = video;

    const { result } = renderHook(() => usePictureInPicture(video));

    expect(result.current.active).toBe(true);
    act(() => result.current.toggle());
    expect(pip.request).not.toHaveBeenCalled();
    expect(pip.exit).toHaveBeenCalledTimes(1);
  });

  it('is not active for another video than the one in the window, and follows the video it has now', () => {
    const first = makeVideo();
    const second = makeVideo();
    const { result, rerender } = renderHook(({ video }: { video: HTMLVideoElement }) => usePictureInPicture(video), {
      initialProps: { video: first },
    });
    act(() => result.current.toggle());
    expect(result.current.active).toBe(true);

    rerender({ video: second });
    expect(result.current).toMatchObject({ shown: true, active: false });

    act(() => {
      second.dispatchEvent(new Event('enterpictureinpicture'));
    });
    expect(result.current.active).toBe(true);
    // The first video leaving its window says nothing about the second.
    act(() => {
      first.dispatchEvent(new Event('leavepictureinpicture'));
    });
    expect(result.current.active).toBe(true);
  });

  it('stops listening when it unmounts', () => {
    const video = makeVideo();
    const remove = vi.spyOn(video, 'removeEventListener');
    const { unmount } = renderHook(() => usePictureInPicture(video));

    unmount();

    expect(remove).toHaveBeenCalledWith('enterpictureinpicture', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('leavepictureinpicture', expect.any(Function));
  });

  it('stays as it is when the browser refuses the window or the way back', async () => {
    const video = makeVideo();
    // Plain functions: a mock would take the refusal itself, and one the hook left unhandled fails the run.
    Object.defineProperty(video, 'requestPictureInPicture', {
      configurable: true,
      value: () => Promise.reject(new DOMException('not allowed', 'NotAllowedError')),
    });
    Object.defineProperty(document, 'exitPictureInPicture', {
      configurable: true,
      value: () => Promise.reject(new DOMException('gone', 'InvalidStateError')),
    });
    const { result } = renderHook(() => usePictureInPicture(video));

    await act(async () => {
      result.current.toggle();
    });
    expect(result.current.active).toBe(false);

    pip.doc.pictureInPictureElement = video;
    await act(async () => {
      video.dispatchEvent(new Event('enterpictureinpicture'));
      result.current.toggle();
    });
    expect(result.current.active).toBe(true);
  });
});
