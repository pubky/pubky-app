import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/libs/error/error';
import { ServerErrorCode } from '@/libs/error/error.codes';
import { mockResponse } from '@/test-utils/dom';
import { asOpaque } from '@/test-utils/type-assertions';
import type {
  TChatwootContact,
  TChatwootContactSearchResponse,
  TChatwootCreateContactResponse,
} from './chatwoot.types';

const testData = {
  email: 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo@pubky.app',
  userName: 'Test User',
  baseUrl: 'https://chatwoot.example.com',
  apiAccessToken: 'test-token',
  accountId: '123',
  contactId: 456,
  sourceId: 'source-123',
  inboxId: 26,
};

const createMockContact = (overrides: Partial<TChatwootContact> = {}): TChatwootContact => ({
  id: testData.contactId,
  email: testData.email,
  name: testData.userName,
  contact_inboxes: [
    {
      source_id: testData.sourceId,
    },
  ],
  ...overrides,
});

/**
 * Creates a mock Response object compatible with safeFetch/parseResponseOrThrow
 */
const createMockResponse = (
  ok: boolean,
  data?: unknown,
  status = ok ? 200 : 500,
  statusText = ok ? 'OK' : 'Internal Server Error',
): Response =>
  mockResponse({
    ok,
    status,
    statusText,
    text: vi.fn().mockResolvedValue(data ? JSON.stringify(data) : ''),
    json: vi.fn().mockResolvedValue(data),
    headers: asOpaque<Headers>({
      get: vi.fn().mockReturnValue(null),
    }),
  });

