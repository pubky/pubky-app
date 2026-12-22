import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { scanForbiddenPublicState } from '@/libs/pubchi/schemas/forbidden';
import { isPubkyId } from '@/libs/pubchi/schemas/pubky';

/** The service renders both private fields into one block and cuts the end. Longer text would lose the last rules. */
export const PRIVATE_CONTEXT_MAX_LENGTH = 2_100;
const INSTRUCTIONS_MAX_LENGTH = 1_000;

export type PrivateContextProblem = 'secret' | 'pubky-id' | 'too-long';
type PrivateText = { about?: string; instructions?: string };

const codePoints = (value: string) => Array.from(value).length;
const oneLine = (value: string | undefined) => value?.replace(/\s+/g, ' ').trim() ?? '';

/** The service drops both fields when either breaks one of these rules, so they are checked before saving. */
export function privateContextProblem({ about = '', instructions = '' }: PrivateText): PrivateContextProblem | null {
  if (!scanForbiddenPublicState({ about, instructions }).ok) return 'secret';
  const words = `${about} ${instructions}`.split(/\s+/);
  if (words.some((word) => isPubkyId(word.replace(/[.,!?;:()[\]{}<>"'`]/g, '')))) return 'pubky-id';
  if (codePoints(about) + codePoints(instructions) > PRIVATE_CONTEXT_MAX_LENGTH) return 'too-long';
  return null;
}

const LANGUAGE_NAMES: Record<string, string> = { es: 'Spanish', de: 'German', fr: 'French', pt: 'Portuguese' };

/**
 * Only what differs from the default: any instruction makes the service run one more model pass per ranking.
 * Interests and excluded topics are left out because the service does not filter evidence by them.
 */
function preferenceLine(config: PubchiConfigV1 | null | undefined): string {
  if (!config) return '';
  const language = LANGUAGE_NAMES[config.language];
  return [
    language ? `Answer in ${language}.` : '',
    config.summary.length === 'medium' ? 'Use up to four sentences.' : '',
    config.summary.length === 'long' ? 'Give a detailed answer.' : '',
    config.summary.include_disagreement ? '' : 'Leave out minority positions.',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The context signed with a request: the owner's private text plus, for written answers, the saved preferences.
 * The private text always wins. When both do not fit, the preferences are left out.
 */
export function buildRequestContext(
  context: Pick<PubchiOwnerContextV1, 'about' | 'instructions'> | null | undefined,
  config?: PubchiConfigV1 | null,
): PrivateText | undefined {
  const about = oneLine(context?.about);
  const own = oneLine(context?.instructions);
  const preferences = preferenceLine(config);
  const combined = [preferences, own].filter(Boolean).join(' ');
  const fits =
    codePoints(combined) <= INSTRUCTIONS_MAX_LENGTH &&
    codePoints(combined) + codePoints(about) <= PRIVATE_CONTEXT_MAX_LENGTH;
  const instructions = fits ? combined : own;
  if (!about && !instructions) return undefined;
  return { ...(about ? { about } : {}), ...(instructions ? { instructions } : {}) };
}
