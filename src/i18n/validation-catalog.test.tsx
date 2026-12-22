import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  USER_BIO_MAX_LENGTH,
  USER_LINK_LABEL_MAX_LENGTH,
  USER_LINK_URL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
} from '@/config/user';
import { addContentFormDefaults, addContentFormSchema } from '@/hooks/useAddContentForm/useAddContentForm.types';
import { copyrightFormDefaultValues } from '@/hooks/useCopyrightForm/useCopyrightForm.constants';
import { copyrightFormSchema } from '@/hooks/useCopyrightForm/useCopyrightForm.types';
import {
  createCollectionFormDefaults,
  createCollectionFormSchema,
} from '@/hooks/useCreateCollection/useCreateCollection.types';
import { customFeedFormDefaults, customFeedFormSchema } from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { lockContentFormDefaults, lockContentFormSchema } from '@/hooks/useLockContentForm/useLockContentForm.types';
import { pubchiBrainFormSchema } from '@/hooks/usePubchiBrainForm/usePubchiBrainForm.types';
import { pubchiContextFormSchema } from '@/hooks/usePubchiContextForm/usePubchiContextForm.types';
import {
  backupConfirmationDefaults,
  backupConfirmationSchema,
  enrollPubchiFormSchema,
} from '@/hooks/usePubchiEnrollment/usePubchiEnrollment.types';
import {
  pubchiPreferencesFormDefaults,
  pubchiPreferencesFormSchema,
} from '@/hooks/usePubchiPreferences/usePubchiPreferences.types';
import { pubchiQueryFormSchema } from '@/hooks/usePubchiQuery/usePubchiQuery.types';
import { profileLinkLabelSchema, profileLinkUrlSchema, UiUserSchema } from '@/pipes/user/user.validator';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import { useValidationMessage } from './useValidationMessage';

vi.unmock('next-intl');

const dictionaryMessages = Object.values<string>(english.Validation);
const builtInError = 'Zod supplies this message for each locale';

function authoredErrors(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value, { error: () => builtInError });
  expect(result.success).toBe(false);
  return result.error!.issues.map((issue) => issue.message).filter((message) => message !== builtInError);
}

it.each([
  ['copyright', copyrightFormSchema, { ...copyrightFormDefaultValues, role: undefined }],
  ['malformed email and phone', copyrightFormSchema, { ...copyrightFormDefaultValues, email: '!', phoneNumber: 'abc' }],
  ['collection', createCollectionFormSchema, createCollectionFormDefaults],
  ['add content', addContentFormSchema, addContentFormDefaults],
  ['lock price', lockContentFormSchema, lockContentFormDefaults],
  ['custom feed', customFeedFormSchema, customFeedFormDefaults],
  ['empty Pubchi name', enrollPubchiFormSchema, { displayName: '' }],
  ['long Pubchi name', enrollPubchiFormSchema, { displayName: 'x'.repeat(41) }],
  ['secret Pubchi name', enrollPubchiFormSchema, { displayName: 'sk-abcdefghijklmnop' }],
  ['Pubchi recovery words', backupConfirmationSchema, backupConfirmationDefaults],
  ['Pubchi preferences', pubchiPreferencesFormSchema, { ...pubchiPreferencesFormDefaults, display_name: '' }],
  ['empty Pubchi question', pubchiQueryFormSchema, { question: '' }],
  ['long Pubchi question', pubchiQueryFormSchema, { question: 'x'.repeat(501) }],
  ['long Pubchi private text', pubchiContextFormSchema, { about: 'x'.repeat(1_501), instructions: 'x'.repeat(1_001) }],
  [
    'empty Pubchi endpoint',
    pubchiBrainFormSchema,
    { execution: 'self-hosted', provider_id: 'ollama', model_id: '', endpoint: '' },
  ],
  [
    'long Pubchi model ID',
    pubchiBrainFormSchema,
    { execution: 'self-hosted', provider_id: 'ollama', model_id: 'x'.repeat(65), endpoint: 'http://localhost:11434' },
  ],
] as const)('covers schema-authored errors for %s in Validation', (_, schema, values) => {
  for (const message of authoredErrors(schema, values)) expect(dictionaryMessages).toContain(message);
});

it('translates every profile and link validation rule, including configured character limits', () => {
  const { result } = renderHook(useValidationMessage, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <NextIntlClientProvider locale="es" messages={spanish} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    ),
  });
  const cases = [
    [UiUserSchema.shape.name, ''],
    [UiUserSchema.shape.name, 'x'.repeat(USER_NAME_MAX_LENGTH + 1)],
    [UiUserSchema.shape.name, '[DELETED]'],
    [UiUserSchema.shape.bio, 'x'.repeat(USER_BIO_MAX_LENGTH + 1)],
    [UiUserSchema.shape.avatar, new File(['bytes'], 'document.txt', { type: 'text/plain' })],
    [profileLinkLabelSchema, ''],
    [profileLinkLabelSchema, '!'],
    [profileLinkLabelSchema, 'x'.repeat(USER_LINK_LABEL_MAX_LENGTH + 1)],
    [profileLinkUrlSchema, 'example.com'],
    [profileLinkUrlSchema, 'https:///'],
    [profileLinkUrlSchema, 'https://x.com/' + 'x'.repeat(USER_LINK_URL_MAX_LENGTH)],
  ] as const;
  for (const [schema, value] of cases) {
    const messages = authoredErrors(schema, value);
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(result.current(message)).not.toBe(message);
  }
});
