import { z } from 'zod';
import { getCharacterCount } from '@/libs/utils/utils';

const atMost = (limit: number, message: string) =>
  z.string().refine((value) => getCharacterCount(value) <= limit, message);

export const CONTEXT_FORM_FIELDS = {
  ABOUT: 'about',
  INSTRUCTIONS: 'instructions',
} as const;

export const pubchiContextFormSchema = z.object({
  [CONTEXT_FORM_FIELDS.ABOUT]: atMost(1_500, 'Use 1,500 characters or fewer.'),
  [CONTEXT_FORM_FIELDS.INSTRUCTIONS]: atMost(1_000, 'Use 1,000 characters or fewer.'),
});

export type PubchiContextFormData = z.infer<typeof pubchiContextFormSchema>;

export const pubchiContextFormDefaults: PubchiContextFormData = {
  [CONTEXT_FORM_FIELDS.ABOUT]: '',
  [CONTEXT_FORM_FIELDS.INSTRUCTIONS]: '',
};
