import * as intl from 'next-intl';
import { onTestFinished, vi } from 'vitest';
import spanish from '../../messages/es.json';
import { throwOnIntlError } from './intl-errors';

/** Switch the standard English test translator for the next render of an already-mounted tree. */
export function switchTestTranslationsToSpanish() {
  const messages: intl.AbstractIntlMessages = spanish;
  const makeTranslator = (namespace?: string) =>
    intl.createTranslator({ locale: 'es', timeZone: 'UTC', messages, namespace, onError: throwOnIntlError });
  const translators = new Map<string | undefined, ReturnType<typeof makeTranslator>>();
  const spy = vi.spyOn(intl, 'useTranslations').mockImplementation((namespace) => {
    const cached = translators.get(namespace);
    if (cached) return cached;
    const translator = makeTranslator(namespace);
    translators.set(namespace, translator);
    return translator;
  });
  onTestFinished(() => spy.mockRestore());
}
