import { ALL_ISO639_3_CODES, ISO639_3_TO_LANGUAGE_CODE, normalizeLanguageCode } from './translation.languages';
import { cleanTextForLanguageDetection } from './translation.text';
import type {
  BrowserLanguageDetectorApi,
  BrowserLanguageDetectorInstance,
  DetectedLanguageResult,
  TranslationLanguageCode,
} from './translation.types';

const DETECTION_CACHE_LIMIT = 500;
const detectionCache = new Map<string, DetectedLanguageResult>();

/**
 * High-frequency stopwords used solely as a tie-breaker on top of `franc-all`
 * trigram scores for closely related Latin-script languages (e.g. Spanish vs
 * French, German vs Norwegian/Dutch, English vs Danish on short social posts).
 */
const LATIN_STOPWORDS: Partial<Record<TranslationLanguageCode, ReadonlySet<string>>> = {
  en: new Set([
    'the',
    'and',
    'that',
    'this',
    'with',
    'for',
    'from',
    'are',
    'was',
    'were',
    'have',
    'has',
    'not',
    'but',
    'you',
    'your',
    'our',
    'they',
    'their',
    'about',
    'just',
    'when',
    'what',
    'which',
    'will',
    'would',
    'there',
    'into',
    'over',
    'under',
    'after',
    'only',
    'more',
    'also',
    'then',
    'than',
    'now',
    'here',
    'been',
    'being',
    'its',
    'no',
    'yes',
    'can',
    'all',
    'one',
    'two',
    'out',
    'get',
    'got',
    'how',
    'why',
    'who',
    'some',
    'any',
  ]),
  es: new Set([
    'el',
    'la',
    'los',
    'las',
    'de',
    'del',
    'que',
    'en',
    'un',
    'una',
    'por',
    'para',
    'con',
    'sin',
    'sobre',
    'entre',
    'pero',
    'como',
    'más',
    'muy',
    'hoy',
    'ayer',
    'son',
    'está',
    'están',
    'este',
    'esta',
    'estos',
    'estas',
    'todo',
    'todos',
    'hace',
    'hay',
    'también',
    'nos',
    'sus',
    'porque',
    'cuando',
    'donde',
    'qué',
    'cómo',
    'buenos',
    'buenas',
    'días',
    'amigos',
  ]),
  fr: new Set([
    'le',
    'la',
    'les',
    'des',
    'du',
    'de',
    'un',
    'une',
    'et',
    'est',
    'sont',
    'dans',
    'pour',
    'avec',
    'sur',
    'pas',
    'plus',
    'tout',
    'tous',
    'nous',
    'vous',
    'ils',
    'elles',
    'mais',
    'comme',
    'qui',
    'que',
    'cette',
    'ces',
    'son',
    'ses',
    'leur',
    'aux',
    'très',
    'bien',
    'bonjour',
    'monde',
    'aussi',
    'sans',
    'chez',
  ]),
  de: new Set([
    'der',
    'die',
    'das',
    'den',
    'dem',
    'des',
    'ein',
    'eine',
    'einen',
    'einem',
    'und',
    'ist',
    'sind',
    'nicht',
    'mit',
    'auf',
    'für',
    'von',
    'zu',
    'im',
    'in',
    'an',
    'auch',
    'sich',
    'wie',
    'aber',
    'oder',
    'wenn',
    'noch',
    'nur',
    'schon',
    'jetzt',
    'alles',
    'alle',
    'kann',
    'wir',
    'ihr',
    'sie',
    'ich',
    'du',
    'guten',
    'morgen',
    'zusammen',
    'sehr',
  ]),
  it: new Set([
    'il',
    'lo',
    'la',
    'gli',
    'le',
    'di',
    'del',
    'della',
    'dei',
    'un',
    'una',
    'che',
    'non',
    'per',
    'con',
    'sono',
    'come',
    'anche',
    'questo',
    'questa',
    'questi',
    'queste',
    'tutto',
    'tutti',
    'molto',
    'più',
    'sul',
    'sulla',
    'nel',
    'nella',
    'tuo',
    'tua',
    'suo',
    'sua',
    'buongiorno',
    'oggi',
    'sempre',
    'ma',
    'se',
  ]),
  pt: new Set([
    'o',
    'a',
    'os',
    'as',
    'de',
    'do',
    'da',
    'dos',
    'das',
    'em',
    'no',
    'na',
    'nos',
    'nas',
    'um',
    'uma',
    'que',
    'não',
    'para',
    'com',
    'por',
    'como',
    'mais',
    'muito',
    'mas',
    'seu',
    'sua',
    'seus',
    'suas',
    'isso',
    'este',
    'esta',
    'hoje',
    'bom',
    'dia',
    'todos',
    'também',
    'vamos',
    'você',
    'aqui',
    'agora',
  ]),
  nl: new Set([
    'de',
    'het',
    'een',
    'van',
    'en',
    'in',
    'op',
    'te',
    'dat',
    'die',
    'niet',
    'voor',
    'met',
    'zijn',
    'aan',
    'ook',
    'als',
    'maar',
    'om',
    'bij',
    'nog',
    'wel',
    'dit',
    'deze',
    'allemaal',
    'zonder',
    'werkt',
    'goedemorgen',
    'heel',
    'veel',
    'naar',
    'uit',
    'door',
    'over',
    'wat',
    'wie',
    'waar',
  ]),
  sv: new Set([
    'och',
    'att',
    'det',
    'som',
    'för',
    'med',
    'inte',
    'har',
    'var',
    'den',
    'till',
    'på',
    'av',
    'om',
    'ett',
    'kan',
    'men',
    'från',
    'vi',
    'jag',
    'alla',
    'idag',
    'mycket',
    'också',
    'eller',
    'när',
    'hur',
    'vad',
    'bra',
    'god',
    'morgon',
  ]),
  da: new Set([
    'og',
    'det',
    'at',
    'en',
    'et',
    'til',
    'er',
    'som',
    'på',
    'med',
    'for',
    'ikke',
    'af',
    'den',
    'har',
    'var',
    'fra',
    'om',
    'kan',
    'men',
    'vi',
    'jeg',
    'alle',
    'også',
    'eller',
    'når',
    'hvad',
    'hvor',
    'meget',
  ]),
  nb: new Set([
    'og',
    'det',
    'at',
    'en',
    'et',
    'til',
    'er',
    'som',
    'på',
    'med',
    'for',
    'ikke',
    'av',
    'den',
    'har',
    'var',
    'fra',
    'om',
    'kan',
    'men',
    'vi',
    'jeg',
    'alle',
    'også',
    'eller',
    'når',
    'hva',
    'hvor',
    'veldig',
  ]),
  fi: new Set([
    'ja',
    'on',
    'ei',
    'se',
    'oli',
    'että',
    'kun',
    'niin',
    'vain',
    'myös',
    'tai',
    'mutta',
    'kuin',
    'olla',
    'tämä',
    'hän',
    'me',
    'he',
    'kaikki',
    'tänään',
    'todella',
    'hyvää',
    'huomenta',
  ]),
  cs: new Set([
    'je',
    'jsou',
    'se',
    'na',
    'to',
    'že',
    'pro',
    'jak',
    'ale',
    'jako',
    'tak',
    'jsem',
    'jsme',
    'vše',
    'dnes',
    'dobré',
    'ráno',
    'všem',
    'přímo',
    'velmi',
    'nebo',
    'když',
  ]),
  pl: new Set([
    'nie',
    'się',
    'jest',
    'jak',
    'ale',
    'dla',
    'tak',
    'czy',
    'tym',
    'już',
    'tylko',
    'może',
    'bardzo',
    'wszystko',
    'dzisiaj',
    'dzień',
    'dobry',
    'przez',
    'oraz',
    'który',
  ]),
  tr: new Set([
    'bir',
    've',
    'bu',
    'için',
    'ile',
    'çok',
    'daha',
    'ama',
    'gibi',
    'olarak',
    'olan',
    'kadar',
    'sonra',
    'bugün',
    'günaydın',
    'her',
    'ben',
    'sen',
    'biz',
    'var',
    'yok',
  ]),
  id: new Set([
    'yang',
    'dan',
    'di',
    'ini',
    'itu',
    'untuk',
    'dengan',
    'tidak',
    'dari',
    'pada',
    'adalah',
    'dalam',
    'akan',
    'juga',
    'sudah',
    'hari',
    'selamat',
    'pagi',
    'sangat',
    'bisa',
    'kami',
    'kita',
  ]),
  ms: new Set([
    'yang',
    'dan',
    'di',
    'ini',
    'itu',
    'untuk',
    'dengan',
    'tidak',
    'dari',
    'pada',
    'adalah',
    'dalam',
    'akan',
    'juga',
    'telah',
    'hari',
    'selamat',
    'pagi',
    'sangat',
    'boleh',
    'kawan',
    'cuaca',
  ]),
  vi: new Set([
    'và',
    'của',
    'là',
    'có',
    'trong',
    'cho',
    'không',
    'này',
    'được',
    'một',
    'với',
    'các',
    'những',
    'nhưng',
    'khi',
    'hôm',
    'nay',
    'ngày',
    'chào',
    'buổi',
    'sáng',
    'rất',
    'thật',
  ]),
  mt: new Set([
    'il',
    'ta',
    'li',
    'fi',
    'minn',
    'għal',
    'bħal',
    'mhux',
    'hija',
    'huwa',
    'illum',
    'ħafna',
    'bonġu',
    'ħbieb',
    'ġurnata',
    'sabiħa',
    'kollha',
    'tagħna',
  ]),
  is: new Set([
    'og',
    'að',
    'er',
    'það',
    'sem',
    'ekki',
    'með',
    'til',
    'fyrir',
    'var',
    'því',
    'eru',
    'dag',
    'mjög',
    'góðan',
    'daginn',
    'vinir',
    'fallegur',
    'dagur',
  ]),
  sw: new Set([
    'na',
    'ya',
    'wa',
    'ni',
    'kwa',
    'katika',
    'la',
    'za',
    'cha',
    'vya',
    'sana',
    'leo',
    'siku',
    'nzuri',
    'habari',
    'asubuhi',
    'rafiki',
    'yangu',
    'wetu',
  ]),
  yo: new Set([
    'ti',
    'ni',
    'si',
    'ko',
    'fi',
    'fun',
    'gbogbo',
    'oni',
    'ojo',
    'dara',
    'pupo',
    'ore',
    'kaaro',
    'wa',
    'awon',
    'lati',
    'ninu',
    'pẹlu',
    'jẹ',
  ]),
  ha: new Set([
    'da',
    'na',
    'ta',
    'ba',
    'ya',
    'su',
    'mu',
    'ne',
    'ce',
    'mai',
    'sosai',
    'yau',
    'rana',
    'kyau',
    'barka',
    'safiya',
    'abokina',
    'kowa',
    'cikin',
  ]),
  so: new Set([
    'waa',
    'iyo',
    'oo',
    'ku',
    'ka',
    'la',
    'u',
    'ma',
    'aad',
    'maanta',
    'maalin',
    'wanaagsan',
    'subax',
    'saaxiibkay',
    'dhan',
    'kale',
    'haddii',
  ]),
  zu: new Set([
    'ukuthi',
    'futhi',
    'kakhulu',
    'namuhla',
    'sawubona',
    'mngani',
    'wami',
    'oluhle',
    'lusuku',
    'ngoba',
    'kodwa',
    'lapho',
    'zonke',
    'kanye',
  ]),
  ig: new Set([
    'na',
    'nke',
    'maka',
    'onye',
    'obula',
    'taa',
    'ezigbo',
    'ubochi',
    'ututu',
    'oma',
    'enyi',
    'ndi',
    'ihe',
    'bụ',
    'nwere',
    'ọbụla',
  ]),
  ln: new Set([
    'na',
    'ya',
    'ezali',
    'mingi',
    'lelo',
    'mokolo',
    'kitoko',
    'mbote',
    'tongo',
    'moninga',
    'ngai',
    'bato',
    'nyonso',
    'mpo',
    'kasi',
    'mpe',
  ]),
};

