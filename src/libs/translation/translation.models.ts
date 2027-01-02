import { getLanguageDefinition, resolveTranslationLegs } from './translation.languages';
import type {
  BergamotModelBundle,
  BergamotTranslationStep,
  CachedModelsStats,
  TranslationLanguageCode,
  TranslationTargetLanguageCode,
} from './translation.types';

/**
 * Dedicated Cache Storage namespace for lazily downloaded Bergamot translation
 * models and SentencePiece vocabularies. Kept strictly separate from Serwist
 * (`src/sw.ts`) so the PWA service worker never touches cross-origin model traffic.
 */
export const TRANSLATION_MODEL_CACHE_NAME = 'pubky-translation-models-v1';

const HF_BASE_URL = 'https://huggingface.co/';
// Pinned immutable Hugging Face mirror of Mozilla's official Firefox Translations GCS models
// (gzip-compressed, SHA-256 verified against Mozilla's models.json, CORS-enabled across Chrome,
// Android Chrome, Firefox, and Safari). Swap this single constant when QVAC or Synonym publishes
// an official HTTPS mirror of QVAC's Bergamot registry.
const BILINGUAL_MODELS_BASE_URL =
  'https://huggingface.co/mukowaty/firefox-translations/resolve/410df001922fbf8d824db66918270b0bfd9fc6ab/';

const EURONANO_COMMIT = '3a5e1e4e2f7001ff5cfd79785bef03cf19281b73';
const AFRINANO_COMMIT = '7a793aac03e34b31f53388c22eda26ae108c58e5';

const TRANSLATEPSY_EURONANO_XX_EN: BergamotModelBundle = {
  id: 'euronano-xx-en',
  model: {
    url: `${HF_BASE_URL}qvac/TranslatePsy-EuroNano/resolve/${EURONANO_COMMIT}/xx-en/Tiny/intgemm/model.intgemm.alphas.bin`,
    sizeBytes: 17_141_227,
  },
  vocabs: [
    {
      url: `${HF_BASE_URL}qvac/TranslatePsy-EuroNano/resolve/${EURONANO_COMMIT}/xx-en/Tiny/intgemm/vocab.spm`,
      sizeBytes: 798_519,
    },
  ],
  totalBytes: 17_939_746,
  requiresTargetTag: false,
  beamSize: 2,
};

const TRANSLATEPSY_EURONANO_EN_XX: BergamotModelBundle = {
  id: 'euronano-en-xx',
  model: {
    url: `${HF_BASE_URL}qvac/TranslatePsy-EuroNano/resolve/${EURONANO_COMMIT}/en-xx/Tiny/intgemm/model.intgemm.alphas.bin`,
    sizeBytes: 17_141_227,
  },
  vocabs: [
    {
      url: `${HF_BASE_URL}qvac/TranslatePsy-EuroNano/resolve/${EURONANO_COMMIT}/en-xx/Tiny/intgemm/vocab.spm`,
      sizeBytes: 805_245,
    },
  ],
  totalBytes: 17_946_472,
  requiresTargetTag: true,
  beamSize: 2,
};

const TRANSLATEPSY_AFRINANO_XX_EN: BergamotModelBundle = {
  id: 'afrinano-xx-en',
  model: {
    url: `${HF_BASE_URL}qvac/TranslatePsy-AfriNano/resolve/${AFRINANO_COMMIT}/xx-en/Tiny/intgemm/model.intgemm.alphas.bin`,
    sizeBytes: 17_141_227,
  },
  vocabs: [
    {
      url: `${HF_BASE_URL}qvac/TranslatePsy-AfriNano/resolve/${AFRINANO_COMMIT}/xx-en/Tiny/intgemm/vocab.spm`,
      sizeBytes: 800_386,
    },
  ],
  totalBytes: 17_941_613,
  requiresTargetTag: false,
  beamSize: 2,
};

