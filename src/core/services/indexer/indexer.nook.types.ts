/**
 * What asking a Nook to enroll the user found: `ready` with the link the user approves in Pubky Ring, `busy` when the
 * Nook has too many enrollments waiting, `unavailable` when it did not answer or answered something else.
 */
export type TNookEnrollment = { status: 'ready'; url: string } | { status: 'busy' } | { status: 'unavailable' };
