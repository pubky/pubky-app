import type { AbstractIntlMessages } from 'next-intl';

// Legal and public document pages render their content on the server. The offline document is standalone.
export function clientMessages(messages: AbstractIntlMessages) {
  return Object.fromEntries(
    Object.entries(messages).filter(
      ([key]) => !['PrivacyPolicy', 'TermsOfService', 'DeleteAccount', 'Offline'].includes(key),
    ),
  );
}