const TRANSLATEPSY_AFRINANO_EN_XX: BergamotModelBundle = {
  id: 'afrinano-en-xx',
  model: {
    url: `${HF_BASE_URL}qvac/TranslatePsy-AfriNano/resolve/${AFRINANO_COMMIT}/en-xx/Tiny/intgemm/model.intgemm.alphas.bin`,
    sizeBytes: 17_141_227,
  },
  vocabs: [
    {
      url: `${HF_BASE_URL}qvac/TranslatePsy-AfriNano/resolve/${AFRINANO_COMMIT}/en-xx/Tiny/intgemm/vocab.spm`,
      sizeBytes: 800_823,
    },
  ],
  totalBytes: 17_942_050,
  requiresTargetTag: true,
  beamSize: 2,
};

interface BilingualSpec {
  model: readonly [path: string, sizeBytes: number];
  vocabs: ReadonlyArray<readonly [path: string, sizeBytes: number]>;
  totalBytes: number;
}

/**
 * All 82 directional bilingual Bergamot bundles corresponding to QVAC's
 * `@qvac/sdk` / `@qvac/inference` `BERGAMOT_*` registry entries (served over
 * CORS-enabled HTTPS with immutable caching from Mozilla's Remote Settings CDN).
 */
const MT_EN_BUNDLE: BergamotModelBundle = {
  id: 'bilingual-mt-en',
  model: {
    url: `${HF_BASE_URL}manateelazycat/firefox-translations-93-pairs/resolve/32fd180b178abf56cb0ff01410ab23d470074966/mten/model.mten.intgemm.alphas.bin`,
    sizeBytes: 17_140_836,
  },
  vocabs: [
    {
      url: `${HF_BASE_URL}manateelazycat/firefox-translations-93-pairs/resolve/32fd180b178abf56cb0ff01410ab23d470074966/mten/vocab.mten.spm`,
      sizeBytes: 817_199,
    },
  ],
  totalBytes: 17_958_035,
  requiresTargetTag: false,
  beamSize: 1,
};

