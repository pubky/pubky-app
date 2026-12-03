'use client';

import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { type FieldPath, type FieldValues, type Resolver, useForm, type UseFormProps } from 'react-hook-form';
import type { z } from 'zod';
import { es, id, pt, tr } from 'zod/locales';
import english from '../../messages/en-US.json';

const messageKeys = new Map(Object.entries(english.Validation).map(([key, message]) => [message, key]));
const localeErrors = { es: es(), id: id(), tr: tr(), 'pt-PT': pt(), 'pt-BR': pt() };

/** Localize schema-authored errors at the form boundary, including nested array fields. */
function localizeFieldErrors(value: unknown, translate: (key: string) => string) {
  if (!value || typeof value !== 'object') return;
  if ('message' in value && typeof value.message === 'string') {
    const key = messageKeys.get(value.message);
    if (key) value.message = translate(key);
  }
  for (const [key, child] of Object.entries(value)) {
    // A field ref can point back to the form's DOM tree.
    if (key !== 'ref' && key !== 'types') localizeFieldErrors(child, translate);
  }
}

export function useLocalizedFormResolver<Input extends FieldValues, Output>(
  schema: z.ZodType<Output, Input>,
): Resolver<Input, unknown, Output> {
  const locale = useLocale();
  const t = useTranslations('Validation');

  if (!Object.hasOwn(localeErrors, locale)) return zodResolver(schema);
  const dictionary = localeErrors[locale as keyof typeof localeErrors];
  const resolve = zodResolver(schema, { error: dictionary.localeError });
  return async (values, context, options) => {
    const result = await resolve(values, context, options);
    localizeFieldErrors(result.errors, t);
    return result;
  };
}

function visibleErrorPaths(errors: object, prefix = ''): string[] {
  return Object.entries(errors).flatMap(([field, error]) => {
    if (!error || typeof error !== 'object') return [];
    const path = prefix ? `${prefix}.${field}` : field;
    if (typeof error.type === 'string') return [path];
    return visibleErrorPaths(error, path);
  });
}

export function useLocalizedForm<Values extends FieldValues>(
  schema: z.ZodType<Values, Values>,
  options: Omit<UseFormProps<Values>, 'resolver'>,
) {
  const locale = useLocale();
  const resolver = useLocalizedFormResolver(schema);
  const form = useForm<Values>({ ...options, resolver });
  const { errors } = form.formState;
  const { trigger } = form;
  const previousLocale = useRef(locale);

  useEffect(() => {
    if (previousLocale.current === locale) return;
    previousLocale.current = locale;
    // RHF stores resolved messages. Refresh visible errors without revealing untouched fields.
    const fields = visibleErrorPaths(errors) as FieldPath<Values>[];
    if (fields.length) void trigger(fields);
  }, [locale, errors, trigger]);

  return form;
}
