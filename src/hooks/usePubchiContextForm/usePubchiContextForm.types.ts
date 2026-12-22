import { z } from 'zod';

const atMost = (limit: number, message: string) =>
  z.string().refine((value) => Array.from(value).length <= limit, message);

export const pubchiContextFormSchema = z.object({
  about: atMost(1_500, 'Use 1,500 characters or fewer.'),
  instructions: atMost(1_000, 'Use 1,000 characters or fewer.'),
});

export type PubchiContextFormData = z.infer<typeof pubchiContextFormSchema>;
