/**
 * The signed request of `@pubky/pubchi-schemas` in pubky/pubky-ai-bot, checked against `cbca398` with the shared
 * vectors in `__fixtures__/request-v2-vectors.json`. The App only builds and signs it; the service verifies it.
 */

import { z } from 'zod';
import { signWithDeviceKey } from '@/libs/pubchi/device-key';
import { canonicalJson } from './canonical';
import type { ParseResult } from './codes';
import { fromZod, zPubky, zSha256, zUnix, zVersion2 } from './zod';

export const REQUEST_TTL_SECONDS = 600;
export const CLOCK_SKEW_SECONDS = 60;

export const PHASE0_PURPOSES = ['ask', 'who-tagged-me', 'build-feed', 'what-i-missed', 'summarize'] as const;
export type Phase0Purpose = (typeof PHASE0_PURPOSES)[number];

const OwnerContextV2Schema = z
  .object({
    about: z.string().optional(),
    instructions: z.string().optional(),
  })
  .strict();

const UnsignedRequestObjectV2Schema = z
  .object({
    schema: z.literal('pubchi-request-object-v2'),
    version: zVersion2,
    audience: z.string().min(1),
    asker: zPubky,
    signer: zPubky.optional(),
    bot: zPubky,
    key_generation: z.number().int().min(1),
    purpose: z.enum(['ask', 'who-tagged-me', 'build-feed']),
    body_sha256: zSha256,
    issued_at: zUnix,
    expires_at: zUnix,
    nonce: z.string().regex(/^[0-9a-f]{64}$/),
    context: OwnerContextV2Schema.optional(),
  })
  .strict();

export const RequestObjectV2Schema = UnsignedRequestObjectV2Schema.extend({
  signature: z.string().regex(/^[0-9a-f]{128}$/),
}).strict();

export type UnsignedRequestObjectV2 = z.infer<typeof UnsignedRequestObjectV2Schema>;
export type RequestObjectV2 = z.infer<typeof RequestObjectV2Schema>;

// exported for tests: the App builds requests, the service checks them
export function parseRequestObjectV2(input: unknown): ParseResult<RequestObjectV2> {
  return fromZod(RequestObjectV2Schema, input);
}

export function unsignedBytesV2(unsigned: UnsignedRequestObjectV2): Uint8Array {
  return new TextEncoder().encode(canonicalJson(unsigned));
}

export async function signRequestObjectV2(unsigned: UnsignedRequestObjectV2, key: CryptoKey): Promise<RequestObjectV2> {
  const signature = await signWithDeviceKey(key, unsignedBytesV2(unsigned));
  return { ...unsigned, signature };
}
