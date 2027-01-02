import { afterEach, describe, expect, it, vi } from 'vitest';
import { VRT_FEED_POSTS } from '@/test/fixtures/feed/posts';
import { detectPostLanguage, resetLanguageDetectorForTests } from './translation.detect';

describe('translation.detect', () => {
  afterEach(() => {
    resetLanguageDetectorForTests();
    vi.unstubAllGlobals();
  });

  it('returns null/unreliable for empty or non-prose text', async () => {
    expect(await detectPostLanguage('')).toEqual({
      language: null,
      confidence: 0,
      reliable: false,
      method: 'none',
    });
    expect(await detectPostLanguage('https://pubky.app #pubky 🔥')).toEqual({
      language: null,
      confidence: 0,
      reliable: false,
      method: 'none',
    });
  });

  it('uses Chrome LanguageDetector when already available locally', async () => {
    const detectSpy = vi.fn().mockResolvedValue([{ detectedLanguage: 'es', confidence: 0.96 }]);
    const createSpy = vi.fn().mockResolvedValue({ detect: detectSpy });
    vi.stubGlobal('LanguageDetector', {
      availability: vi.fn().mockResolvedValue('available'),
      create: createSpy,
    });

    const result = await detectPostLanguage('Buenos días a todos desde Madrid, qué buen tiempo hace hoy.');
    expect(result).toEqual({ language: 'es', confidence: 0.96, reliable: true, method: 'browser' });
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('skips Chrome LanguageDetector when not already downloaded (avoids unexpected model download on feed scroll)', async () => {
    const createSpy = vi.fn();
    vi.stubGlobal('LanguageDetector', {
      availability: vi.fn().mockResolvedValue('downloadable'),
      create: createSpy,
    });

    const result = await detectPostLanguage('Bonjour à tous, j’espère que vous passez une très bonne journée !');
    expect(createSpy).not.toHaveBeenCalled();
    expect(result.language).toBe('fr');
    expect(result.method).toBe('local');
  });

  it.each([
    ['en', 'Running a decentralised social network in the browser without calling any third-party servers.'],
    ['es', 'Buenos días a todos, hoy hace un tiempo maravilloso en la ciudad y vamos a programar juntos.'],
    ['de', 'Guten Morgen zusammen, heute arbeiten wir an einer lokalen Übersetzung direkt im Browser.'],
    ['fr', 'Bonjour à tous, cette application traduit les publications localement sur votre appareil.'],
    ['pt', 'Bom dia a todos, esta aplicação traduz as publicações diretamente no seu navegador sem servidores.'],
    ['sw', 'Habari za asubuhi rafiki yangu, leo tunafanya kazi pamoja kujenga mtandao huru wa kijamii.'],
    ['yo', 'Ẹ káàrọ̀ gbogbo ènìyàn, báwo ni ọjọ́ yín ṣe ń lọ lónìí ní ìlú yín?'],
    ['so', 'Subax wanaagsan saaxiibayaal, maanta waxaan ka shaqaynaynaa barnaamij cusub oo ku shaqeeya qalabkaaga.'],
    ['am', 'ሰላም ወዳጆቼ ዛሬ በአዲስ ፕሮጀክት ላይ እየሰራን ነው እና በጣም ደስተኞች ነን።'],
    ['ar', 'مرحباً بكم جميعاً، هذا التطبيق يترجم المنشورات محلياً على جهازك دون إرسالها إلى أي خادم.'],
    ['ja', 'みなさんおはようございます。今日はブラウザの中でローカル翻訳をテストしています。'],
    ['ko', '안녕하세요 여러분, 오늘은 브라우저에서 로컬 번역 기능을 테스트하고 있습니다。'],
    ['zh', '大家好，今天我们在浏览器中测试完全本地运行的翻译功能。'],
    ['ru', 'Доброе утро всем, сегодня мы тестируем локальный перевод публикаций прямо в браузере.'],
    ['el', 'Καλημέρα σε όλους, σήμερα δοκιμάζουμε τοπική μετάφραση δημοσιεύσεων στον περιηγητή.'],
    ['hi', 'नमस्ते दोस्तों, आज हम ब्राउज़र में स्थानीय अनुवाद का परीक्षण कर रहे हैं।'],
  ] as const)('accurately detects %s posts locally without browser LanguageDetector', async (expected, sample) => {
    const result = await detectPostLanguage(sample);
    expect(result.language).toBe(expected);
    expect(result.reliable).toBe(true);
  });

  it('reliably detects all English VRT feed posts as English so Translate stays hidden on English feeds', async () => {
    for (const post of VRT_FEED_POSTS) {
      const result = await detectPostLanguage(post.details.content);
      expect(result.language, `post ${post.postId}`).toBe('en');
      expect(result.reliable, `post ${post.postId}`).toBe(true);
    }
  });
});
