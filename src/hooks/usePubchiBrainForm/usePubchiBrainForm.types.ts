import { z } from 'zod';
import { PHASE0_BRAIN } from '@/libs/pubchi/schemas/tenant';

export type PubchiBrainChoice =
  | { execution: 'synonym-hosted'; provider_id: 'moonshot'; model_id: string; endpoint: null }
  | { execution: 'self-hosted'; provider_id: 'openai-compatible' | 'ollama'; model_id: string; endpoint: string };

export const PUBCHI_HOSTED_BRAIN: PubchiBrainChoice = {
  execution: 'synonym-hosted',
  provider_id: 'moonshot',
  model_id: PHASE0_BRAIN.model_id,
  endpoint: null,
};

const HOSTED_MODEL_NAMES: Record<string, string> = {
  'kimi-k3': 'Kimi K3',
  'kimi-k3.1-pro': 'Kimi K3.1 Pro',
};

/** The product name of a hosted model. An unknown one is shown by its ID. */
export function hostedModelName(modelId: string = PHASE0_BRAIN.model_id): string {
  return HOSTED_MODEL_NAMES[modelId] ?? modelId;
}

/** The Pubchi service calls the endpoint itself and accepts only its own machine. */
function isLoopbackEndpoint(endpoint: string): boolean {
  if (new TextEncoder().encode(endpoint).byteLength > 2_048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
  );
}

export const BRAIN_FORM_FIELDS = {
  EXECUTION: 'execution',
  PROVIDER_ID: 'provider_id',
  MODEL_ID: 'model_id',
  ENDPOINT: 'endpoint',
} as const;

export const pubchiBrainFormSchema = z.object({
  [BRAIN_FORM_FIELDS.EXECUTION]: z.enum(['synonym-hosted', 'self-hosted']),
  [BRAIN_FORM_FIELDS.PROVIDER_ID]: z.enum(['openai-compatible', 'ollama']),
  [BRAIN_FORM_FIELDS.MODEL_ID]: z.string().trim().min(1, 'Enter a model ID.').max(64, 'Use 64 characters or fewer.'),
  [BRAIN_FORM_FIELDS.ENDPOINT]: z
    .string()
    .refine(
      isLoopbackEndpoint,
      'Use an http or https address on localhost, 127.0.0.1 or [::1], without a user name, password, query or fragment.',
    ),
});

export type PubchiBrainFormData = z.infer<typeof pubchiBrainFormSchema>;

/** The hosted model, with the fields of a self-hosted one still empty. */
export const pubchiBrainFormDefaults: PubchiBrainFormData = {
  [BRAIN_FORM_FIELDS.EXECUTION]: 'synonym-hosted',
  [BRAIN_FORM_FIELDS.PROVIDER_ID]: 'openai-compatible',
  [BRAIN_FORM_FIELDS.MODEL_ID]: '',
  [BRAIN_FORM_FIELDS.ENDPOINT]: '',
};
