import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as modelsModule from '@/libs/translation/translation.models';
import { useTranslationStore } from '@/stores/translation/translation.store';
import { TranslationSettings } from './TranslationSettings';

describe('TranslationSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    useTranslationStore.setState({ targetLanguage: 'en' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lets the user search and select any supported target language (EuroNano, AfriNano, or bilingual)', async () => {
    const statsSpy = vi
      .spyOn(modelsModule, 'getCachedTranslationModelsStats')
      .mockResolvedValue({ fileCount: 0, totalBytes: 0 });

    render(<TranslationSettings />);
    await waitFor(() => expect(statsSpy).toHaveBeenCalledTimes(1));

    const trigger = screen.getByTestId('translation-target-language-trigger');
    expect(trigger).toHaveTextContent('English');

    fireEvent.click(trigger);

    const search = screen.getByTestId('translation-language-search');
    fireEvent.change(search, { target: { value: 'Yoruba' } });
    fireEvent.click(screen.getByTestId('translation-lang-option-yo'));

    expect(useTranslationStore.getState().targetLanguage).toBe('yo');
    expect(trigger).toHaveTextContent('Yoruba');
  });

  it('displays cached model storage size and clears Cache Storage when requested', async () => {
    vi.spyOn(modelsModule, 'getCachedTranslationModelsStats').mockResolvedValue({
      fileCount: 2,
      totalBytes: 18 * 1024 * 1024,
    });
    const clearSpy = vi.spyOn(modelsModule, 'clearCachedTranslationModels').mockResolvedValue(true);

    render(<TranslationSettings />);

    await waitFor(() => expect(screen.getByTestId('translation-cache-section')).toBeInTheDocument());
    expect(screen.getByTestId('translation-cache-section')).toHaveTextContent('18 MB');

    fireEvent.click(screen.getByTestId('translation-clear-cache-btn'));
    await waitFor(() => expect(clearSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('translation-cache-section')).not.toBeInTheDocument());
  });
});
