import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultMediaPreferences, type MediaPreferences } from '@/stores/settings/settings.types';
import { MediaSettings } from './MediaSettings';

const mockSetLanguages = vi.fn();
const mockUseSettingsStore = vi.fn();

vi.mock('@/stores/settings/settings.store', () => ({
  useSettingsStore: () => mockUseSettingsStore(),
}));

vi.mock('@/hooks/useSettingsActions/useSettingsActions', () => ({
  useSettingsActions: () => ({
    setLanguages: mockSetLanguages,
  }),
}));

const setMedia = (media: Partial<MediaPreferences>) =>
  mockUseSettingsStore.mockReturnValue({ media: { ...defaultMediaPreferences, ...media } });
const rowNames = (name: string) =>
  within(screen.getByRole('list', { name }))
    .queryAllByRole('listitem')
    .map((row) => row.textContent);

describe('MediaSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMedia({});
  });

  it('lists the Wikipedia languages, none until one is added (Auto)', () => {
    render(<MediaSettings />);

    expect(screen.getByText('Wikipedia languages')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Wikipedia and other wikis open in the first of these languages they have. Until you add one, your browser’s languages are used.',
      ),
    ).toBeInTheDocument();
    expect(rowNames('Wikipedia languages')).toEqual([]);
  });

  it('shows the chosen languages by their own names and saves a change to them', () => {
    setMedia({ languages: ['de', 'fr'] });
    render(<MediaSettings />);

    expect(rowNames('Wikipedia languages')).toEqual(['Deutsch (de)', 'Français (fr)']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Deutsch (de)' }));

    expect(mockSetLanguages).toHaveBeenCalledWith(['fr']);
  });
});
