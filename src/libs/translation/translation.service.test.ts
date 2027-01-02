import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientErrorCode, NetworkErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import * as bergamotClientModule from './bergamot.client';
import * as browserModule from './translation.browser';
import { classifyTranslationError, resolveTranslationMethod, translatePostText } from './translation.service';

describe('translation.service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prefers the browser Translator API when the pair is available or downloadable', async () => {
    vi.spyOn(browserModule, 'getBrowserTranslatorAvailability').mockResolvedValue('available');

    expect(await resolveTranslationMethod('es', 'en')).toBe('browser');
  });

  it('falls back to Bergamot WASM when browser Translator API is unavailable', async () => {
    vi.spyOn(browserModule, 'getBrowserTranslatorAvailability').mockResolvedValue('unavailable');

    expect(await resolveTranslationMethod('sw', 'en')).toBe('bergamot');
  });

  it('translates via browser Translator API when available and skips Bergamot', async () => {
    vi.spyOn(browserModule, 'getBrowserTranslatorAvailability').mockResolvedValue('available');
    const browserSpy = vi.spyOn(browserModule, 'translateSegmentsWithBrowserApi').mockResolvedValue(['Hello world']);
    const bergamotSpy = vi.spyOn(bergamotClientModule, 'translateSegmentsWithBergamot');

    const result = await translatePostText({
      content: 'Hola mundo',
      sourceLanguage: 'es',
      targetLanguage: 'en',
    });

    expect(result).toEqual({
      translatedText: 'Hello world',
      sourceLanguage: 'es',
      targetLanguage: 'en',
      method: 'browser',
      pivotedThroughEnglish: false,
    });
    expect(browserSpy).toHaveBeenCalledTimes(1);
    expect(bergamotSpy).not.toHaveBeenCalled();
  });

  it('routes non-English pairs through Bergamot with English pivoting metadata when browser API is unavailable', async () => {
    vi.spyOn(browserModule, 'getBrowserTranslatorAvailability').mockResolvedValue('unavailable');
    const bergamotSpy = vi.spyOn(bergamotClientModule, 'translateSegmentsWithBergamot').mockResolvedValue({
      segments: ['Hallo Welt'],
      pivotedThroughEnglish: true,
    });

    const result = await translatePostText({
      content: 'Hola mundo',
      sourceLanguage: 'es',
      targetLanguage: 'de',
    });

    expect(bergamotSpy).toHaveBeenCalledTimes(1);
    expect(bergamotSpy.mock.calls[0][0]).toMatchObject({
      sourceLanguage: 'es',
      targetLanguage: 'de',
      segments: ['Hola mundo'],
    });
    expect(result).toEqual({
      translatedText: 'Hallo Welt',
      sourceLanguage: 'es',
      targetLanguage: 'de',
      method: 'bergamot',
      pivotedThroughEnglish: true,
    });
  });

  it('falls back seamlessly to Bergamot if Chrome Translator throws during creation/translation', async () => {
    vi.spyOn(browserModule, 'getBrowserTranslatorAvailability').mockResolvedValue('downloadable');
    vi.spyOn(browserModule, 'translateSegmentsWithBrowserApi').mockRejectedValue(
      new DOMException('NotSupportedError', 'NotSupportedError'),
    );
    vi.spyOn(bergamotClientModule, 'translateSegmentsWithBergamot').mockResolvedValue({
      segments: ['Good morning'],
      pivotedThroughEnglish: false,
    });

    const result = await translatePostText({
      content: 'Habari za asubuhi',
      sourceLanguage: 'sw',
      targetLanguage: 'en',
    });

    expect(result.method).toBe('bergamot');
    expect(result.translatedText).toBe('Good morning');
  });

  it('classifies translation errors into user-friendly reasons', () => {
    expect(classifyTranslationError(new DOMException('Aborted', 'AbortError'))).toBe('aborted');

    const offlineErr = Err.network(NetworkErrorCode.OFFLINE, 'Offline', {
      service: ErrorService.Local,
      operation: 'test',
      context: { reason: 'offline' },
    });
    expect(classifyTranslationError(offlineErr)).toBe('offline');

    const unsupportedErr = Err.client(ClientErrorCode.UNPROCESSABLE, 'Unsupported', {
      service: ErrorService.Local,
      operation: 'test',
      context: { reason: 'unsupported_pair' },
    });
    expect(classifyTranslationError(unsupportedErr)).toBe('unsupported_pair');
  });
});
