import type { ResourceTypeWords } from '../../../../messages/en-US.json';

/** A schema.org media type ends in `Object` (`VideoObject`, `ImageObject`); its words drop it. */
const MEDIA_OBJECT_SUFFIX = /(?<=.)Object$/;

/** Splits CamelCase into words and keeps acronyms whole: `FAQPage` → `FAQ Page`, `TVSeries` → `TV Series`. */
const CAMEL_CASE_BOUNDARY = /(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g;

/** A message of the `ResourceTypeWords` catalog namespace: one type's word, for one of it or for many. */
type TResourceTypeWordsKey = keyof typeof ResourceTypeWords;

/** One type's messages: the word for one of it and the word for many. */
type TResourceTypeWords = { one: TResourceTypeWordsKey; many: TResourceTypeWordsKey };

/**
 * Says a `ResourceTypeWords` message in the viewer's language: `useTranslations('ResourceTypeWords')` where
 * the word is shown, `englishTranslations('ResourceTypeWords')` in a test.
 */
export type TResourceTypeWordsTranslator = (key: TResourceTypeWordsKey) => string;

/**
 * The words people use for a type, as messages of the `ResourceTypeWords` catalog namespace: for one of it
 * (`one`, what its card says: `Song`, not `Music recording`) and for many (`many`, what a filter's chip
 * says: `Songs`). One table, so a card and a chip say the same word for a type. `Movie` is pinned on
 * purpose, never "film"; a schema.org "XOrY" type takes the one word people say (`CafeOrCoffeeShop` →
 * Café). A type not listed reads as its schema.org name in words, for one and for many alike.
 */
export const RESOURCE_TYPE_WORDS: Readonly<Record<string, TResourceTypeWords>> = {
  MusicRecording: { one: 'musicRecordingOne', many: 'musicRecordingMany' },
  MusicAlbum: { one: 'musicAlbumOne', many: 'musicAlbumMany' },
  MusicGroup: { one: 'musicGroupOne', many: 'musicGroupMany' },
  MusicPlaylist: { one: 'musicPlaylistOne', many: 'musicPlaylistMany' },
  VideoObject: { one: 'videoObjectOne', many: 'videoObjectMany' },
  Movie: { one: 'movieOne', many: 'movieMany' },
  TVSeries: { one: 'tvSeriesOne', many: 'tvSeriesMany' },
  TVEpisode: { one: 'tvEpisodeOne', many: 'tvEpisodeMany' },
  PodcastSeries: { one: 'podcastSeriesOne', many: 'podcastSeriesMany' },
  PodcastEpisode: { one: 'podcastEpisodeOne', many: 'podcastEpisodeMany' },
  MusicEvent: { one: 'musicEventOne', many: 'musicEventMany' },
  Restaurant: { one: 'restaurantOne', many: 'restaurantMany' },
  CafeOrCoffeeShop: { one: 'cafeOrCoffeeShopOne', many: 'cafeOrCoffeeShopMany' },
  BarOrPub: { one: 'barOrPubOne', many: 'barOrPubMany' },
  Store: { one: 'storeOne', many: 'storeMany' },
  GroceryStore: { one: 'groceryStoreOne', many: 'groceryStoreMany' },
  Museum: { one: 'museumOne', many: 'museumMany' },
  Hotel: { one: 'hotelOne', many: 'hotelMany' },
  Bakery: { one: 'bakeryOne', many: 'bakeryMany' },
  Park: { one: 'parkOne', many: 'parkMany' },
  City: { one: 'cityOne', many: 'cityMany' },
  CollegeOrUniversity: { one: 'collegeOrUniversityOne', many: 'collegeOrUniversityMany' },
  StadiumOrArena: { one: 'stadiumOrArenaOne', many: 'stadiumOrArenaMany' },
  BankOrCreditUnion: { one: 'bankOrCreditUnionOne', many: 'bankOrCreditUnionMany' },
  DryCleaningOrLaundry: { one: 'dryCleaningOrLaundryOne', many: 'dryCleaningOrLaundryMany' },
  LandmarksOrHistoricalBuildings: {
    one: 'landmarksOrHistoricalBuildingsOne',
    many: 'landmarksOrHistoricalBuildingsMany',
  },
  BusOrCoach: { one: 'busOrCoachOne', many: 'busOrCoachMany' },
  CableOrSatelliteService: { one: 'cableOrSatelliteServiceOne', many: 'cableOrSatelliteServiceMany' },
  LoanOrCredit: { one: 'loanOrCreditOne', many: 'loanOrCreditMany' },
  InvestmentOrDeposit: { one: 'investmentOrDepositOne', many: 'investmentOrDepositMany' },
  MedicalSignOrSymptom: { one: 'medicalSignOrSymptomOne', many: 'medicalSignOrSymptomMany' },
  ScholarlyArticle: { one: 'scholarlyArticleOne', many: 'scholarlyArticleMany' },
  Report: { one: 'reportOne', many: 'reportMany' },
  NewsArticle: { one: 'newsArticleOne', many: 'newsArticleMany' },
  BlogPosting: { one: 'blogPostingOne', many: 'blogPostingMany' },
  DiscussionForumPosting: { one: 'discussionForumPostingOne', many: 'discussionForumPostingMany' },
  SoftwareSourceCode: { one: 'softwareSourceCodeOne', many: 'softwareSourceCodeMany' },
  MobileApplication: { one: 'mobileApplicationOne', many: 'mobileApplicationMany' },
  WebApplication: { one: 'webApplicationOne', many: 'webApplicationMany' },
  VideoGame: { one: 'videoGameOne', many: 'videoGameMany' },
  WebPage: { one: 'webPageOne', many: 'webPageMany' },
};

/**
 * A schema.org type's name in words: `FAQPage` → `FAQ page`, `ImageObject` → `Image`. The name is Pinakes'
 * own, in English as schema.org writes it: it has no message and reads the same in every language.
 */
function splitTypeName(type: string): string {
  const words = type.replace(MEDIA_OBJECT_SUFFIX, '').split(CAMEL_CASE_BOUNDARY);
  return words
    .map((word, index) => {
      // An acronym (`FAQ`, `TV`) keeps its case; every other word after the first is lower case.
      if (index === 0 || /^[A-Z0-9]+$/.test(word)) return word;
      return word.toLowerCase();
    })
    .join(' ');
}

/**
 * A schema.org type in plain words, for one of it: `MusicRecording` → `Song`, `VideoObject` → `Video`,
 * `FAQPage` → `FAQ page`. Every place that names a type reads it here, so they all say the same word.
 */
export function getResourceTypeWords(type: string, translate: TResourceTypeWordsTranslator): string {
  // Own keys only: a type such as `constructor` must not read a built-in property of the object.
  return Object.hasOwn(RESOURCE_TYPE_WORDS, type) ? translate(RESOURCE_TYPE_WORDS[type].one) : splitTypeName(type);
}

/**
 * A schema.org type in plain words, for many of it (a filter's chip): `MusicRecording` → `Songs`,
 * `CafeOrCoffeeShop` → `Cafés`. A type not in the table reads as `getResourceTypeWords` says it (a plural
 * for any schema.org name would need a pluraliser).
 */
export function getResourceTypePluralWords(type: string, translate: TResourceTypeWordsTranslator): string {
  return Object.hasOwn(RESOURCE_TYPE_WORDS, type) ? translate(RESOURCE_TYPE_WORDS[type].many) : splitTypeName(type);
}
