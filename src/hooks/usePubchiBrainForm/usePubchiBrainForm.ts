'use client';

import { usePubchiStoredForm } from '@/hooks/usePubchiStoredForm/usePubchiStoredForm';
import {
  PUBCHI_HOSTED_BRAIN,
  type PubchiBrainChoice,
  type PubchiBrainFormData,
  pubchiBrainFormSchema,
} from './usePubchiBrainForm.types';

type UsePubchiBrainFormParams = {
  value: PubchiBrainChoice;
  /** Resolves to `false` when nothing was saved. */
  onSave: (next: PubchiBrainChoice) => void | Promise<unknown>;
};

const HOSTED_VALUES: PubchiBrainFormData = {
  execution: 'synonym-hosted',
  provider_id: 'openai-compatible',
  model_id: '',
  endpoint: '',
};

export function usePubchiBrainForm({ value, onSave }: UsePubchiBrainFormParams) {
  const { form, values, isDirty, isValid, settle } = usePubchiStoredForm<PubchiBrainFormData>(
    pubchiBrainFormSchema,
    value.execution === 'self-hosted' ? value : HOSTED_VALUES,
  );

  /** The hosted model needs no more input, so choosing it saves at once. A failed save returns to the stored choice. */
  const chooseExecution = async (execution: PubchiBrainFormData['execution']): Promise<void> => {
    form.setValue('execution', execution, { shouldDirty: true, shouldValidate: true });
    if (execution === 'self-hosted') return;
    const saved = value.execution === 'synonym-hosted' || (await onSave(PUBCHI_HOSTED_BRAIN)) !== false;
    settle(saved ? HOSTED_VALUES : undefined);
  };

  const submit = async (): Promise<boolean> => {
    let ok = false;
    await form.handleSubmit(async (submitted) => {
      if (submitted.execution !== 'self-hosted') return;
      if ((await onSave({ ...submitted, execution: submitted.execution })) === false) return;
      settle(submitted);
      ok = true;
    })();
    return ok;
  };

  return {
    form,
    isSelfHosted: values.execution === 'self-hosted',
    chooseExecution,
    submit,
    canSave: isDirty && isValid,
  };
}
