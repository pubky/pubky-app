'use client';

import { type FieldValues, useFormState, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { useLocalizedForm } from '@/i18n/useLocalizedFormResolver';

/**
 * A form over saved values that another tab or a sync can change while the user is typing. New saved values are
 * compared by content and reach only the fields the user has not edited.
 */
export function usePubchiStoredForm<Values extends FieldValues>(schema: z.ZodType<Values, Values>, saved: Values) {
  const form = useLocalizedForm<Values>(schema, {
    mode: 'onChange',
    values: saved,
    resetOptions: { keepDirty: true, keepDirtyValues: true },
  });
  // react-hook-form tracks edited fields only while something reads `dirtyFields`.
  const { isDirty, dirtyFields } = useFormState({ control: form.control });
  const values = useWatch({ control: form.control });

  return {
    form,
    isDirty,
    dirtyFields,
    values,
    /** Checked here because `formState.isValid` can stay behind when two fields change in the same tick (autofill). */
    isValid: schema.safeParse(values).success,
    /** Drops every edit and shows `next`: after a save, or to return to what is stored. */
    settle: (next: Values = saved) => form.reset(next, { keepDirty: false, keepDirtyValues: false }),
  };
}
