/**
 * Copied from `@pubky/pubchi-schemas` in pubky/pubky-ai-bot, last compared with its `cbca398`.
 * Do not redefine these contracts.
 */

import { z } from 'zod';
import type { ParseResult } from './codes';
import { fromZod, zPubky, zUnix, zVersion1 } from './zod';

/** The hosted model of a new Pubchi. */
export const PHASE0_BRAIN = {
  adapter: 'vercel-ai',
  execution: 'synonym-hosted',
  provider_id: 'moonshot',
  model_id: 'kimi-k3.1-pro',
  endpoint: null,
} as const;

export const OwnerBindingV1Schema = z
  .object({
    schema: z.literal('pubchi-owner-binding'),
    version: zVersion1,
    owner: zPubky,
    bot: zPubky,
    status: z.enum(['active', 'revoked']),
    key_generation: z.number().int().min(1).optional(),
    created_at: zUnix,
    updated_at: zUnix,
  })
  .strict();

export type OwnerBindingV1 = z.infer<typeof OwnerBindingV1Schema>;

export function parseOwnerBindingV1(input: unknown): ParseResult<OwnerBindingV1> {
  return fromZod(OwnerBindingV1Schema, input);
}
