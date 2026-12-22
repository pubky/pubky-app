import { z } from 'zod';
import { pubchiDisplayNameSchema } from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';

export const PUBCHI_LANGUAGES = ['en', 'es', 'de', 'fr', 'pt'] as const;
export const PUBCHI_SUMMARY_LENGTHS = ['short', 'medium', 'long'] as const;

const utcHour = z.number().int().min(0).max(23);

export const pubchiPreferencesFormSchema = z.object({
  display_name: pubchiDisplayNameSchema,
  language: z.enum(PUBCHI_LANGUAGES),
  summary_length: z.enum(PUBCHI_SUMMARY_LENGTHS),
  include_sources: z.boolean(),
  include_disagreement: z.boolean(),
  proactive_enabled: z.boolean(),
  quiet_hours_start: utcHour,
  quiet_hours_end: utcHour,
});

export type PubchiPreferencesFormData = z.infer<typeof pubchiPreferencesFormSchema>;

export const pubchiPreferencesFormDefaults: PubchiPreferencesFormData = {
  display_name: 'Pubchi',
  language: 'en',
  summary_length: 'short',
  include_sources: true,
  include_disagreement: true,
  proactive_enabled: false,
  quiet_hours_start: 22,
  quiet_hours_end: 7,
};