const DISTINCTIVE_DIACRITICS: ReadonlyArray<[TranslationLanguageCode, RegExp, number]> = [
  ['es', /[ñ¿¡]/i, 0.25],
  ['de', /ß/, 0.3],
  ['pt', /[ãõ]/i, 0.25],
  ['tr', /[ğışİ]/, 0.3],
  ['pl', /[łńśźżąćę]/i, 0.25],
  ['is', /[þð]/i, 0.35],
  ['mt', /[ħġċ]/i, 0.35],
  ['vi', /[đơưăạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỷỹ]/i, 0.35],
  ['yo', /[ẹọṣ]/i, 0.35],
  ['ha', /[ƙɓɗ]/i, 0.35],
  ['ro', /[ăâîșț]/i, 0.25],
  ['hu', /[őű]/i, 0.3],
  ['cs', /[řůě]/i, 0.25],
  ['az', /ə/i, 0.35],
];

const UNIQUE_SCRIPT_CHECKS: ReadonlyArray<[RegExp, TranslationLanguageCode, number]> = [
  [/[\u3040-\u309F\u30A0-\u30FF]/g, 'ja', 2],
  [/[\uAC00-\uD7AF\u1100-\u11FF]/g, 'ko', 2],
  [/[\u4E00-\u9FFF]/g, 'zh', 2],
  [/[\u1200-\u137F]/g, 'am', 3],
  [/[\u0370-\u03FF]/g, 'el', 3],
  [/[\u0590-\u05FF]/g, 'he', 3],
  [/[\u0E00-\u0E7F]/g, 'th', 3],
  [/[\u0900-\u097F]/g, 'hi', 3],
  [/[\u0980-\u09FF]/g, 'bn', 3],
  [/[\u0A80-\u0AFF]/g, 'gu', 3],
  [/[\u0C80-\u0CFF]/g, 'kn', 3],
  [/[\u0D00-\u0D7F]/g, 'ml', 3],
  [/[\u0B80-\u0BFF]/g, 'ta', 3],
  [/[\u0C00-\u0C7F]/g, 'te', 3],
];

