import { describe, expect, it } from 'vitest';
import { englishTranslations } from '@/test-utils/english-messages';
import { getEventLifecycleLabel } from './resource.events';

const lifecycleText = englishTranslations('EventLifecycle');

describe('getEventLifecycleLabel', () => {
  it.each([
    ['cancelled', 'Cancelled'],
    ['postponed', 'Postponed'],
    ['rescheduled', 'Rescheduled'],
    ['moved_online', 'Moved online'],
    ['CANCELLED', 'Cancelled'],
  ])('says %s in words', (status, label) => {
    expect(getEventLifecycleLabel(status, lifecycleText)).toBe(label);
  });

  it('says nothing for an event going ahead as planned, or without a status', () => {
    expect(getEventLifecycleLabel('scheduled', lifecycleText)).toBeNull();
    expect(getEventLifecycleLabel(null, lifecycleText)).toBeNull();
    expect(getEventLifecycleLabel('  ', lifecycleText)).toBeNull();
  });

  it('says a status it does not know as the source wrote it', () => {
    expect(getEventLifecycleLabel('sold out', lifecycleText)).toBe('sold out');
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'reads a status spelled as a built-in name (%s) as any other unknown one: text, never an object',
    (status) => {
      expect(getEventLifecycleLabel(status, lifecycleText)).toBe(status);
      expect(getEventLifecycleLabel(status, lifecycleText, (value) => `Event status: ${value}`)).toBe(
        `Event status: ${status}`,
      );
    },
  );
});
