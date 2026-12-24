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
import {
  CUSTOM_FEED_CONTENT_RESOURCES,
  customFeedFormDefaults,
  customFeedFormSchema,
} from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { lockContentFormDefaults, lockContentFormSchema } from '@/hooks/useLockContentForm/useLockContentForm.types';
import { profileLinkLabelSchema, profileLinkUrlSchema, UiUserSchema } from '@/pipes/user/user.validator';
import english from '../../messages/en-US.json';
import spanish from '../../messages/es.json';
import { useValidationMessage } from './useValidationMessage';

vi.unmock('next-intl');

const dictionaryMessages = Object.values<string>(english.Validation);
const PUBKY = 'apuij4kxbsj1wnh4douy7jptoscrttnkoz9zfo6k8dge1mfyadso';
const HERE = window.location.origin;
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
  ['add content: a profile', addContentFormSchema, { postUrl: `pubky://${PUBKY}/pub/pubky.app/profile.json` }],
  ['add content: a collection', addContentFormSchema, { postUrl: `${HERE}/collections/${PUBKY}/0034A0X7NJ52G` }],
  ['add content: a post link still typed', addContentFormSchema, { postUrl: `${HERE}/post/${PUBKY}` }],
  ['lock price', lockContentFormSchema, lockContentFormDefaults],
  ['custom feed', customFeedFormSchema, customFeedFormDefaults],
  [
    'custom feed: an identifier a feed cannot save',
    customFeedFormSchema,
    {
      ...customFeedFormDefaults,
      name: 'Papers',
      tags: ['science'],
      content: CUSTOM_FEED_CONTENT_RESOURCES,
      resource_filters: { key: 'doi:10.1234/a,b' },
    },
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
