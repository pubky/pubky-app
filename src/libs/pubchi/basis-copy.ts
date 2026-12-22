import { isPubchiKnownAnswerBasis, type PubchiKnownAnswerBasis } from './schemas/answer';

/** Keys of the `PubchiBasis` messages: where an answer comes from. */
export type PubchiBasisKey = PubchiKnownAnswerBasis | 'other';

/** A basis this App version does not know gets a neutral heading, not a guess. */
export function pubchiBasisKey(basis: string | undefined): PubchiBasisKey {
  return basis && isPubchiKnownAnswerBasis(basis) ? basis : 'other';
}
