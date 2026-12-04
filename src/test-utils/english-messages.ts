import { createTranslator } from 'next-intl';
import messages from '../../messages/en-US.json';
import { throwOnIntlError } from './intl-errors';

export function englishTranslations(namespace?: keyof typeof messages) {
  return createTranslator({ locale: 'en-US', timeZone: 'UTC', messages, namespace, onError: throwOnIntlError });
}
