'use client';

import { usePubchiStoredForm } from '@/hooks/usePubchiStoredForm/usePubchiStoredForm';
import { privateContextProblem } from '@/libs/pubchi/owner-context';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { getCharacterCount } from '@/libs/utils/utils';
import {
  type PubchiContextFormData,
  pubchiContextFormDefaults,
  pubchiContextFormSchema,
} from './usePubchiContextForm.types';

type UsePubchiContextFormParams = {
  context: PubchiOwnerContextV1 | null | undefined;
  /** Resolves to `false` when nothing was saved. */
  onSave: ((changes: Partial<PubchiContextFormData>) => void | Promise<unknown>) | undefined;
};

export function usePubchiContextForm({ context, onSave }: UsePubchiContextFormParams) {
  const { form, values, isDirty, dirtyFields, isValid, settle } = usePubchiStoredForm<PubchiContextFormData>(
    pubchiContextFormSchema,
    {
      about: context?.about ?? pubchiContextFormDefaults.about,
      instructions: context?.instructions ?? pubchiContextFormDefaults.instructions,
    },
  );
  // The service drops both fields when either breaks one of these rules, so they are judged together.
  const problem = privateContextProblem(values);

  const submit = async (): Promise<boolean> => {
    let ok = false;
    await form.handleSubmit(async (submitted) => {
      if (!onSave || privateContextProblem(submitted)) return;
      // A field left alone is not sent: it may have changed on another device since this page loaded.
      const changes: Partial<PubchiContextFormData> = {
        ...(dirtyFields.about ? { about: submitted.about } : {}),
        ...(dirtyFields.instructions ? { instructions: submitted.instructions } : {}),
      };
      if ((await onSave(changes)) === false) return;
      settle(submitted);
      ok = true;
    })();
    return ok;
  };

  return {
    form,
    submit,
    problem,
    length: getCharacterCount(values.about ?? '') + getCharacterCount(values.instructions ?? ''),
    canSave: Boolean(onSave) && isDirty && isValid && problem === null,
  };
}
