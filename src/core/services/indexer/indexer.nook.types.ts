/**
 * What asking a Nook to enroll the user found: `ready` with the link the user approves in Pubky Ring, `busy` when the
 * Nook has too many enrollments waiting, `unavailable` when it did not answer or answered something else.
 */
export type TNookEnrollment = TNookStart | { status: 'unavailable' };

/** What the Nook answered a request to enroll: the link to approve, or `busy`. Any other answer is an error. */
export type TNookStart = { status: 'ready'; url: string } | { status: 'busy' };