const QVAC_BILINGUAL_SPECS: Readonly<Record<string, BilingualSpec>> = {
  'ar-en': {
    model: ['ar-en/model.aren.intgemm.alphas.bin.gz', 30_454_343],
    vocabs: [['ar-en/vocab.aren.spm.gz', 416_700]],
    totalBytes: 30_871_043,
  },
  'az-en': {
    model: ['az-en/model.azen.intgemm.alphas.bin.gz', 22_943_831],
    vocabs: [['az-en/vocab.azen.spm.gz', 419_697]],
    totalBytes: 23_363_528,
  },
  'be-en': {
    model: ['be-en/model.been.intgemm.alphas.bin.gz', 22_664_530],
    vocabs: [['be-en/vocab.been.spm.gz', 435_603]],
    totalBytes: 23_100_133,
  },
  'bg-en': {
    model: ['bg-en/model.bgen.intgemm.alphas.bin.gz', 22_399_269],
    vocabs: [['bg-en/vocab.bgen.spm.gz', 434_940]],
    totalBytes: 22_834_209,
  },
  'bn-en': {
    model: ['bn-en/model.bnen.intgemm.alphas.bin.gz', 12_665_857],
    vocabs: [['bn-en/vocab.bnen.spm.gz', 437_571]],
    totalBytes: 13_103_428,
  },
  'bs-en': {
    model: ['bs-en/model.bsen.intgemm.alphas.bin.gz', 13_415_215],
    vocabs: [['bs-en/vocab.bsen.spm.gz', 396_913]],
    totalBytes: 13_812_128,
  },
  'ca-en': {
    model: ['ca-en/model.caen.intgemm.alphas.bin.gz', 22_787_743],
    vocabs: [['ca-en/vocab.caen.spm.gz', 409_662]],
    totalBytes: 23_197_405,
  },
  'da-en': {
    model: ['da-en/model.daen.intgemm.alphas.bin.gz', 12_525_769],
    vocabs: [['da-en/vocab.daen.spm.gz', 399_344]],
    totalBytes: 12_925_113,
  },
  'el-en': {
    model: ['el-en/model.elen.intgemm.alphas.bin.gz', 12_696_541],
    vocabs: [['el-en/vocab.elen.spm.gz', 419_174]],
    totalBytes: 13_115_715,
  },
  'en-ar': {
    model: ['en-ar/model.enar.intgemm.alphas.bin.gz', 22_857_819],
    vocabs: [['en-ar/vocab.enar.spm.gz', 418_930]],
    totalBytes: 23_276_749,
  },
  'en-az': {
    model: ['en-az/model.enaz.intgemm.alphas.bin.gz', 23_035_063],
    vocabs: [['en-az/vocab.enaz.spm.gz', 420_132]],
    totalBytes: 23_455_195,
  },
  'en-be': {
    model: ['en-be/model.enbe.intgemm.alphas.bin.gz', 22_851_751],
    vocabs: [['en-be/vocab.enbe.spm.gz', 437_794]],
    totalBytes: 23_289_545,
  },
  'en-bg': {
    model: ['en-bg/model.enbg.intgemm.alphas.bin.gz', 23_432_015],
    vocabs: [['en-bg/vocab.enbg.spm.gz', 434_940]],
    totalBytes: 23_866_955,
  },
  'en-bn': {
    model: ['en-bn/model.enbn.intgemm.alphas.bin.gz', 12_821_521],
    vocabs: [['en-bn/vocab.enbn.spm.gz', 437_373]],
    totalBytes: 13_258_894,
  },
  'en-bs': {
    model: ['en-bs/model.enbs.intgemm.alphas.bin.gz', 22_932_779],
    vocabs: [['en-bs/vocab.enbs.spm.gz', 412_204]],
    totalBytes: 23_344_983,
  },
  'en-ca': {
    model: ['en-ca/model.enca.intgemm.alphas.bin.gz', 23_174_479],
    vocabs: [['en-ca/vocab.enca.spm.gz', 409_866]],
    totalBytes: 23_584_345,
  },
  'en-da': {
    model: ['en-da/model.enda.intgemm.alphas.bin.gz', 12_723_889],
    vocabs: [['en-da/vocab.enda.spm.gz', 398_818]],
    totalBytes: 13_122_707,
  },
  'en-el': {
    model: ['en-el/model.enel.intgemm.alphas.bin.gz', 12_808_027],
    vocabs: [['en-el/vocab.enel.spm.gz', 419_275]],
    totalBytes: 13_227_302,
  },
  'en-et': {
    model: ['en-et/model.enet.intgemm.alphas.bin.gz', 22_951_751],
    vocabs: [['en-et/vocab.enet.spm.gz', 414_262]],
    totalBytes: 23_366_013,
  },
  'en-fa': {
    model: ['en-fa/model.enfa.intgemm.alphas.bin.gz', 13_058_508],
    vocabs: [['en-fa/vocab.enfa.spm.gz', 416_223]],
    totalBytes: 13_474_731,
  },
  'en-gu': {
    model: ['en-gu/model.engu.intgemm.alphas.bin.gz', 12_657_911],
    vocabs: [['en-gu/vocab.engu.spm.gz', 434_881]],
    totalBytes: 13_092_792,
  },
  'en-he': {
    model: ['en-he/model.enhe.intgemm.alphas.bin.gz', 12_979_964],
    vocabs: [['en-he/vocab.enhe.spm.gz', 411_686]],
    totalBytes: 13_391_650,
  },
  'en-hi': {
    model: ['en-hi/model.enhi.intgemm.alphas.bin.gz', 12_736_263],
    vocabs: [['en-hi/vocab.enhi.spm.gz', 430_026]],
    totalBytes: 13_166_289,
  },
  'en-hr': {
    model: ['en-hr/model.enhr.intgemm.alphas.bin.gz', 22_758_240],
    vocabs: [['en-hr/vocab.enhr.spm.gz', 410_897]],
    totalBytes: 23_169_137,
  },
  'en-hu': {
    model: ['en-hu/model.enhu.intgemm.alphas.bin.gz', 22_889_950],
    vocabs: [['en-hu/vocab.enhu.spm.gz', 421_527]],
    totalBytes: 23_311_477,
  },
  'en-id': {
    model: ['en-id/model.enid.intgemm.alphas.bin.gz', 12_503_257],
    vocabs: [['en-id/vocab.enid.spm.gz', 379_806]],
    totalBytes: 12_883_063,
  },
  'en-is': {
    model: ['en-is/model.enis.intgemm.alphas.bin.gz', 22_588_003],
    vocabs: [['en-is/vocab.enis.spm.gz', 413_543]],
    totalBytes: 23_001_546,
  },
  'en-ja': {
    model: ['en-ja/model.enja.intgemm.alphas.bin.gz', 33_052_218],
    vocabs: [
      ['en-ja/srcvocab.enja.spm.gz', 404_352],
      ['en-ja/trgvocab.enja.spm.gz', 431_278],
    ],
    totalBytes: 33_887_848,
  },
  'en-kn': {
    model: ['en-kn/model.enkn.intgemm.alphas.bin.gz', 13_009_213],
    vocabs: [['en-kn/vocab.enkn.spm.gz', 450_046]],
    totalBytes: 13_459_259,
  },
  'en-ko': {
    model: ['en-ko/model.enko.intgemm.alphas.bin.gz', 33_738_001],
    vocabs: [
      ['en-ko/srcvocab.enko.spm.gz', 402_480],
      ['en-ko/trgvocab.enko.spm.gz', 412_614],
    ],
    totalBytes: 34_553_095,
  },
  'en-lt': {
    model: ['en-lt/model.enlt.intgemm.alphas.bin.gz', 34_697_617],
    vocabs: [['en-lt/vocab.enlt.spm.gz', 403_356]],
    totalBytes: 35_100_973,
  },
  'en-lv': {
    model: ['en-lv/model.enlv.intgemm.alphas.bin.gz', 23_727_668],
    vocabs: [['en-lv/vocab.enlv.spm.gz', 407_540]],
    totalBytes: 24_135_208,
  },
  'en-ml': {
    model: ['en-ml/model.enml.intgemm.alphas.bin.gz', 12_570_038],
    vocabs: [['en-ml/vocab.enml.spm.gz', 454_768]],
    totalBytes: 13_024_806,
  },
  'en-ms': {
    model: ['en-ms/model.enms.intgemm.alphas.bin.gz', 13_039_668],
    vocabs: [['en-ms/vocab.enms.spm.gz', 404_033]],
    totalBytes: 13_443_701,
  },
  'en-nb': {
    model: ['en-nb/model.ennb.intgemm.alphas.bin.gz', 12_713_727],
    vocabs: [['en-nb/vocab.ennb.spm.gz', 409_037]],
    totalBytes: 13_122_764,
  },
  'en-pl': {
    model: ['en-pl/model.enpl.intgemm.alphas.bin.gz', 22_577_447],
    vocabs: [['en-pl/vocab.enpl.spm.gz', 413_194]],
    totalBytes: 22_990_641,
  },
  'en-ro': {
    model: ['en-ro/model.enro.intgemm.alphas.bin.gz', 12_207_487],
    vocabs: [['en-ro/vocab.enro.spm.gz', 397_137]],
    totalBytes: 12_604_624,
  },
  'en-ru': {
    model: ['en-ru/model.enru.intgemm.alphas.bin.gz', 30_698_731],
    vocabs: [['en-ru/vocab.enru.spm.gz', 419_005]],
    totalBytes: 31_117_736,
  },
  'en-sk': {
    model: ['en-sk/model.ensk.intgemm.alphas.bin.gz', 22_902_983],
    vocabs: [['en-sk/vocab.ensk.spm.gz', 405_652]],
    totalBytes: 23_308_635,
  },
  'en-sl': {
    model: ['en-sl/model.ensl.intgemm.alphas.bin.gz', 22_669_559],
    vocabs: [['en-sl/vocab.ensl.spm.gz', 398_763]],
    totalBytes: 23_068_322,
  },
  'en-sq': {
    model: ['en-sq/model.ensq.intgemm.alphas.bin.gz', 13_366_206],
    vocabs: [['en-sq/vocab.ensq.spm.gz', 410_650]],
    totalBytes: 13_776_856,
  },
  'en-sr': {
    model: ['en-sr/model.ensr.intgemm.alphas.bin.gz', 23_014_587],
    vocabs: [['en-sr/vocab.ensr.spm.gz', 433_623]],
    totalBytes: 23_448_210,
  },
  'en-ta': {
    model: ['en-ta/model.enta.intgemm.alphas.bin.gz', 23_206_004],
    vocabs: [['en-ta/vocab.enta.spm.gz', 449_763]],
    totalBytes: 23_655_767,
  },
  'en-te': {
    model: ['en-te/model.ente.intgemm.alphas.bin.gz', 12_590_862],
    vocabs: [['en-te/vocab.ente.spm.gz', 448_838]],
    totalBytes: 13_039_700,
  },
  'en-th': {
    model: ['en-th/model.enth.intgemm.alphas.bin.gz', 22_976_729],
    vocabs: [['en-th/vocab.enth.spm.gz', 450_379]],
    totalBytes: 23_427_108,
  },
  'en-tr': {
    model: ['en-tr/model.entr.intgemm.alphas.bin.gz', 13_159_314],
    vocabs: [['en-tr/vocab.entr.spm.gz', 395_473]],
    totalBytes: 13_554_787,
  },
  'en-uk': {
    model: ['en-uk/model.enuk.intgemm.alphas.bin.gz', 22_864_374],
    vocabs: [['en-uk/vocab.enuk.spm.gz', 436_850]],
    totalBytes: 23_301_224,
  },
  'en-vi': {
    model: ['en-vi/model.envi.intgemm.alphas.bin.gz', 24_244_705],
    vocabs: [['en-vi/vocab.envi.spm.gz', 400_183]],
    totalBytes: 24_644_888,
  },
  'en-zh': {
    model: ['en-zh/model.enzh.intgemm.alphas.bin.gz', 33_375_922],
    vocabs: [
      ['en-zh/srcvocab.enzh.spm.gz', 407_784],
      ['en-zh/trgvocab.enzh.spm.gz', 425_748],
    ],
    totalBytes: 34_209_454,
  },
  'et-en': {
    model: ['et-en/model.eten.intgemm.alphas.bin.gz', 22_785_077],
    vocabs: [['et-en/vocab.eten.spm.gz', 414_262]],
    totalBytes: 23_199_339,
  },
  'fa-en': {
    model: ['fa-en/model.faen.intgemm.alphas.bin.gz', 13_071_390],
    vocabs: [['fa-en/vocab.faen.spm.gz', 416_123]],
    totalBytes: 13_487_513,
  },
  'gu-en': {
    model: ['gu-en/model.guen.intgemm.alphas.bin.gz', 12_917_932],
    vocabs: [['gu-en/vocab.guen.spm.gz', 435_011]],
    totalBytes: 13_352_943,
  },
  'he-en': {
    model: ['he-en/model.heen.intgemm.alphas.bin.gz', 12_999_905],
    vocabs: [['he-en/vocab.heen.spm.gz', 411_769]],
    totalBytes: 13_411_674,
  },
  'hi-en': {
    model: ['hi-en/model.hien.intgemm.alphas.bin.gz', 12_752_013],
    vocabs: [['hi-en/vocab.hien.spm.gz', 430_096]],
    totalBytes: 13_182_109,
  },
  'hr-en': {
    model: ['hr-en/model.hren.intgemm.alphas.bin.gz', 13_050_395],
    vocabs: [['hr-en/vocab.hren.spm.gz', 394_548]],
    totalBytes: 13_444_943,
  },
  'hu-en': {
    model: ['hu-en/model.huen.intgemm.alphas.bin.gz', 22_582_446],
    vocabs: [['hu-en/vocab.huen.spm.gz', 421_716]],
    totalBytes: 23_004_162,
  },
  'id-en': {
    model: ['id-en/model.iden.intgemm.alphas.bin.gz', 13_010_657],
    vocabs: [['id-en/vocab.iden.spm.gz', 379_859]],
    totalBytes: 13_390_516,
  },
  'is-en': {
    model: ['is-en/model.isen.intgemm.alphas.bin.gz', 23_229_378],
    vocabs: [['is-en/vocab.isen.spm.gz', 412_304]],
    totalBytes: 23_641_682,
  },
  'ja-en': {
    model: ['ja-en/model.jaen.intgemm.alphas.bin.gz', 43_084_737],
    vocabs: [['ja-en/vocab.jaen.spm.gz', 746_616]],
    totalBytes: 43_831_353,
  },
  'kn-en': {
    model: ['kn-en/model.knen.intgemm.alphas.bin.gz', 13_077_357],
    vocabs: [['kn-en/vocab.knen.spm.gz', 450_324]],
    totalBytes: 13_527_681,
  },
  'ko-en': {
    model: ['ko-en/model.koen.intgemm.alphas.bin.gz', 43_140_465],
    vocabs: [['ko-en/vocab.koen.spm.gz', 706_864]],
    totalBytes: 43_847_329,
  },
  'lt-en': {
    model: ['lt-en/model.lten.intgemm.alphas.bin.gz', 12_571_257],
    vocabs: [['lt-en/vocab.lten.spm.gz', 403_960]],
    totalBytes: 12_975_217,
  },
  'lv-en': {
    model: ['lv-en/model.lven.intgemm.alphas.bin.gz', 12_689_153],
    vocabs: [['lv-en/vocab.lven.spm.gz', 407_237]],
    totalBytes: 13_096_390,
  },
  'ml-en': {
    model: ['ml-en/model.mlen.intgemm.alphas.bin.gz', 12_792_306],
    vocabs: [['ml-en/vocab.mlen.spm.gz', 454_911]],
    totalBytes: 13_247_217,
  },
  'ms-en': {
    model: ['ms-en/model.msen.intgemm.alphas.bin.gz', 12_538_542],
    vocabs: [['ms-en/vocab.msen.spm.gz', 403_877]],
    totalBytes: 12_942_419,
  },
  'nb-en': {
    model: ['nb-en/model.nben.intgemm.alphas.bin.gz', 13_193_689],
    vocabs: [['nb-en/vocab.nben.spm.gz', 409_135]],
    totalBytes: 13_602_824,
  },
  'nn-en': {
    model: ['nn-en/model.nnen.intgemm.alphas.bin.gz', 10_465_158],
    vocabs: [['nn-en/vocab.nnen.spm.gz', 269_397]],
    totalBytes: 10_734_555,
  },
  'pl-en': {
    model: ['pl-en/model.plen.intgemm.alphas.bin.gz', 22_630_393],
    vocabs: [['pl-en/vocab.plen.spm.gz', 413_194]],
    totalBytes: 23_043_587,
  },
  'ro-en': {
    model: ['ro-en/model.roen.intgemm.alphas.bin.gz', 12_722_200],
    vocabs: [['ro-en/vocab.roen.spm.gz', 396_717]],
    totalBytes: 13_118_917,
  },
  'ru-en': {
    model: ['ru-en/model.ruen.intgemm.alphas.bin.gz', 22_805_722],
    vocabs: [['ru-en/vocab.ruen.spm.gz', 441_622]],
    totalBytes: 23_247_344,
  },
  'sk-en': {
    model: ['sk-en/model.sken.intgemm.alphas.bin.gz', 12_821_519],
    vocabs: [['sk-en/vocab.sken.spm.gz', 405_122]],
    totalBytes: 13_226_641,
  },
  'sl-en': {
    model: ['sl-en/model.slen.intgemm.alphas.bin.gz', 23_730_414],
    vocabs: [['sl-en/vocab.slen.spm.gz', 398_535]],
    totalBytes: 24_128_949,
  },
  'sq-en': {
    model: ['sq-en/model.sqen.intgemm.alphas.bin.gz', 12_593_638],
    vocabs: [['sq-en/vocab.sqen.spm.gz', 410_423]],
    totalBytes: 13_004_061,
  },
  'sr-en': {
    model: ['sr-en/model.sren.intgemm.alphas.bin.gz', 12_729_754],
    vocabs: [['sr-en/vocab.sren.spm.gz', 403_515]],
    totalBytes: 13_133_269,
  },
  'ta-en': {
    model: ['ta-en/model.taen.intgemm.alphas.bin.gz', 23_526_938],
    vocabs: [['ta-en/vocab.taen.spm.gz', 451_486]],
    totalBytes: 23_978_424,
  },
  'te-en': {
    model: ['te-en/model.teen.intgemm.alphas.bin.gz', 13_202_063],
    vocabs: [['te-en/vocab.teen.spm.gz', 448_555]],
    totalBytes: 13_650_618,
  },
  'th-en': {
    model: ['th-en/model.then.intgemm.alphas.bin.gz', 22_974_117],
    vocabs: [['th-en/vocab.then.spm.gz', 451_231]],
    totalBytes: 23_425_348,
  },
  'tr-en': {
    model: ['tr-en/model.tren.intgemm.alphas.bin.gz', 12_362_908],
    vocabs: [['tr-en/vocab.tren.spm.gz', 409_060]],
    totalBytes: 12_771_968,
  },
  'uk-en': {
    model: ['uk-en/model.uken.intgemm.alphas.bin.gz', 12_677_432],
    vocabs: [['uk-en/vocab.uken.spm.gz', 415_266]],
    totalBytes: 13_092_698,
  },
  'vi-en': {
    model: ['vi-en/model.vien.intgemm.alphas.bin.gz', 12_914_609],
    vocabs: [['vi-en/vocab.vien.spm.gz', 375_643]],
    totalBytes: 13_290_252,
  },
  'zh-en': {
    model: ['zh-en/model.zhen.intgemm.alphas.bin.gz', 44_369_188],
    vocabs: [['zh-en/vocab.zhen.spm.gz', 738_862]],
    totalBytes: 45_108_050,
  },
};