type FrancAllFn = (value: string, options?: { minLength?: number; only?: readonly string[] }) => [string, number][];

let francAllPromise: Promise<FrancAllFn> | null = null;
let browserDetectorPromise: Promise<BrowserLanguageDetectorInstance | null> | null = null;

function getBrowserLanguageDetectorApi(): BrowserLanguageDetectorApi | null {
  const candidate = (globalThis as { LanguageDetector?: unknown }).LanguageDetector;
  if (
    candidate &&
    (typeof candidate === 'object' || typeof candidate === 'function') &&
    'availability' in candidate &&
    'create' in candidate &&
    typeof (candidate as BrowserLanguageDetectorApi).availability === 'function' &&
    typeof (candidate as BrowserLanguageDetectorApi).create === 'function'
  ) {
    return candidate as BrowserLanguageDetectorApi;
  }
  return null;
}

const BROWSER_DETECTOR_TIMEOUT_MS = 500;

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer !== undefined) clearTimeout(timer);
    }),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    }),
  ]);
}

async function getBrowserDetector(): Promise<BrowserLanguageDetectorInstance | null> {
  if (browserDetectorPromise) return browserDetectorPromise;
  browserDetectorPromise = (async () => {
    const api = getBrowserLanguageDetectorApi();
    if (!api) return null;
    try {
      const availability = await raceWithTimeout(api.availability(), BROWSER_DETECTOR_TIMEOUT_MS);
      // Only use the built-in detector when already ready on-device; never stall feed cards waiting for a download
      // or a browser build where LanguageDetector.availability() never settles.
      if (availability !== 'available') return null;
      return await raceWithTimeout(api.create(), BROWSER_DETECTOR_TIMEOUT_MS);
    } catch {
      return null;
    }
  })();
  return browserDetectorPromise;
}

