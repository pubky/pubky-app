import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRANSLATION_SOURCE_LANGUAGES, TRANSLATION_TARGET_LANGUAGES } from './translation.languages';
import {
  clearCachedTranslationModels,
  getCachedTranslationModelsStats,
  resolveBergamotTranslationSteps,
  TRANSLATION_MODEL_CACHE_NAME,
} from './translation.models';

describe('translation.models', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has valid Bergamot model bundles for every step across all 60 source x 58 target pairs', () => {
    let checkedPairs = 0;
    for (const source of TRANSLATION_SOURCE_LANGUAGES) {
      for (const target of TRANSLATION_TARGET_LANGUAGES) {
        if (source.code === target.code) continue;
        const steps = resolveBergamotTranslationSteps(source.code, target.code);
        expect(steps, `steps for ${source.code}->${target.code}`).not.toBeNull();
        expect(steps!.length).toBeGreaterThanOrEqual(1);
        expect(steps!.length).toBeLessThanOrEqual(2);

        for (const step of steps!) {
          expect(step.bundle.model.url).toMatch(/^https:\/\//);
          expect(step.bundle.totalBytes).toBeGreaterThan(0);
          expect(step.bundle.vocabs.length).toBeGreaterThanOrEqual(1);
          expect(step.bundle.vocabs.length).toBeLessThanOrEqual(2);
          for (const vocab of step.bundle.vocabs) {
            expect(vocab.url).toMatch(/^https:\/\//);
          }
        }
        checkedPairs += 1;
      }
    }
    expect(checkedPairs).toBe(60 * 58 - 58);
  });

  it('maps EuroNano and AfriNano pairs to pinned Hugging Face QVAC repositories', () => {
    const esEn = resolveBergamotTranslationSteps('es', 'en');
    expect(esEn).toHaveLength(1);
    expect(esEn![0].bundle.id).toBe('euronano-xx-en');
    expect(esEn![0].bundle.requiresTargetTag).toBe(false);
    expect(esEn![0].bundle.beamSize).toBe(2);
    expect(esEn![0].bundle.model.url).toContain('huggingface.co/qvac/TranslatePsy-EuroNano/resolve/');

    const enSw = resolveBergamotTranslationSteps('en', 'sw');
    expect(enSw).toHaveLength(1);
    expect(enSw![0].bundle.id).toBe('afrinano-en-xx');
    expect(enSw![0].bundle.requiresTargetTag).toBe(true);
    expect(enSw![0].bundle.beamSize).toBe(2);
    expect(enSw![0].bundle.model.url).toContain('huggingface.co/qvac/TranslatePsy-AfriNano/resolve/');
  });

  it('maps bilingual pairs (including split-vocab en->ja) to pinned Hugging Face bundles and pivots non-English pairs', () => {
    const arEn = resolveBergamotTranslationSteps('ar', 'en');
    expect(arEn).toHaveLength(1);
    expect(arEn![0].bundle.requiresTargetTag).toBe(false);
    expect(arEn![0].bundle.model.url).toContain('huggingface.co/');

    const enJa = resolveBergamotTranslationSteps('en', 'ja');
    expect(enJa).toHaveLength(1);
    expect(enJa![0].bundle.vocabs).toHaveLength(2);
    expect(enJa![0].bundle.vocabs[0].url).toContain('huggingface.co/');
    expect(enJa![0].bundle.vocabs[1].url).toContain('huggingface.co/');

    const swJa = resolveBergamotTranslationSteps('sw', 'ja');
    expect(swJa).toHaveLength(2);
    expect(swJa![0].bundle.id).toBe('afrinano-xx-en');
    expect(swJa![1].bundle.id).toBe('bilingual-en-ja');
  });

  it('reports and clears Cache Storage stats gracefully', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(true);
    const fakeResponse = {
      headers: new Headers({ 'content-length': '1048576' }),
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1048576)),
    };
    const fakeCache = {
      keys: vi.fn().mockResolvedValue([{ url: 'https://example.test/model.bin' }]),
      match: vi.fn().mockResolvedValue(fakeResponse),
    };
    vi.stubGlobal('caches', {
      has: vi.fn().mockResolvedValue(true),
      open: vi.fn().mockResolvedValue(fakeCache),
      delete: deleteSpy,
    });

    const stats = await getCachedTranslationModelsStats();
    expect(stats).toEqual({ fileCount: 1, totalBytes: 1048576 });

    await clearCachedTranslationModels();
    expect(deleteSpy).toHaveBeenCalledWith(TRANSLATION_MODEL_CACHE_NAME);
  });
});
