import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UsePostTranslationResult } from '@/hooks/usePostTranslation/usePostTranslation.types';
import { PostTranslationBar } from './PostTranslationBar';

function createTranslationState(overrides: Partial<UsePostTranslationResult> = {}): UsePostTranslationResult {
  return {
    status: 'idle',
    shouldShowControl: true,
    showingTranslation: false,
    translatedContent: null,
    translatedTitle: null,
    sourceLanguage: 'es',
    targetLanguage: 'en',
    detected: { language: 'es', confidence: 0.95, reliable: true, method: 'local' },
    needsSourcePicker: false,
    progress: null,
    method: null,
    pivotedThroughEnglish: false,
    errorReason: null,
    hasCachedTranslation: false,
    translate: vi.fn().mockResolvedValue(undefined),
    changeSourceLanguage: vi.fn().mockResolvedValue(undefined),
    showOriginal: vi.fn(),
    showTranslation: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    dismissSourcePicker: vi.fn(),
    ...overrides,
  };
}

describe('PostTranslationBar', () => {
  it('renders nothing when shouldShowControl is false', () => {
    const { container } = render(
      <PostTranslationBar translation={createTranslationState({ shouldShowControl: false })} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('triggers translate and stops click propagation to parent card', () => {
    const cardClick = vi.fn();
    const translation = createTranslationState();

    render(
      <div onClick={cardClick}>
        <PostTranslationBar translation={translation} />
      </div>,
    );

    const button = screen.getByTestId('post-translation-trigger');
    expect(button).toHaveTextContent('Translate');
    fireEvent.click(button);

    expect(translation.translate).toHaveBeenCalledTimes(1);
    expect(cardClick).not.toHaveBeenCalled();
  });

  it('renders model download progress percentage, byte counter, and cancel button', () => {
    const translation = createTranslationState({
      status: 'downloading',
      progress: {
        phase: 'downloading',
        percent: 62,
        loadedBytes: 11_100_000,
        totalBytes: 17_900_000,
      },
    });

    render(<PostTranslationBar translation={translation} />);

    expect(screen.getByTestId('post-translation-progress')).toHaveTextContent('Downloading translation model…');
    expect(screen.getByTestId('post-translation-progress')).toHaveTextContent('62%');
    fireEvent.click(screen.getByTestId('post-translation-cancel'));
    expect(translation.cancel).toHaveBeenCalledTimes(1);
  });

  it('renders Translated from <Language> · Change · Show original and re-translates on source override', () => {
    const translation = createTranslationState({
      status: 'translated',
      showingTranslation: true,
      sourceLanguage: 'es',
      translatedContent: 'Hello world',
    });

    render(<PostTranslationBar translation={translation} />);

    expect(screen.getByTestId('post-translation-meta')).toHaveTextContent('Translated from Spanish');

    // Open Change source picker, search for Swahili, and select it
    fireEvent.click(screen.getByTestId('post-translation-change-source'));
    const search = screen.getByTestId('translation-language-search');
    fireEvent.change(search, { target: { value: 'Swahili' } });
    fireEvent.click(screen.getByTestId('translation-lang-option-sw'));

    expect(translation.changeSourceLanguage).toHaveBeenCalledWith('sw');

    fireEvent.click(screen.getByTestId('post-translation-show-original'));
    expect(translation.showOriginal).toHaveBeenCalledTimes(1);
  });

  it('renders friendly offline error state with Try again action', () => {
    const translation = createTranslationState({
      status: 'error',
      errorReason: 'offline',
    });

    render(<PostTranslationBar translation={translation} />);

    expect(screen.getByTestId('post-translation-error').textContent).toMatch(/offline/i);
    fireEvent.click(screen.getByTestId('post-translation-retry'));
    expect(translation.retry).toHaveBeenCalledTimes(1);
  });
});
