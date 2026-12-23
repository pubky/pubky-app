import type { AbstractIntlMessages } from 'next-intl';
import { isPubchiEnabled } from '@/libs/pubchi/flags';

// Legal pages render their documents on the server. The offline document is standalone.
const SERVER_ONLY = ['PrivacyPolicy', 'TermsOfService', 'Offline'];
/** Read only by what the flag hides. The texts are part of every page, so without Pubchi they stay on the server. */
const PUBCHI_ONLY = /^(use)?Pubchi/;

export function clientMessages(messages: AbstractIntlMessages) {
  const withPubchi = isPubchiEnabled();
  return Object.fromEntries(
    Object.entries(messages).filter(([key]) => !SERVER_ONLY.includes(key) && (withPubchi || !PUBCHI_ONLY.test(key))),
  );
}
