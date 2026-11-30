import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { type CopyrightFormData, copyrightFormSchema } from '@/hooks/useCopyrightForm/useCopyrightForm.types';
import spanish from '../../messages/es.json';
import { useLocalizedFormResolver } from './useLocalizedFormResolver';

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
  const { errors } = await result.current(fields as CopyrightFormData, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });
  expect(errors).toMatchObject({
    role: { message: 'Indica si eres titular de los derechos o si actúas en su representación.' },
    email: { message: 'Introduce una dirección de correo electrónico válida.' },
    phoneNumber: { message: 'Introduce un número de teléfono válido.' },
  });
});
