import { CalendarDays, Globe, Music } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { getResourceTypeIcon } from './ResourceTypeIcon';

describe('getResourceTypeIcon', () => {
  it('reads the icon from the card’s type, then from its nearest known ancestor', () => {
    expect(getResourceTypeIcon({ type: 'MusicRecording', type_path: ['Thing', 'MusicRecording'] })).toBe(Music);
    expect(getResourceTypeIcon({ type: 'JazzFestival', type_path: ['Thing', 'Event', 'JazzFestival'] })).toBe(
      CalendarDays,
    );
  });

  it('is a globe for a type it does not know, and for a card without one', () => {
    expect(getResourceTypeIcon({ type: 'Gadget', type_path: ['Thing', 'Gadget'] })).toBe(Globe);
    expect(getResourceTypeIcon({ type: null, type_path: [] })).toBe(Globe);
  });

  it.each(['constructor', '__proto__', 'toString'])('is a globe for a type named %s', (type) => {
    expect(getResourceTypeIcon({ type, type_path: ['Thing', type] })).toBe(Globe);
    expect(getResourceTypeIcon({ type, type_path: ['Thing', 'Event', type] })).toBe(CalendarDays);
  });
});
