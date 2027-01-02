import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import * as detectModule from '@/libs/translation/translation.detect';
import * as serviceModule from '@/libs/translation/translation.service';
import { useTranslationStore } from '@/stores/translation/translation.store';
import { usePostTranslation } from './usePostTranslation';

describe('usePostTranslation', () => {
  beforeEach(() => {
    useTranslationStore.setState({ targetLanguage: 'en' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides controls when post is reliably detected as the target language', async () => {
    vi.spyOn(detectModule, 'detectPostLanguage').mockResolvedValue({
      language: 'en',
      confidence: 0.95,
      reliable: true,
      method: 'local',
    });

    const { result } = renderHook(() => usePostTranslation({ content: 'This post is already written in English.' }));

    await waitFor(() => expect(result.current.detected).not.toBeNull());
    expect(result.current.shouldShowControl).toBe(false);
  });

  it('offers Translate for foreign posts, reports progress, toggles original/translated, and supports source override', async () => {
    vi.spyOn(detectModule, 'detectPostLanguage').mockResolvedValue({
      language: 'es',
      confidence: 0.95,
      reliable: true,
      method: 'local',
    });

    const translateSpy = vi
      .spyOn(serviceModule, 'translatePostText')
      .mockImplementationOnce(async ({ onProgress }) => {
        onProgress?.({ phase: 'downloading', percent: 45, loadedBytes: 4_500_000, totalBytes: 10_000_000 });
        return {
          translatedText: 'Good morning everyone!',
          sourceLanguage: 'es',
          targetLanguage: 'en',
          method: 'bergamot',
          pivotedThroughEnglish: false,
        };
      })
      .mockResolvedValueOnce({
        translatedText: 'Good morning everyone (re-translated from Portuguese)!',
        sourceLanguage: 'pt',
        targetLanguage: 'en',
        method: 'bergamot',
        pivotedThroughEnglish: false,
      });

    const { result } = renderHook(() => usePostTranslation({ content: 'Bom dia a todos!' }));

    await waitFor(() => expect(result.current.shouldShowControl).toBe(true));
    expect(result.current.sourceLanguage).toBe('es');

    await act(async () => {
      await result.current.translate();
    });

    expect(result.current.status).toBe('translated');
    expect(result.current.showingTranslation).toBe(true);
    expect(result.current.translatedContent).toBe('Good morning everyone!');

    // Toggle back to original and restore from in-memory cache without re-running engine
    act(() => {
      result.current.showOriginal();
    });
    expect(result.current.showingTranslation).toBe(false);
    expect(result.current.translatedContent).toBeNull();

    act(() => {
      result.current.showTranslation();
    });
    expect(result.current.showingTranslation).toBe(true);
    expect(translateSpy).toHaveBeenCalledTimes(1);

    // Override detected source language (Spanish -> Portuguese) and re-translate
    await act(async () => {
      await result.current.changeSourceLanguage('pt');
    });

    expect(translateSpy).toHaveBeenCalledTimes(2);
    expect(translateSpy.mock.calls[1][0].sourceLanguage).toBe('pt');
    expect(result.current.sourceLanguage).toBe('pt');
    expect(result.current.translatedContent).toBe('Good morning everyone (re-translated from Portuguese)!');
  });

  it('opens source picker when auto-detection is uncertain', async () => {
    vi.spyOn(detectModule, 'detectPostLanguage').mockResolvedValue({
      language: null,
      confidence: 0,
      reliable: false,
      method: 'local',
    });

    const { result } = renderHook(() => usePostTranslation({ content: 'Hola!' }));

    await waitFor(() => expect(result.current.shouldShowControl).toBe(true));

    await act(async () => {
      await result.current.translate();
    });

    expect(result.current.needsSourcePicker).toBe(true);
    expect(result.current.status).toBe('idle');
  });

  it('translates both title and body for articles', async () => {
    vi.spyOn(detectModule, 'detectPostLanguage').mockResolvedValue({
      language: 'sw',
      confidence: 0.95,
      reliable: true,
      method: 'local',
    });
    vi.spyOn(serviceModule, 'translatePostText')
      .mockResolvedValueOnce({
        translatedText: 'Translated article body.',
        sourceLanguage: 'sw',
        targetLanguage: 'en',
        method: 'bergamot',
        pivotedThroughEnglish: false,
      })
      .mockResolvedValueOnce({
        translatedText: 'Translated article title',
        sourceLanguage: 'sw',
        targetLanguage: 'en',
        method: 'bergamot',
        pivotedThroughEnglish: false,
      });

    const { result } = renderHook(() =>
      usePostTranslation({ title: 'Kichwa cha makala', content: 'Maandishi ya makala.' }),
    );

    await waitFor(() => expect(result.current.shouldShowControl).toBe(true));

    await act(async () => {
      await result.current.translate();
    });

    expect(result.current.translatedTitle).toBe('Translated article title');
    expect(result.current.translatedContent).toBe('Translated article body.');
  });

  it('surfaces friendly errors and retries cleanly', async () => {
    vi.spyOn(detectModule, 'detectPostLanguage').mockResolvedValue({
      language: 'fr',
      confidence: 0.95,
      reliable: true,
      method: 'local',
    });
    vi.spyOn(serviceModule, 'translatePostText')
      .mockRejectedValueOnce(
        Err.network(NetworkErrorCode.OFFLINE, 'Offline', {
          service: ErrorService.Local,
          operation: 'download',
          context: { reason: 'offline' },
        }),
      )
      .mockResolvedValueOnce({
        translatedText: 'Hello world',
        sourceLanguage: 'fr',
        targetLanguage: 'en',
        method: 'bergamot',
        pivotedThroughEnglish: false,
      });

    const { result } = renderHook(() => usePostTranslation({ content: 'Bonjour tout le monde' }));
    await waitFor(() => expect(result.current.shouldShowControl).toBe(true));

    await act(async () => {
      await result.current.translate();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorReason).toBe('offline');

    await act(async () => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.status).toBe('translated'));
    expect(result.current.translatedContent).toBe('Hello world');
  });
});
