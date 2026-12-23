import type { PubchiConfigV1 } from '@/libs/pubchi/schemas/config';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { containsRecoveryPhrase, scanForbiddenPublicState } from '@/libs/pubchi/schemas/forbidden';
import { isPubkyId } from '@/libs/pubchi/schemas/pubky';
import { getCharacterCount } from '@/libs/utils/utils';

/** The service renders both private fields into one block and cuts the end. Longer text would lose the last rules. */
export const PRIVATE_CONTEXT_MAX_LENGTH = 2_100;
const INSTRUCTIONS_MAX_LENGTH = 1_000;

export type PrivateContextProblem = 'secret' | 'pubky-id' | 'too-long';
type PrivateText = { about?: string; instructions?: string };

const oneLine = (value: string | undefined) => value?.replace(/\s+/g, ' ').trim() ?? '';

/** 32 bytes in hex, the usual form of a private key. A public key or a hash looks the same and is refused too. */
const HEX_KEY = /(?<![\p{L}\p{N}])(?:0x)?[0-9a-f]{64}(?![\p{L}\p{N}])/iu;

/**
 * Stricter than the shared check, which every stored document has to pass: it also finds a recovery phrase that is
 * numbered or joined with dashes or dots, and one in a language with accents.
 */
function containsSecret(text: string): boolean {
  if (HEX_KEY.test(text)) return true;
  const words = text
    .normalize('NFKD')
    .replace(/\p{Cf}/gu, '')
    .split(/[^\p{L}\p{M}]+/u);
  // The dot is no recovery word, so only a phrase with a valid checksum counts. Without it, a bulleted list of twelve
  // ordinary words could be refused.
  return containsRecoveryPhrase(`${words.join(' ')} .`);
}

/**
 * Checked before saving. The service drops both fields when either breaks one of its rules, and it does not know the
 * extra ones of `containsSecret`.
 */
export function privateContextProblem({ about = '', instructions = '' }: PrivateText): PrivateContextProblem | null {
  if (!scanForbiddenPublicState({ about, instructions }).ok) return 'secret';
  if (containsSecret(about) || containsSecret(instructions)) return 'secret';
  const words = `${about} ${instructions}`.split(/\s+/);
  if (words.some((word) => isPubkyId(word.replace(/[.,!?;:()[\]{}<>"'`]/g, '')))) return 'pubky-id';
  if (getCharacterCount(about) + getCharacterCount(instructions) > PRIVATE_CONTEXT_MAX_LENGTH) return 'too-long';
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
    getCharacterCount(combined) <= INSTRUCTIONS_MAX_LENGTH &&
    getCharacterCount(combined) + getCharacterCount(about) <= PRIVATE_CONTEXT_MAX_LENGTH;
  const instructions = fits ? combined : own;
  if (!about && !instructions) return undefined;
  return { ...(about ? { about } : {}), ...(instructions ? { instructions } : {}) };
}
