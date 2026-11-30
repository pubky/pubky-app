import { createTranslator } from 'next-intl';
import messages from '../../messages/en-US.json';

export function englishTranslations(namespace?: keyof typeof messages) {
  return createTranslator({ locale: 'en-US', messages, namespace });
}
