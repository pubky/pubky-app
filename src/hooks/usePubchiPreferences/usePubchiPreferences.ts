'use client';

import { useEffect, useRef, useState } from 'react';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { usePubchiStoredForm } from '@/hooks/usePubchiStoredForm/usePubchiStoredForm';
import { useAsyncTranslations } from '@/i18n/useAsyncTranslations';
import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import { toast } from '@/molecules/Toaster/toast';
import { useAuthStore } from '@/stores/auth/auth.store';
import { usePubchiStore } from '@/stores/pubchi/pubchi.store';
import {
  PUBCHI_LANGUAGES,
  type PubchiPreferencesFormData,
  pubchiPreferencesFormDefaults,
  pubchiPreferencesFormSchema,
} from './usePubchiPreferences.types';

type EditedFields = Partial<Record<keyof PubchiPreferencesFormData, boolean>>;

/** The public preferences of the Pubchi in the store. Render it only after they were loaded. */
export function usePubchiPreferences() {
  const t = useAsyncTranslations('usePubchiPreferences');
  const owner = useAuthStore((state) => state.currentUserPubky);
  const generation = useAuthStore((state) => state.generation);
  const config = usePubchiStore((state) => (state.ownerPubky === owner ? state.config : null));
  const displayName = usePubchiStore((state) => (state.ownerPubky === owner ? state.pubchi?.displayName : undefined));
  const [loading, setLoading] = useState(false);
  const { form, isDirty, dirtyFields, settle } = usePubchiStoredForm<PubchiPreferencesFormData>(
    pubchiPreferencesFormSchema,
    toFormValues(config, displayName),
  );
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isCurrent = () => {
    const auth = useAuthStore.getState();
    return mounted.current && owner !== null && auth.currentUserPubky === owner && auth.generation === generation;
  };

  const submit = async (): Promise<boolean> => {
    let ok = false;
    await form.handleSubmit(async (values) => {
      if (!isCurrent()) return;
      setLoading(true);
      try {
        const next = await PubchiController.savePubchiConfig(changedConfig(values, dirtyFields, config));
        if (!isCurrent() || next.owner !== owner) return;
        settle(values);
        toast({ variant: 'default', title: t('saved'), dismissButton: true });
        ok = true;
      } catch {
        if (!isCurrent()) return;
        toast({ variant: 'error', title: t('couldNotSave'), dismissButton: true });
      } finally {
        if (isCurrent()) setLoading(false);
      }
    })();
    return ok;
  };

  return { form, submit, loading, canSave: isDirty && !loading };
}

function toFormValues(config: PubchiConfigV1 | null, displayName: string | undefined): PubchiPreferencesFormData {
  const defaults = pubchiPreferencesFormDefaults;
  if (!config) return { ...defaults, display_name: displayName ?? defaults.display_name };
  return {
    display_name: config.display_name,
    language: PUBCHI_LANGUAGES.find((language) => language === config.language) ?? defaults.language,
    summary_length: config.summary.length,
    include_sources: config.summary.include_sources,
    include_disagreement: config.summary.include_disagreement,
    proactive_enabled: config.proactive.enabled && config.proactive.max_suggestions_per_day > 0,
    quiet_hours_start: config.proactive.quiet_hours_utc.start,
    quiet_hours_end: config.proactive.quiet_hours_utc.end,
  };
}

/**
 * Only what the user edited, so a default on the screen never replaces a stored value. The saved config is merged
 * by group: a group has to be complete, and it keeps the values this form does not show.
 */
function changedConfig(
  values: PubchiPreferencesFormData,
  edited: EditedFields,
  config: PubchiConfigV1 | null,
): Partial<PubchiConfigV1> {
  const changes: Partial<PubchiConfigV1> = {};
  if (edited.display_name) changes.display_name = values.display_name;
  if (edited.language) changes.language = values.language;
  if (edited.summary_length || edited.include_sources || edited.include_disagreement) {
    changes.summary = {
      length: values.summary_length,
      include_sources: values.include_sources,
      include_disagreement: values.include_disagreement,
    };
  }
  if (edited.proactive_enabled || edited.quiet_hours_start || edited.quiet_hours_end) {
    const storedLimit = config?.proactive.max_suggestions_per_day ?? 1;
    changes.proactive = {
      enabled: values.proactive_enabled,
      // A stored limit of 0 would keep the switch from doing anything.
      max_suggestions_per_day: values.proactive_enabled ? Math.max(1, storedLimit) : storedLimit,
      quiet_hours_utc: { start: values.quiet_hours_start, end: values.quiet_hours_end },
    };
  }
  return changes;
}
