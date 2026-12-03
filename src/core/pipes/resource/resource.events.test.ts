import { describe, expect, it } from 'vitest';
import { getEventLifecycleLabel } from './resource.events';

describe('getEventLifecycleLabel', () => {
  it.each([
    ['cancelled', 'Cancelled'],
    ['postponed', 'Postponed'],
    ['rescheduled', 'Rescheduled'],
    ['moved_online', 'Moved online'],
    ['CANCELLED', 'Cancelled'],
  ])('says %s in words', (status, label) => {
    expect(getEventLifecycleLabel(status)).toBe(label);
  });

  it('says nothing for an event going ahead as planned, or without a status', () => {
    expect(getEventLifecycleLabel('scheduled')).toBeNull();
    expect(getEventLifecycleLabel(null)).toBeNull();
    expect(getEventLifecycleLabel('  ')).toBeNull();
  });

  it('says a status it does not know as the source wrote it', () => {
    expect(getEventLifecycleLabel('sold out')).toBe('sold out');
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'reads a status spelled as a built-in name (%s) as any other unknown one: text, never an object',
    (status) => {
      expect(getEventLifecycleLabel(status)).toBe(status);
      expect(getEventLifecycleLabel(status, (value) => `Event status: ${value}`)).toBe(`Event status: ${status}`);
    },
  );
});