describe('ChatwootService', () => {
  let ChatwootService: typeof import('./chatwoot').ChatwootService;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Mock global fetch
    global.fetch = vi.fn();

    // Import ChatwootService
    const chatwootModule = await import('./chatwoot');
    ChatwootService = chatwootModule.ChatwootService;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createOrFindContact', () => {
    it('should return existing contact when found by email', async () => {
      const existingContact = createMockContact();
      const searchResponse: TChatwootContactSearchResponse = {
        payload: [existingContact],
      };

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(createMockResponse(true, searchResponse));

      const result = await ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId);

      expect(result).toEqual(existingContact);
      // Should only call search, not create
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/contacts/search'),
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            api_access_token: testData.apiAccessToken,
          }),
        }),
      );
    });

    it('should create new contact when not found', async () => {
      const searchResponse: TChatwootContactSearchResponse = { payload: [] };
      const newContact = createMockContact();
      const createResponse: TChatwootCreateContactResponse = {
        payload: { contact: newContact },
      };

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(createMockResponse(true, searchResponse))
        .mockResolvedValueOnce(createMockResponse(true, createResponse));

      const result = await ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId);

      expect(result).toEqual(newContact);
      // Should call search and then create
      expect(global.fetch).toHaveBeenCalledTimes(2);

      // Verify contact creation
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('/contacts'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            inbox_id: testData.inboxId,
            name: testData.userName,
            email: testData.email,
          }),
        }),
      );
    });

    it('should handle case-insensitive email matching in contact search', async () => {
      const existingContact = createMockContact({
        email: testData.email.toUpperCase(),
      });
      const searchResponse: TChatwootContactSearchResponse = {
        payload: [existingContact],
      };

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(createMockResponse(true, searchResponse));

      const result = await ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId);

      // Should use existing contact despite case difference
      expect(result).toEqual(existingContact);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      { kind: 'a null email', payload: [{ id: 1, email: null, name: 'No Email', contact_inboxes: [] }] },
      { kind: 'an absent email', payload: [{ id: 2, name: 'No Email', contact_inboxes: [] }] },
    ])('should create a new contact when search returns an entry with $kind and no match', async ({ payload }) => {
      const newContact = createMockContact();
      const createResponse: TChatwootCreateContactResponse = {
        payload: { contact: newContact },
      };

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(Response.json({ payload }))
        .mockResolvedValueOnce(createMockResponse(true, createResponse));

      const result = await ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId);

      expect(result).toEqual(newContact);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('/contacts'),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('should throw AppError when contact search fails', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        createMockResponse(false, null, 500, 'Internal Server Error'),
      );

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toThrow();
    });

    it('should throw AppError when contact creation fails', async () => {
      const searchResponse: TChatwootContactSearchResponse = { payload: [] };

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(createMockResponse(true, searchResponse))
        .mockResolvedValueOnce(createMockResponse(false, null, 400, 'Bad Request'));

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toThrow();
    });

    it('should throw AppError when environment variables are missing', async () => {
      // Override the Env values to undefined to test service validation
      const mockEnv = await import('@/libs/env/env');
      const originalValues = {
        BASE_URL_SUPPORT: mockEnv.Env.BASE_URL_SUPPORT,
        SUPPORT_API_ACCESS_TOKEN: mockEnv.Env.SUPPORT_API_ACCESS_TOKEN,
        SUPPORT_ACCOUNT_ID: mockEnv.Env.SUPPORT_ACCOUNT_ID,
      };

      // Override the Env values to undefined
      asOpaque<{ BASE_URL_SUPPORT?: string }>(mockEnv.Env).BASE_URL_SUPPORT = undefined;
      asOpaque<{ SUPPORT_API_ACCESS_TOKEN?: string }>(mockEnv.Env).SUPPORT_API_ACCESS_TOKEN = undefined;
      asOpaque<{ SUPPORT_ACCOUNT_ID?: string }>(mockEnv.Env).SUPPORT_ACCOUNT_ID = undefined;

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toThrow('Missing required Chatwoot environment variables');

      // Restore original values
      asOpaque<{ BASE_URL_SUPPORT: string }>(mockEnv.Env).BASE_URL_SUPPORT = originalValues.BASE_URL_SUPPORT!;
      asOpaque<{ SUPPORT_API_ACCESS_TOKEN: string }>(mockEnv.Env).SUPPORT_API_ACCESS_TOKEN =
        originalValues.SUPPORT_API_ACCESS_TOKEN!;
      asOpaque<{ SUPPORT_ACCOUNT_ID: string }>(mockEnv.Env).SUPPORT_ACCOUNT_ID = originalValues.SUPPORT_ACCOUNT_ID!;
    });
  });

  describe('createConversation', () => {
    it('should create conversation with provided content', async () => {
      const content =
        'Report Post - Personal Info Leak\n\nPost URL: https://example.com/post/123\n\nReason: Contains my personal data';

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(createMockResponse(true, { id: 1 }));

      await ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, content);

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/conversations'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            source_id: testData.sourceId,
            inbox_id: testData.inboxId,
            contact_id: testData.contactId,
            message: { content, message_type: 'incoming' },
          }),
        }),
      );
    });

    it('should throw AppError when conversation creation fails', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        createMockResponse(false, null, 500, 'Internal Server Error'),
      );

      await expect(
        ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, 'Test content'),
      ).rejects.toThrow();
    });

    it('should throw AppError when environment variables are missing', async () => {
      // Override the Env values to undefined to test service validation
      const mockEnv = await import('@/libs/env/env');
      const originalValues = {
        BASE_URL_SUPPORT: mockEnv.Env.BASE_URL_SUPPORT,
        SUPPORT_API_ACCESS_TOKEN: mockEnv.Env.SUPPORT_API_ACCESS_TOKEN,
        SUPPORT_ACCOUNT_ID: mockEnv.Env.SUPPORT_ACCOUNT_ID,
      };

      // Override the Env values to undefined
      asOpaque<{ BASE_URL_SUPPORT?: string }>(mockEnv.Env).BASE_URL_SUPPORT = undefined;
      asOpaque<{ SUPPORT_API_ACCESS_TOKEN?: string }>(mockEnv.Env).SUPPORT_API_ACCESS_TOKEN = undefined;
      asOpaque<{ SUPPORT_ACCOUNT_ID?: string }>(mockEnv.Env).SUPPORT_ACCOUNT_ID = undefined;

      await expect(
        ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, 'Test content'),
      ).rejects.toThrow('Missing required Chatwoot environment variables');

      // Restore original values
      asOpaque<{ BASE_URL_SUPPORT: string }>(mockEnv.Env).BASE_URL_SUPPORT = originalValues.BASE_URL_SUPPORT!;
      asOpaque<{ SUPPORT_API_ACCESS_TOKEN: string }>(mockEnv.Env).SUPPORT_API_ACCESS_TOKEN =
        originalValues.SUPPORT_API_ACCESS_TOKEN!;
      asOpaque<{ SUPPORT_ACCOUNT_ID: string }>(mockEnv.Env).SUPPORT_ACCOUNT_ID = originalValues.SUPPORT_ACCOUNT_ID!;
    });
  });

  describe('redirects', () => {
    const redirectResponse = () =>
      new Response(null, { status: 302, headers: { location: 'https://login.example.com/sign-in' } });
    const badGateway = (operation: string, upstreamStatus: number) => ({
      code: ServerErrorCode.BAD_GATEWAY,
      operation,
      context: expect.objectContaining({ statusCode: 502, upstreamStatus }),
    });

    it('never follows a redirect', async () => {
      const searchResponse: TChatwootContactSearchResponse = { payload: [] };
      const createResponse: TChatwootCreateContactResponse = { payload: { contact: createMockContact() } };

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(createMockResponse(true, searchResponse))
        .mockResolvedValueOnce(createMockResponse(true, createResponse))
        .mockResolvedValueOnce(createMockResponse(true, { id: 1 }));

      await ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId);
      await ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, 'Test content');

      expect(global.fetch).toHaveBeenCalledTimes(3);
      for (const [, init] of (global.fetch as ReturnType<typeof vi.fn>).mock.calls) {
        expect(init).toMatchObject({ redirect: 'manual' });
      }
    });

    it('fails with a 502 when contact search redirects, without creating a contact', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(redirectResponse());

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toMatchObject(badGateway('searchContact', 302));
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('fails with a 502 when contact creation redirects', async () => {
      const searchResponse: TChatwootContactSearchResponse = { payload: [] };

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(createMockResponse(true, searchResponse))
        .mockResolvedValueOnce(redirectResponse());

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toMatchObject(badGateway('createContact', 302));
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('fails with a 502 when conversation creation redirects', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(redirectResponse());

      await expect(
        ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, 'Test content'),
      ).rejects.toMatchObject(badGateway('createConversation', 302));
    });

    it('fails with a 502 on the opaque answer a browser fetch gives for a redirect', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        mockResponse({ ok: false, status: 0, statusText: '', type: 'opaqueredirect', body: null }),
      );

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toMatchObject(badGateway('searchContact', 0));
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('keeps the upstream status for a 4xx answer', async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        createMockResponse(false, null, 401, 'Unauthorized'),
      );

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toMatchObject({ context: expect.objectContaining({ statusCode: 401 }) });
    });
  });

  describe('answers that are not the API', () => {
    const htmlPage = () => new Response('<!doctype html><title>Sign in</title>', { status: 200 });
    const emptyBody = () => new Response(null, { status: 204 });
    const steps = [
      {
        operation: 'searchContact',
        before: [] as unknown[],
        run: () => ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      },
      {
        operation: 'createContact',
        before: [{ payload: [] }],
        run: () => ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      },
      {
        operation: 'createConversation',
        before: [] as unknown[],
        run: () =>
          ChatwootService.createConversation(testData.sourceId, testData.contactId, testData.inboxId, 'Test content'),
      },
    ];
    const answerWith = (before: unknown[], last: Response) => {
      const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
      for (const data of before) fetchMock.mockResolvedValueOnce(createMockResponse(true, data));
      fetchMock.mockResolvedValueOnce(last);
    };

    it.each(
      steps.flatMap((step) => [
        { ...step, kind: 'a 200 HTML page', answer: htmlPage, upstreamStatus: 200 },
        { ...step, kind: 'a 204 empty body', answer: emptyBody, upstreamStatus: 204 },
      ]),
    )(
      'fails with a 502 when $operation answers $kind, and stops there',
      async ({ before, run, answer, operation, upstreamStatus }) => {
        answerWith(before, answer());

        await expect(run()).rejects.toMatchObject({
          code: ServerErrorCode.BAD_GATEWAY,
          operation,
          context: expect.objectContaining({ statusCode: 502, upstreamStatus }),
        });
        expect(global.fetch).toHaveBeenCalledTimes(before.length + 1);
      },
    );

    it.each([
      { ...steps[0], kind: 'JSON without a payload list', data: { error: 'nope' } },
      { ...steps[0], kind: 'JSON with a null entry in payload', data: { payload: [null] } },
      { ...steps[0], kind: 'JSON with a numeric email in payload', data: { payload: [{ id: 1, email: 123 }] } },
      { ...steps[0], kind: 'JSON with an object email in payload', data: { payload: [{ id: 1, email: {} }] } },
      { ...steps[1], kind: 'JSON without a contact', data: { payload: {} } },
      { ...steps[1], kind: 'JSON with a string contact', data: { payload: { contact: 'x' } } },
      { ...steps[1], kind: 'JSON with a number contact', data: { payload: { contact: 1 } } },
      { ...steps[1], kind: 'JSON with an array contact', data: { payload: { contact: [] } } },
      { ...steps[2], kind: 'JSON without a conversation id', data: { error: 'nope' } },
      { ...steps[2], kind: 'JSON null', data: null },
    ])('fails with a 502 when $operation answers $kind, and stops there', async ({ before, run, data, operation }) => {
      answerWith(before, Response.json(data));

      await expect(run()).rejects.toMatchObject({
        code: ServerErrorCode.BAD_GATEWAY,
        operation,
        context: expect.objectContaining({ statusCode: 502 }),
      });
      expect(global.fetch).toHaveBeenCalledTimes(before.length + 1);
    });

    it('fails with a 502 when the answer body cannot be read', async () => {
      const readError = new TypeError('terminated');
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        mockResponse({
          ok: true,
          status: 200,
          statusText: 'OK',
          text: vi.fn().mockRejectedValue(readError),
        }),
      );

      await expect(
        ChatwootService.createOrFindContact(testData.email, testData.userName, testData.inboxId),
      ).rejects.toMatchObject({
        code: ServerErrorCode.BAD_GATEWAY,
        operation: 'searchContact',
        context: expect.objectContaining({ statusCode: 502, upstreamStatus: 200 }),
        cause: readError,
      });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      {
        kind: 'a 302 redirect',
        answer: () => new Response(null, { status: 302, headers: { location: 'https://login.example.com/sign-in' } }),
      },
      { kind: 'a 401 answer', answer: () => createMockResponse(false, null, 401, 'Unauthorized') },
      { kind: 'a 500 answer', answer: () => createMockResponse(false, null, 500, 'Internal Server Error') },
      { kind: 'a 200 HTML page', answer: htmlPage },
      { kind: 'a 204 empty body', answer: emptyBody },
      {
        kind: 'an unreadable body',
        answer: () =>
          mockResponse({
            ok: true,
            status: 200,
            statusText: 'OK',
            text: vi.fn().mockRejectedValue(new TypeError('terminated')),
          }),
      },
      { kind: 'JSON without a contact list', answer: () => Response.json({ error: 'nope' }) },
      { kind: 'JSON with a malformed email', answer: () => Response.json({ payload: [{ id: 1, email: 123 }] }) },
    ])('keeps the email and query string out of error context when search answers $kind', async ({ answer }) => {
      const claimantEmail = 'claimant@example.com';
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(answer());

      let thrown: unknown;
      try {
        await ChatwootService.createOrFindContact(claimantEmail, testData.userName, testData.inboxId);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(AppError);
      if (!(thrown instanceof AppError)) return;
      const serialized = JSON.stringify(thrown.context);
      expect(thrown.context?.endpoint).toBe(`/api/v1/accounts/${testData.accountId}/contacts/search`);
      expect(serialized).not.toContain(claimantEmail);
      expect(serialized).not.toContain(encodeURIComponent(claimantEmail));
      expect(serialized).not.toContain('?');
      expect(serialized).not.toContain('q=');
    });
  });
});
