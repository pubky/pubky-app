import { z } from 'zod';
import { pubchiDisplayNameSchema } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { DEFAULT_QUIET_HOURS } from '@/libs/pubchi/proactive';

export const PUBCHI_LANGUAGES = ['en', 'es', 'de', 'fr', 'pt'] as const;
export const PUBCHI_SUMMARY_LENGTHS = ['short', 'medium', 'long'] as const;

/** On the user's own clock. */
const clockHour = z.number().int().min(0).max(23);

export const PREFERENCES_FORM_FIELDS = {
  DISPLAY_NAME: 'display_name',
  LANGUAGE: 'language',
  SUMMARY_LENGTH: 'summary_length',
  INCLUDE_SOURCES: 'include_sources',
  INCLUDE_DISAGREEMENT: 'include_disagreement',
  PROACTIVE_ENABLED: 'proactive_enabled',
  QUIET_HOURS_START: 'quiet_hours_start',
  QUIET_HOURS_END: 'quiet_hours_end',
} as const;

export const pubchiPreferencesFormSchema = z.object({
  [PREFERENCES_FORM_FIELDS.DISPLAY_NAME]: pubchiDisplayNameSchema,
  [PREFERENCES_FORM_FIELDS.LANGUAGE]: z.enum(PUBCHI_LANGUAGES),
  [PREFERENCES_FORM_FIELDS.SUMMARY_LENGTH]: z.enum(PUBCHI_SUMMARY_LENGTHS),
  [PREFERENCES_FORM_FIELDS.INCLUDE_SOURCES]: z.boolean(),
  [PREFERENCES_FORM_FIELDS.INCLUDE_DISAGREEMENT]: z.boolean(),
  [PREFERENCES_FORM_FIELDS.PROACTIVE_ENABLED]: z.boolean(),
  [PREFERENCES_FORM_FIELDS.QUIET_HOURS_START]: clockHour,
  [PREFERENCES_FORM_FIELDS.QUIET_HOURS_END]: clockHour,
});

export type PubchiPreferencesFormData = z.infer<typeof pubchiPreferencesFormSchema>;

export const pubchiPreferencesFormDefaults: PubchiPreferencesFormData = {
  [PREFERENCES_FORM_FIELDS.DISPLAY_NAME]: 'Pubchi',
  [PREFERENCES_FORM_FIELDS.LANGUAGE]: 'en',
  [PREFERENCES_FORM_FIELDS.SUMMARY_LENGTH]: 'short',
  [PREFERENCES_FORM_FIELDS.INCLUDE_SOURCES]: true,
  [PREFERENCES_FORM_FIELDS.INCLUDE_DISAGREEMENT]: true,
  [PREFERENCES_FORM_FIELDS.PROACTIVE_ENABLED]: false,
  [PREFERENCES_FORM_FIELDS.QUIET_HOURS_START]: DEFAULT_QUIET_HOURS.start,
  [PREFERENCES_FORM_FIELDS.QUIET_HOURS_END]: DEFAULT_QUIET_HOURS.end,
};
