import { z } from 'zod';
import { pubchiDisplayNameSchema } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import { DEFAULT_QUIET_HOURS } from '@/libs/pubchi/proactive';

export const PUBCHI_LANGUAGES = ['en', 'es', 'de', 'fr', 'pt'] as const;
export const PUBCHI_SUMMARY_LENGTHS = ['short', 'medium', 'long'] as const;

/** On the user's own clock. */
const clockHour = z.number().int().min(0).max(23);

export const pubchiPreferencesFormSchema = z.object({
  display_name: pubchiDisplayNameSchema,
  language: z.enum(PUBCHI_LANGUAGES),
  summary_length: z.enum(PUBCHI_SUMMARY_LENGTHS),
  include_sources: z.boolean(),
  include_disagreement: z.boolean(),
  proactive_enabled: z.boolean(),
  quiet_hours_start: clockHour,
  quiet_hours_end: clockHour,
});

export type PubchiPreferencesFormData = z.infer<typeof pubchiPreferencesFormSchema>;

export const pubchiPreferencesFormDefaults: PubchiPreferencesFormData = {
  display_name: 'Pubchi',
  language: 'en',
  summary_length: 'short',
  include_sources: true,
  include_disagreement: true,
  proactive_enabled: false,
  quiet_hours_start: DEFAULT_QUIET_HOURS.start,
  quiet_hours_end: DEFAULT_QUIET_HOURS.end,
};
