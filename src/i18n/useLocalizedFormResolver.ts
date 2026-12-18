'use client';

import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { type FieldPath, type FieldValues, type Resolver, useForm, type UseFormProps } from 'react-hook-form';
import type { z } from 'zod';
import { es, id, pt, tr } from 'zod/locales';
import english from '../../messages/en-US.json';
import { useAsyncTranslations } from './useAsyncTranslations';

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

const MANUAL_ERROR_PREFIX = 'manual:';

/** Keep the lookup result's catalog key with the error so it survives a language change. */
export function useLocalizedManualError() {
  const translate = useAsyncTranslations();
  return (key: string) => ({ type: MANUAL_ERROR_PREFIX + key, message: translate(key) });
}

function visibleFieldErrors(errors: object, prefix = ''): { path: string; type: string }[] {
  return Object.entries(errors).flatMap(([field, error]) => {
    if (!error || typeof error !== 'object') return [];
    const path = prefix ? `${prefix}.${field}` : field;
    if (typeof error.type === 'string') return [{ path, type: error.type }];
    return visibleFieldErrors(error, path);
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
  const { trigger, setError } = form;
  const translate = useTranslations();
  const previousLocale = useRef(locale);

  useEffect(() => {
    if (previousLocale.current === locale) return;
    previousLocale.current = locale;
    const schemaFields: FieldPath<Values>[] = [];
    for (const { path, type } of visibleFieldErrors(errors)) {
      const field = path as FieldPath<Values>;
      if (type.startsWith(MANUAL_ERROR_PREFIX)) {
        // A valid value can still fail a lookup. Revalidating it would clear this error.
        setError(field, { type, message: translate(type.slice(MANUAL_ERROR_PREFIX.length)) });
      } else if (type !== 'manual' && type !== 'server') {
        schemaFields.push(field);
      }
    }
    if (schemaFields.length) void trigger(schemaFields);
  }, [locale, errors, trigger, setError, translate]);

  return form;
}
