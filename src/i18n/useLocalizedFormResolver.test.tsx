import { act, renderHook, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { copyrightFormDefaultValues } from '@/hooks/useCopyrightForm/useCopyrightForm.constants';
import { type CopyrightFormData, copyrightFormSchema } from '@/hooks/useCopyrightForm/useCopyrightForm.types';
import { asInvalid } from '@/test-utils/type-assertions';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import { useAsyncTranslations } from './useAsyncTranslations';
import { useLocalizedForm, useLocalizedFormResolver } from './useLocalizedFormResolver';

vi.unmock('next-intl');

it('localizes copyright role, email and phone errors in the selected language', async () => {
  const { result } = renderHook(() => useLocalizedFormResolver(copyrightFormSchema), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale="es" messages={spanish} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    ),
  });
  const fields: Partial<CopyrightFormData> = { email: 'invalid', phoneNumber: 'invalid' };
  const { errors } = await result.current(asInvalid<CopyrightFormData>(fields), undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });
  expect(errors).toMatchObject({
    role: { message: 'Indica si eres titular de los derechos o si actúas en su representación.' },
    email: { message: 'Introduce una dirección de correo electrónico válida.' },
    phoneNumber: { message: 'Introduce un número de teléfono válido.' },
  });
});

it('updates only visible field errors and uses the current language for outstanding callbacks', async () => {
  let locale: 'en-US' | 'es' = 'en-US';
  const { result, rerender } = renderHook(
    () => ({
      form: useLocalizedForm(copyrightFormSchema, { defaultValues: copyrightFormDefaultValues }),
      translate: useAsyncTranslations('Validation'),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <NextIntlClientProvider locale={locale} messages={locale === 'es' ? spanish : english} timeZone="UTC">
          {children}
        </NextIntlClientProvider>
      ),
    },
  );
  const outstanding = result.current.translate;
  await act(async () => {
    await result.current.form.trigger('firstName');
    result.current.form.setError('email', { type: 'server', message: 'E-123' });
  });
  expect(result.current.form.formState.errors.firstName?.message).toBe(english.Validation.firstNameIsRequired);
  locale = 'es';
  rerender();
  await waitFor(() =>
    expect(result.current.form.formState.errors.firstName?.message).toBe(spanish.Validation.firstNameIsRequired),
  );
  expect(result.current.form.formState.errors.email?.message).toBe('E-123');
  expect(Object.keys(result.current.form.formState.errors).sort()).toEqual(['email', 'firstName']);
  expect(outstanding('firstNameIsRequired')).toBe(spanish.Validation.firstNameIsRequired);
});
