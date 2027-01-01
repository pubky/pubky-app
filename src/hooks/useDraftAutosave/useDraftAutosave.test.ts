import { useEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_AUTOSAVE_DEBOUNCE_MS } from '@/config/drafts';
import { DraftController } from '@/controllers/draft/draft';
import type { DraftContent } from '@/pipes/draft/draft.types';
import { resetDraftAutosaveForTests, useDraftAutosave } from './useDraftAutosave';

const draft = (content: string): DraftContent => ({
  content,
  articleTitle: '',
  isArticle: false,
  tags: [],
  attachments: [],
  inlineMedia: [],
});

describe('useDraftAutosave', () => {
  let update: ReturnType<typeof vi.spyOn>;
  let remove: ReturnType<typeof vi.spyOn>;
  const isCurrent = () => true;
  beforeEach(() => {
    resetDraftAutosaveForTests();
    vi.useFakeTimers();
    update = vi.spyOn(DraftController, 'commitUpdateAutosave').mockResolvedValue();
    remove = vi.spyOn(DraftController, 'commitDeleteAutosave').mockResolvedValue();
    vi.spyOn(DraftController, 'captureSignedIn').mockReturnValue(isCurrent);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Writes run on a promise queue: let it drain before asserting
  const settle = () =>
    act(async () => {
      for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
    });

  const render = (initial: DraftContent, enabled = true) =>
    renderHook(({ value }) => useDraftAutosave({ enabled, draft: value }), { initialProps: { value: initial } });

  it('keeps the account a write was queued under while it waits behind a slow write', async () => {
    let finishSlow = () => {};
    update.mockImplementationOnce(() => new Promise<void>((resolve) => (finishSlow = resolve)));
    const queuedUnder = () => false;
    const { rerender } = render(draft(''));

    rerender({ value: draft('a') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    vi.mocked(DraftController.captureSignedIn).mockReturnValue(queuedUnder);
    rerender({ value: draft('ab') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    vi.mocked(DraftController.captureSignedIn).mockReturnValue(isCurrent);
    finishSlow();
    await settle();

    expect(update).toHaveBeenLastCalledWith(draft('ab'), queuedUnder);
  });

  it('writes the composer once it stops changing', async () => {
    const { rerender } = render(draft(''));

    rerender({ value: draft('h') });
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS - 1));
    await settle();
    expect(update).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(draft('hi'), isCurrent);
  });

  it('waits until typing stops, however many renders come in between', async () => {
    const { rerender } = render(draft(''));
    const partial = DRAFT_AUTOSAVE_DEBOUNCE_MS * 0.75;

    rerender({ value: draft('h') });
    act(() => vi.advanceTimersByTime(partial));
    rerender({ value: draft('hi') });
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(partial));
    await settle();
    expect(update).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS - partial));
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(draft('hi'), isCurrent);
  });

  it('never touches the autosave for a composer left empty', async () => {
    const { unmount } = render(draft(''));

    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    unmount();
    await settle();

    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('clears the autosave once the composer it wrote is emptied', async () => {
    const { rerender } = render(draft(''));
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));

    rerender({ value: draft('') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('writes at once when the composer unmounts', async () => {
    const { rerender, unmount } = render(draft(''));
    rerender({ value: draft('hi') });

    unmount();
    await settle();

    expect(update).toHaveBeenCalledWith(draft('hi'), isCurrent);
  });

  it('writes on unmount before an earlier hook of the composer cleans up, as its inline media session does', async () => {
    const session = new Map([['staged', new File(['x'], 'x.png', { type: 'image/png' })]]);
    const { rerender, unmount } = renderHook(
      ({ value }) => {
        useEffect(() => () => session.clear(), []);
        return useDraftAutosave({
          enabled: true,
          draft: value,
          unsent: () => ({ ...draft('typed'), inlineMedia: [...session].map(([uri, file]) => ({ uri, file })) }),
        });
      },
      { initialProps: { value: draft('') } },
    );
    rerender({ value: draft('t') });

    unmount();
    await settle();

    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: 'typed', inlineMedia: [expect.objectContaining({ uri: 'staged' })] }),
      isCurrent,
    );
  });

  it('writes at once when the page is hidden', async () => {
    const { rerender } = render(draft(''));
    rerender({ value: draft('hi') });

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await settle();

    expect(update).toHaveBeenCalledWith(draft('hi'), isCurrent);
  });

  it('writes typing in a composer that wrote nothing yet, but not the typing a clear left behind', async () => {
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ enabled: true, draft: draft(''), unsent: () => draft('hi') }),
    );

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await settle();
    expect(update).toHaveBeenLastCalledWith(draft('hi'), isCurrent);

    await act(() => result.current.clear());
    unmount();
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('keeps the account a clear was queued under while it waits behind a slow write', async () => {
    let finishSlow = () => {};
    update.mockImplementationOnce(() => new Promise<void>((resolve) => (finishSlow = resolve)));
    const queuedUnder = () => false;
    const { result, rerender } = render(draft(''));

    rerender({ value: draft('a') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    vi.mocked(DraftController.captureSignedIn).mockReturnValue(queuedUnder);
    const cleared = result.current.clear();
    vi.mocked(DraftController.captureSignedIn).mockReturnValue(isCurrent);
    finishSlow();
    await act(() => cleared);

    expect(remove).toHaveBeenCalledWith(queuedUnder);
  });

  it('writes what was typed when the page is hidden before the state caught up', async () => {
    let typed: DraftContent | null = draft('hi there');
    const { rerender } = renderHook(
      ({ value }) => useDraftAutosave({ enabled: true, draft: value, unsent: () => typed }),
      {
        initialProps: { value: draft('') },
      },
    );
    rerender({ value: draft('hi') });

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await settle();
    expect(update).toHaveBeenLastCalledWith(draft('hi there'), isCurrent);

    typed = null;
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('drops the waiting write and deletes the autosave when cleared', async () => {
    const { result, rerender, unmount } = render(draft(''));
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    update.mockClear();
    rerender({ value: draft('hi there') });

    await act(() => result.current.clear());
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    unmount();
    await settle();

    expect(update).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('leaves the autosave another composer wrote when an untouched one is cleared', async () => {
    const { result } = render(draft(''));

    await act(() => result.current.clear());

    expect(remove).not.toHaveBeenCalled();
  });

  it('leaves the autosave of an earlier visit when a composer that never took it is cleared', async () => {
    const reply = render(draft(''));
    reply.rerender({ value: draft('reply') });

    await act(() => reply.result.current.clear());
    reply.rerender({ value: draft('') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();

    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('leaves the autosave another composer wrote when one cleared before its first write', async () => {
    const home = render(draft(''));
    home.rerender({ value: draft('home') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    const reply = render(draft(''));
    reply.rerender({ value: draft('reply') });

    await act(() => reply.result.current.clear());

    expect(update).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('leaves the autosave another composer wrote when one is emptied before its first write', async () => {
    const home = render(draft(''));
    home.rerender({ value: draft('home') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    const reply = render(draft(''));

    reply.rerender({ value: draft('reply') });
    reply.rerender({ value: draft('') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();

    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes the autosave when the composer that restored it is cleared before writing', async () => {
    const home = render(draft(''));
    home.rerender({ value: draft('home') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    home.unmount();
    const restored = render(draft(''));
    restored.result.current.claim();
    restored.rerender({ value: draft('home') });

    await act(() => restored.result.current.clear());

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('writes nothing more once a cleared composer is emptied', async () => {
    const { result, rerender } = render(draft(''));
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();
    update.mockClear();
    await act(() => result.current.clear());

    rerender({ value: draft('') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    await settle();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });

  it('deletes after a write that started first has finished', async () => {
    let finishWrite!: () => void;
    update.mockReturnValueOnce(new Promise<void>((resolve) => (finishWrite = resolve)));
    const { result, rerender } = render(draft(''));
    rerender({ value: draft('hi') });
    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));

    const cleared = result.current.clear();
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();

    finishWrite();
    await act(() => cleared);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('writes nothing while disabled', async () => {
    const { rerender, unmount } = render(draft(''), false);
    rerender({ value: draft('hi') });

    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    unmount();
    await settle();

    expect(update).not.toHaveBeenCalled();
  });

  it('writes nothing while paused', async () => {
    const { rerender, unmount } = renderHook(
      ({ value }) => useDraftAutosave({ enabled: true, isPaused: () => true, draft: value }),
      { initialProps: { value: draft('') } },
    );
    rerender({ value: draft('teaser') });

    act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
    unmount();
    await settle();

    expect(update).not.toHaveBeenCalled();
  });

  describe('restore', () => {
    it('starts a second composer empty while the one that wrote the autosave is mounted', async () => {
      const home = render(draft(''));
      home.rerender({ value: draft('home') });
      act(() => vi.advanceTimersByTime(DRAFT_AUTOSAVE_DEBOUNCE_MS));
      await settle();
      const dialog = render(draft(''));

      expect(dialog.result.current.claim()).toBe(false);

      home.unmount();
      expect(dialog.result.current.claim()).toBe(true);
      dialog.unmount();
    });

    it('lets one mounted composer at a time restore the autosave', () => {
      const first = render(draft(''));
      const second = render(draft(''));

      expect(first.result.current.claim()).toBe(true);
      expect(second.result.current.claim()).toBe(false);

      first.unmount();
      expect(second.result.current.claim()).toBe(true);
      second.unmount();
    });

    it('frees the autosave once the composer that restored it is cleared', async () => {
      const first = render(draft('restored'));
      const second = render(draft(''));
      first.result.current.claim();

      await act(() => first.result.current.clear());

      expect(second.result.current.claim()).toBe(true);
      first.unmount();
      second.unmount();
    });
  });
});
