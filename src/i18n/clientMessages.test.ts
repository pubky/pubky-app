import { expect, it } from 'vitest';
import english from '../../messages/en-US.json';
import { clientMessages } from './clientMessages';

it('ships the controls for legal and public document pages while keeping their documents server-side', () => {
  const client = clientMessages(english);
  expect(client).not.toHaveProperty('PrivacyPolicy');
  expect(client).not.toHaveProperty('TermsOfService');
  expect(client).not.toHaveProperty('DeleteAccount');
  expect(client).not.toHaveProperty('Offline');
  expect(client.Language).toEqual(english.Language);
});
