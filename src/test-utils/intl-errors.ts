import type { IntlError } from 'next-intl';

export function throwOnIntlError(error: IntlError) {
  if (error.code === 'MISSING_MESSAGE') throw error;
  console.error(error);
}
