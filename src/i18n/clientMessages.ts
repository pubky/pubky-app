import type { AbstractIntlMessages } from 'next-intl';

// Legal pages render their documents on the server. The offline document is standalone.
export function clientMessages(messages: AbstractIntlMessages) {
  return Object.fromEntries(
    Object.entries(messages).filter(([key]) => !['PrivacyPolicy', 'TermsOfService', 'Offline'].includes(key)),
  );
}