async function loadFrancAll(): Promise<FrancAllFn> {
  if (!francAllPromise) {
    francAllPromise = import('franc-all').then((mod) => mod.francAll as FrancAllFn);
  }
  return francAllPromise;
}

function detectByScript(cleaned: string, letterCount: number): TranslationLanguageCode | null {
  for (const [regex, code, minCount] of UNIQUE_SCRIPT_CHECKS) {
    const count = (cleaned.match(regex) ?? []).length;
    if (count >= minCount && count / letterCount >= 0.3) {
      return code;
    }
  }
  return null;
}

async function detectWithLocalFallback(cleaned: string): Promise<DetectedLanguageResult> {
  const letters = cleaned.match(/\p{L}/gu) ?? [];
  if (letters.length < 3) {
    return { language: null, confidence: 0, reliable: false, method: 'none' };
  }

  // 1. Unique non-Latin scripts are unambiguous even on short posts.
  const uniqueScriptLang = detectByScript(cleaned, letters.length);
  if (uniqueScriptLang) {
    return { language: uniqueScriptLang, confidence: 0.99, reliable: true, method: 'local' };
  }

  // 2. Arabic script: distinguish Persian vs Arabic.
  const arabicCount = (cleaned.match(/[\u0600-\u06FF]/g) ?? []).length;
  if (arabicCount >= 3 && arabicCount / letters.length >= 0.3) {
    if (/[پچژگک]/.test(cleaned)) {
      return { language: 'fa', confidence: 0.95, reliable: true, method: 'local' };
    }
    const francAll = await loadFrancAll();
    const candidates = francAll(cleaned, { minLength: 3, only: ['arb', 'pes'] });
    const top = ISO639_3_TO_LANGUAGE_CODE.get(candidates[0]?.[0] ?? '') ?? 'ar';
    return { language: top, confidence: candidates[0]?.[1] ?? 0.9, reliable: true, method: 'local' };
  }

  // 3. Cyrillic script: distinctive letters first, otherwise constrain franc-all to Cyrillic QVAC languages.
  const cyrillicCount = (cleaned.match(/[\u0400-\u04FF]/g) ?? []).length;
  if (cyrillicCount >= 3 && cyrillicCount / letters.length >= 0.3) {
    if (/[їєґ]/i.test(cleaned)) {
      return { language: 'uk', confidence: 0.95, reliable: true, method: 'local' };
    }
    if (/ў/i.test(cleaned)) {
      return { language: 'be', confidence: 0.95, reliable: true, method: 'local' };
    }
    if (/[ђјљњћџ]/i.test(cleaned)) {
      return { language: 'sr', confidence: 0.95, reliable: true, method: 'local' };
    }
    const francAll = await loadFrancAll();
    const candidates = francAll(cleaned, { minLength: 4, only: ['rus', 'ukr', 'bel', 'bul', 'srp'] });
    const top = ISO639_3_TO_LANGUAGE_CODE.get(candidates[0]?.[0] ?? '') ?? 'ru';
    return { language: top, confidence: candidates[0]?.[1] ?? 0.9, reliable: true, method: 'local' };
  }

  // 4. Latin-script posts shorter than 8 letters are too ambiguous for reliable trigram detection.
  if (letters.length < 8) {
    return { language: null, confidence: 0, reliable: false, method: 'local' };
  }

  const francAll = await loadFrancAll();
  const rawCandidates = francAll(cleaned, { minLength: 8, only: ALL_ISO639_3_CODES });
  if (rawCandidates.length === 0 || rawCandidates[0][0] === 'und') {
    return { language: null, confidence: 0, reliable: false, method: 'local' };
  }

  const words = cleaned.toLowerCase().match(/\p{L}+/gu) ?? [];
  const wordCount = Math.max(words.length, 1);

  const scored = rawCandidates
    .slice(0, 12)
    .map(([iso3, francScore]) => {
      const code = ISO639_3_TO_LANGUAGE_CODE.get(iso3);
      if (!code) return null;

      let bonus = 0;
      const stopwords = LATIN_STOPWORDS[code];
      if (stopwords) {
        let hits = 0;
        for (const word of words) {
          if (stopwords.has(word)) hits++;
        }
        bonus += Math.min(0.45, (hits / wordCount) * 0.9);
      }

      for (const [langCode, regex, weight] of DISTINCTIVE_DIACRITICS) {
        if (langCode === code && regex.test(cleaned)) {
          bonus += weight;
        }
      }

      return { code, total: francScore + bonus, francScore };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => b.total - a.total);

  if (scored.length === 0) {
    return { language: null, confidence: 0, reliable: false, method: 'local' };
  }

  const best = scored[0];
  const second = scored[1];
  const margin = second ? best.total - second.total : best.total;
  const reliable = letters.length >= 16 && (best.total >= 1.05 || margin >= 0.08);
  const confidence = Math.min(0.99, Math.max(0.1, best.francScore * 0.7 + Math.min(0.3, margin)));

  return {
    language: best.code,
    confidence,
    reliable,
    method: 'local',
  };
}

function setCachedResult(key: string, value: DetectedLanguageResult) {
  if (detectionCache.size >= DETECTION_CACHE_LIMIT) {
    const oldestKey = detectionCache.keys().next().value;
    if (oldestKey !== undefined) {
      detectionCache.delete(oldestKey);
    }
  }
  detectionCache.set(key, value);
}

/**
 * Detects the language of a post strictly on-device.
 *
 * Uses the browser's built-in `LanguageDetector` when already available locally,
 * otherwise falls back to the lightweight local detector covering all 60 QVAC
 * Bergamot languages (Unicode script detection + lazy-loaded `franc-all` +
 * stopword/diacritic tie-breaking).
 */
export async function detectPostLanguage(content: string): Promise<DetectedLanguageResult> {
  const cleaned = cleanTextForLanguageDetection(content);
  if (!cleaned) {
    return { language: null, confidence: 0, reliable: false, method: 'none' };
  }

  const cached = detectionCache.get(cleaned);
  if (cached) return cached;

  const browserDetector = await getBrowserDetector();
  if (browserDetector) {
    try {
      const results = await browserDetector.detect(cleaned);
      const top = results[0];
      const normalized = normalizeLanguageCode(top?.detectedLanguage);
      if (normalized && typeof top?.confidence === 'number') {
        const result: DetectedLanguageResult = {
          language: normalized,
          confidence: top.confidence,
          reliable: top.confidence >= 0.55,
          method: 'browser',
        };
        setCachedResult(cleaned, result);
        return result;
      }
    } catch {
      // Fall through cleanly to the local fallback detector.
    }
  }

  const fallbackResult = await detectWithLocalFallback(cleaned);
  setCachedResult(cleaned, fallbackResult);
  return fallbackResult;
}

/** Clears cached detector instances & results (intended for unit tests). */
export function resetLanguageDetectorForTests(): void {
  detectionCache.clear();
  browserDetectorPromise = null;
}