function resolveBundleForLeg(from: TranslationLanguageCode, to: TranslationLanguageCode): BergamotModelBundle | null {
  const nonEnglish = from === 'en' ? to : from;
  const def = getLanguageDefinition(nonEnglish);

  if (def.family === 'euronano') {
    return from === 'en' ? TRANSLATEPSY_EURONANO_EN_XX : TRANSLATEPSY_EURONANO_XX_EN;
  }

  if (def.family === 'afrinano') {
    return from === 'en' ? TRANSLATEPSY_AFRINANO_EN_XX : TRANSLATEPSY_AFRINANO_XX_EN;
  }

  const pairKey = `${from}-${to}`;
  if (from === 'mt' && to === 'en') return MT_EN_BUNDLE;
  const spec = QVAC_BILINGUAL_SPECS[pairKey];
  if (!spec) return null;

  return {
    id: `bilingual-${pairKey}`,
    model: {
      url: `${BILINGUAL_MODELS_BASE_URL}${spec.model[0]}`,
      sizeBytes: spec.model[1],
    },
    vocabs: spec.vocabs.map(([path, sizeBytes]) => ({
      url: `${BILINGUAL_MODELS_BASE_URL}${path}`,
      sizeBytes,
    })),
    totalBytes: spec.totalBytes,
    requiresTargetTag: false,
    beamSize: 1,
  };
}

