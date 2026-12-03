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
export const RESOURCE_TYPE_WORDS: Readonly<Record<string, { one: string; many: string }>> = {
  MusicRecording: { one: 'Song', many: 'Songs' },
  MusicAlbum: { one: 'Album', many: 'Albums' },
  MusicGroup: { one: 'Artist', many: 'Artists' },
  MusicPlaylist: { one: 'Playlist', many: 'Playlists' },
  VideoObject: { one: 'Video', many: 'Videos' },
  Movie: { one: 'Movie', many: 'Movies' },
  TVSeries: { one: 'TV series', many: 'TV series' },
  TVEpisode: { one: 'TV episode', many: 'TV episodes' },
  PodcastSeries: { one: 'Show', many: 'Shows' },
  PodcastEpisode: { one: 'Episode', many: 'Episodes' },
  MusicEvent: { one: 'Concert', many: 'Concerts' },
  Restaurant: { one: 'Restaurant', many: 'Restaurants' },
  CafeOrCoffeeShop: { one: 'Café', many: 'Cafés' },
  BarOrPub: { one: 'Bar', many: 'Bars' },
  Store: { one: 'Store', many: 'Stores' },
  GroceryStore: { one: 'Grocery store', many: 'Grocery stores' },
  Museum: { one: 'Museum', many: 'Museums' },
  Hotel: { one: 'Hotel', many: 'Hotels' },
  Bakery: { one: 'Bakery', many: 'Bakeries' },
  Park: { one: 'Park', many: 'Parks' },
  City: { one: 'City', many: 'Cities' },
  CollegeOrUniversity: { one: 'University', many: 'Universities' },
  StadiumOrArena: { one: 'Stadium', many: 'Stadiums' },
  BankOrCreditUnion: { one: 'Bank', many: 'Banks' },
  DryCleaningOrLaundry: { one: 'Laundry', many: 'Laundries' },
  LandmarksOrHistoricalBuildings: { one: 'Landmark', many: 'Landmarks' },
  BusOrCoach: { one: 'Bus', many: 'Buses' },
  CableOrSatelliteService: { one: 'TV provider', many: 'TV providers' },
  LoanOrCredit: { one: 'Loan', many: 'Loans' },
  InvestmentOrDeposit: { one: 'Investment', many: 'Investments' },
  MedicalSignOrSymptom: { one: 'Symptom', many: 'Symptoms' },
  ScholarlyArticle: { one: 'Paper', many: 'Papers' },
  Report: { one: 'Report', many: 'Reports' },
  NewsArticle: { one: 'News article', many: 'News' },
  BlogPosting: { one: 'Blog post', many: 'Blog posts' },
  DiscussionForumPosting: { one: 'Forum post', many: 'Forum posts' },
  SoftwareSourceCode: { one: 'Code', many: 'Code' },
  MobileApplication: { one: 'Mobile app', many: 'Mobile apps' },
  WebApplication: { one: 'Web app', many: 'Web apps' },
  VideoGame: { one: 'Game', many: 'Games' },
  WebPage: { one: 'Web page', many: 'Web pages' },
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
