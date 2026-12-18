// Map paths to step numbers and header titles.
// 4-step model per the onboarding design: account (1), keys (2), profile (3), experience (4).
export const pathToStepConfig: Record<string, { step: number; title: string }> = {
  '/onboarding/join': { step: 1, title: 'createAccount' },
  '/onboarding/human': { step: 1, title: 'createAccount' },
  '/onboarding/install': { step: 2, title: 'identityKeys' },
  '/onboarding/scan': { step: 2, title: 'identityKeys' },
  '/onboarding/profile': { step: 3, title: 'profile' },
  '/onboarding/tags': { step: 4, title: 'experience' },
  '/onboarding/follow': { step: 4, title: 'experience' },
  '/logout': { step: 1, title: 'signedOut' },
  '/sign-in': { step: 1, title: 'signIn' },
};