/**
 * Resolves the ordered Bergamot WASM steps for translating from `source` to `target`.
 * Returns `[]` when `source === target`, 1 step when direct with English, 2 steps
 * when pivoting through English, or `null` when no local model exists.
 */
export function resolveBergamotTranslationSteps(
  source: TranslationLanguageCode,
  target: TranslationTargetLanguageCode,
): BergamotTranslationStep[] | null {
  const legs = resolveTranslationLegs(source, target);
  if (!legs) return null;

  const steps: BergamotTranslationStep[] = [];
  for (const leg of legs) {
    const bundle = resolveBundleForLeg(leg.from, leg.to);
    if (!bundle) return null;
    steps.push({ bundle, from: leg.from, to: leg.to });
  }
  return steps;
}

/** Returns count and approximate byte size of locally cached Bergamot translation assets. */
export async function getCachedTranslationModelsStats(): Promise<CachedModelsStats> {
  if (typeof caches === 'undefined') {
    return { fileCount: 0, totalBytes: 0 };
  }
  try {
    const exists = await caches.has(TRANSLATION_MODEL_CACHE_NAME);
    if (!exists) return { fileCount: 0, totalBytes: 0 };
    const cache = await caches.open(TRANSLATION_MODEL_CACHE_NAME);
    const requests = await cache.keys();
    let totalBytes = 0;
    for (const request of requests) {
      const response = await cache.match(request);
      if (!response) continue;
      const contentLength = response.headers.get('content-length');
      if (contentLength && Number.isFinite(Number(contentLength))) {
        totalBytes += Number(contentLength);
      } else {
        const buffer = await response.clone().arrayBuffer();
        totalBytes += buffer.byteLength;
      }
    }
    return { fileCount: requests.length, totalBytes };
  } catch {
    return { fileCount: 0, totalBytes: 0 };
  }
}

/** Clears every cached Bergamot translation model from local Cache Storage. */
export async function clearCachedTranslationModels(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    return await caches.delete(TRANSLATION_MODEL_CACHE_NAME);
  } catch {
    return false;
  }
}
