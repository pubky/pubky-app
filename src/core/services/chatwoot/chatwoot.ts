import { Env } from '@/libs/env/env';
import { ServerErrorCode, ValidationErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { httpResponseToError, safeFetch } from '@/libs/error/error.http';
import { ErrorService } from '@/libs/error/error.types';
import { HttpMethod, HttpStatusCode, JSON_HEADERS } from '@/libs/http/http.types';
import { chatwootApi } from './chatwoot.api';
import type {
  TChatwootContact,
  TChatwootContactSearchResponse,
  TChatwootCreateContactResponse,
} from './chatwoot.types';

/**
 * Chatwoot API configuration
 */
type TChatwootConfig = {
  accountId: string;
  headers: {
    api_access_token: string;
    'Content-Type': string;
  };
};

/**
 * Chatwoot service - pure adapter for Chatwoot API operations.
 *
 * This service is a low-level adapter that handles only Chatwoot API calls:
 * - Creating or finding contacts
 * - Creating conversations
 *
 * Business logic (email building, inbox selection, message formatting) belongs
 * in the Application layer (ReportApplication, FeedbackApplication).
 *
 * This service runs on the server and requires server-side environment variables:
 * - BASE_URL_SUPPORT
 * - SUPPORT_API_ACCESS_TOKEN
 * - SUPPORT_ACCOUNT_ID
 */
export class ChatwootService {
  private constructor() {}

  /**
   * Get base Chatwoot configuration from environment variables
   *
   * Validates that all required environment variables are present.
   *
   * @returns Configuration object with accountId and headers
   * @throws AppError if required environment variables are missing
   */
  private static getBaseConfig(): TChatwootConfig {
    const baseUrl = Env.BASE_URL_SUPPORT;
    const apiAccessToken = Env.SUPPORT_API_ACCESS_TOKEN;
    const accountId = Env.SUPPORT_ACCOUNT_ID;

    if (!baseUrl || !apiAccessToken || !accountId) {
      throw Err.validation(ValidationErrorCode.MISSING_FIELD, 'Missing required Chatwoot environment variables', {
        service: ErrorService.Chatwoot,
        operation: 'getBaseConfig',
        context: {
          missing: {
            baseUrl: !baseUrl,
            apiAccessToken: !apiAccessToken,
            accountId: !accountId,
          },
        },
      });
    }

    return {
      accountId,
      headers: {
        api_access_token: apiAccessToken,
        'Content-Type': JSON_HEADERS['Content-Type'],
      },
    };
  }

  /**
   * Send one Chatwoot request without following redirects.
   *
   * Chatwoot answers its API with JSON, never a redirect. Following one would send the
   * `api_access_token` header to the redirect target and could end on a 2xx page that is not
   * the API, so a redirect is a failure. Any answer below 400 that is not a success (a 3xx, or
   * the opaque answer fetch gives for a redirect) becomes a 502, so the API route answers 5xx;
   * a 4xx or 5xx keeps its own mapping.
   *
   * @param url - Chatwoot API URL
   * @param init - Request options; `redirect` is always `manual`
   * @param operation - Operation name for error context
   * @returns The successful response
   * @throws AppError if the request fails or Chatwoot does not answer with a success
   */
  private static async request(url: string, init: Omit<RequestInit, 'redirect'>, operation: string): Promise<Response> {
    const response = await safeFetch(url, { ...init, redirect: 'manual' }, ErrorService.Chatwoot, operation);

    if (response.ok) {
      return response;
    }

    if (response.status < HttpStatusCode.BAD_REQUEST) {
      void response.body?.cancel().catch(() => {});
      throw this.badGateway('Support desk answered with an unexpected status', operation, url, {
        upstreamStatus: response.status,
        responseType: response.type,
      });
    }

    throw httpResponseToError(response, ErrorService.Chatwoot, operation, endpointPath(url));
  }

  /**
   * Send one Chatwoot request and parse its JSON answer.
   *
   * A success answer whose body is empty or is not JSON (a login or error page served with a
   * 2xx) is not the API answering, so it becomes a 502 like a redirect.
   *
   * @param url - Chatwoot API URL
   * @param init - Request options; `redirect` is always `manual`
   * @param operation - Operation name for error context
   * @returns The parsed JSON body
   * @throws AppError if the request fails or the body is empty or not JSON
   */
  private static async requestJson<T>(url: string, init: Omit<RequestInit, 'redirect'>, operation: string): Promise<T> {
    const response = await this.request(url, init, operation);
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw this.badGateway(
        'Support desk answer could not be read',
        operation,
        url,
        { upstreamStatus: response.status },
        error,
      );
    }

    if (text.trim() === '') {
      throw this.badGateway('Support desk answered with an empty body', operation, url, {
        upstreamStatus: response.status,
      });
    }

    try {
      return JSON.parse(text) as T;
    } catch (error) {
      throw this.badGateway(
        'Support desk answered with a body that is not JSON',
        operation,
        url,
        { upstreamStatus: response.status },
        error,
      );
    }
  }

  /**
   * A 502 for a Chatwoot answer that is not the API answering, so the API route answers 5xx.
   *
   * @param message - Error message
   * @param operation - Operation name for error context
   * @param url - Chatwoot API URL; only its path is recorded in error context
   * @param context - Extra error context, such as the upstream status
   * @param cause - Underlying error, if any
   * @returns AppError with `statusCode` 502
   */
  private static badGateway(
    message: string,
    operation: string,
    url: string,
    context: Record<string, unknown> = {},
    cause?: unknown,
  ) {
    return Err.server(ServerErrorCode.BAD_GATEWAY, message, {
      service: ErrorService.Chatwoot,
      operation,
      context: {
        endpoint: endpointPath(url),
        statusCode: HttpStatusCode.BAD_GATEWAY,
        ...context,
      },
      cause,
    });
  }

  /**
   * Create or find existing contact in Chatwoot
   *
   * Searches for an existing contact by email. If found, returns it.
   * Otherwise, creates a new contact with the provided email and name.
   *
   * @param email - Contact email address
   * @param name - Contact display name
   * @param inboxId - Inbox ID to associate contact with
   * @returns Chatwoot contact object
   * @throws AppError if API calls fail
   */
  static async createOrFindContact(email: string, name: string, inboxId: number): Promise<TChatwootContact> {
    const config = this.getBaseConfig();

    // Search for existing contact
    const searchUrl = chatwootApi.searchContact(config.accountId, email);
    const searchData = await this.requestJson<Partial<TChatwootContactSearchResponse> | null>(
      searchUrl,
      { method: HttpMethod.GET, headers: config.headers },
      'searchContact',
    );

    // A missing payload or malformed entry is not "no contact": stop before creating one.
    if (!Array.isArray(searchData?.payload) || !searchData.payload.every(isSearchContact)) {
      throw this.badGateway('Support desk answered without a contact list', 'searchContact', searchUrl);
    }

    const existingContact = searchData.payload.find(
      (c) => typeof c.email === 'string' && c.email.toLowerCase().trim() === email.toLowerCase().trim(),
    );

    if (existingContact) {
      return existingContact;
    }

    // Create new contact if not found
    const createUrl = chatwootApi.createContact(config.accountId);
    const createData = await this.requestJson<Partial<TChatwootCreateContactResponse> | null>(
      createUrl,
      {
        method: HttpMethod.POST,
        headers: config.headers,
        body: JSON.stringify({
          inbox_id: inboxId,
          name,
          email,
        }),
      },
      'createContact',
    );

    const contact = createData?.payload?.contact;
    if (!isObject(contact)) {
      throw this.badGateway('Support desk answered without a contact', 'createContact', createUrl);
    }

    return contact;
  }

  /**
   * Create a conversation in Chatwoot
   *
   * Creates a new conversation with the provided content.
   *
   * @param sourceId - Source ID from contact's inbox association
   * @param contactId - Contact ID
   * @param inboxId - Inbox ID for the conversation
   * @param content - Full message content (already formatted by caller)
   * @throws AppError if API call fails
   */
  static async createConversation(
    sourceId: string,
    contactId: number,
    inboxId: number,
    content: string,
  ): Promise<void> {
    const config = this.getBaseConfig();

    const url = chatwootApi.createConversation(config.accountId);
    const conversation = await this.requestJson<unknown>(
      url,
      {
        method: HttpMethod.POST,
        headers: config.headers,
        body: JSON.stringify({
          source_id: sourceId,
          inbox_id: inboxId,
          contact_id: contactId,
          message: { content, message_type: 'incoming' },
        }),
      },
      'createConversation',
    );

    if (!isConversation(conversation)) {
      throw this.badGateway('Support desk answered without a conversation', 'createConversation', url);
    }
  }
}

/** Endpoint path without query string, so search queries do not enter logs or error reports. */
function endpointPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split(/[?#]/, 1)[0];
  }
}

/** Whether a value is a non-null, non-array object. */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether a search result entry is an object whose optional email is a string or null. */
function isSearchContact(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }
  const { email } = value as { email?: unknown };
  return email === undefined || email === null || typeof email === 'string';
}

/** Whether a create-conversation answer carries the conversation Chatwoot created. */
function isConversation(value: unknown): value is { id: number } {
  return isObject(value) && typeof (value as { id?: unknown }).id === 'number';
}
