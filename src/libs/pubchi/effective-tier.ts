export type EffectiveTier = 'read-only' | 'assisted' | 'autonomous';

export type EffectiveTierInputs = {
  desired: EffectiveTier;
  sessionCoversPubchi: boolean;
  ceiling: EffectiveTier;
};

/** From the least to the most that Pubchi may do. */
export const tierOrder: EffectiveTier[] = ['read-only', 'assisted', 'autonomous'];

export function effectiveTier({ desired, sessionCoversPubchi, ceiling }: EffectiveTierInputs): EffectiveTier {
  const sessionTier = sessionCoversPubchi ? desired : 'read-only';
  return tierOrder[Math.min(tierOrder.indexOf(desired), tierOrder.indexOf(ceiling), tierOrder.indexOf(sessionTier))]!;
}

/** Why Pubchi is held below the chosen level: the session has no access, or the level does not exist yet. */
export function effectiveTierReason({
  desired,
  sessionCoversPubchi,
  ceiling,
}: EffectiveTierInputs): 'needs-approval' | 'not-available' | undefined {
  if (effectiveTier({ desired, sessionCoversPubchi, ceiling }) === desired) return undefined;
  return sessionCoversPubchi ? 'not-available' : 'needs-approval';
}
