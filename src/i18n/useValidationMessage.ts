import { useTranslations } from 'next-intl';
import {
  USER_BIO_MAX_LENGTH,
  USER_LINK_LABEL_MAX_LENGTH,
  USER_LINK_URL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
} from '@/config/user';
import english from '../../messages/en-US.json';

const literalKeys = new Map(Object.entries(english.Validation).map(([key, message]) => [message, key]));
const lengths = [
  ['nameMin', USER_NAME_MIN_LENGTH],
  ['nameMax', USER_NAME_MAX_LENGTH],
  ['bioMax', USER_BIO_MAX_LENGTH],
  ['linkMax', USER_LINK_URL_MAX_LENGTH],
  ['maxChars', USER_LINK_LABEL_MAX_LENGTH],
] as const;
const lengthMessages = new Map(
  lengths.map(([key, count]) => [english.Validation[key].replace('{count}', String(count)), { key, count }] as const),
);

export function useValidationMessage() {
  const t = useTranslations('Validation');
  return (message: string | null) => {
    if (!message) return message;
    const limit = lengthMessages.get(message);
    if (limit) return t(limit.key, { count: limit.count });
    const key = literalKeys.get(message);
    return key ? t(key) : message;
  };
}
