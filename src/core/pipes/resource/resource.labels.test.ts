import { describe, expect, it } from 'vitest';
import { englishTranslations } from '@/test-utils/english-messages';
import { getResourceTypePluralWords, getResourceTypeWords, RESOURCE_TYPE_WORDS } from './resource.labels';

const typeWords = englishTranslations('ResourceTypeWords');

/** The schema.org "XOrY" types: the one word people say, for one and for many. */
const X_OR_Y_TYPES = [
  ['CafeOrCoffeeShop', 'Café', 'Cafés'],
  ['BarOrPub', 'Bar', 'Bars'],
  ['CollegeOrUniversity', 'University', 'Universities'],
  ['StadiumOrArena', 'Stadium', 'Stadiums'],
  ['BankOrCreditUnion', 'Bank', 'Banks'],
  ['DryCleaningOrLaundry', 'Laundry', 'Laundries'],
  ['LandmarksOrHistoricalBuildings', 'Landmark', 'Landmarks'],
  ['BusOrCoach', 'Bus', 'Buses'],
  ['CableOrSatelliteService', 'TV provider', 'TV providers'],
  ['LoanOrCredit', 'Loan', 'Loans'],
  ['InvestmentOrDeposit', 'Investment', 'Investments'],
  ['MedicalSignOrSymptom', 'Symptom', 'Symptoms'],
] as const;

describe('RESOURCE_TYPE_WORDS', () => {
  it.each(Object.entries(RESOURCE_TYPE_WORDS))('has words for one and for many %s', (type, words) => {
    expect(Object.keys(words).sort()).toEqual(['many', 'one']);
    for (const form of [typeWords(words.one), typeWords(words.many)]) {
      expect(form.trim()).not.toBe('');
      expect(form).toBe(form.trim());
      // A label starts with a capital, like the schema.org name in words
      expect(form).toMatch(/^[A-Z]/);
    }
    // The table is keyed by schema.org type names
    expect(type).toMatch(/^[A-Z][A-Za-z0-9]*$/);
  });

  it.each(X_OR_Y_TYPES)('says %s with one word: %s, %s', (type, one, many) => {
    expect(typeWords(RESOURCE_TYPE_WORDS[type].one)).toBe(one);
    expect(typeWords(RESOURCE_TYPE_WORDS[type].many)).toBe(many);
    expect(getResourceTypeWords(type, typeWords)).toBe(one);
    expect(getResourceTypePluralWords(type, typeWords)).toBe(many);
  });

  it('has no "or" label: every "XOrY" type of the table is said with one word', () => {
    for (const [type, words] of Object.entries(RESOURCE_TYPE_WORDS)) {
      expect(typeWords(words.one), type).not.toMatch(/ or /);
      expect(typeWords(words.many), type).not.toMatch(/ or /);
    }
  });

  it('never says "film" for a movie', () => {
    expect(getResourceTypeWords('Movie', typeWords)).toBe('Movie');
    expect(getResourceTypePluralWords('Movie', typeWords)).toBe('Movies');
  });
});

describe('getResourceTypeWords', () => {
  it.each([
    ['BitcoinBlock', 'Bitcoin block'],
    ['PodcastSeason', 'Podcast season'],
    ['Book', 'Book'],
    ['EducationalOrganization', 'Educational organization'],
    ['GovernmentOrganization', 'Government organization'],
  ])('reads %s, a type without words of its own, in words: "%s"', (type, words) => {
    expect(getResourceTypeWords(type, typeWords)).toBe(words);
  });

  it('reads a joined name the table does not have in words, as it is', () => {
    expect(getResourceTypeWords('HealthAndBeautyBusiness', typeWords)).toBe('Health and beauty business');
    // Not a schema.org type today: an "XOrY" name Pinakes may send one day
    expect(getResourceTypeWords('ZooOrAquarium', typeWords)).toBe('Zoo or aquarium');
  });

  it.each([
    ['FAQPage', 'FAQ page'],
    ['TVEpisode', 'TV episode'],
    ['APIReference', 'API reference'],
  ])('keeps the acronym of %s whole, "%s"', (type, words) => {
    expect(getResourceTypeWords(type, typeWords)).toBe(words);
  });

  it.each([
    ['VideoObject', 'Video'],
    ['ImageObject', 'Image'],
    ['AudioObject', 'Audio'],
  ])('drops the Object of the media type %s, "%s"', (type, words) => {
    expect(getResourceTypeWords(type, typeWords)).toBe(words);
  });

  it('keeps a type that is only "Object" as it is', () => {
    expect(getResourceTypeWords('Object', typeWords)).toBe('Object');
  });

  it.each([
    ['MusicRecording', 'Song'],
    ['MusicAlbum', 'Album'],
    ['MusicGroup', 'Artist'],
    ['MusicPlaylist', 'Playlist'],
    ['Movie', 'Movie'],
    ['TVSeries', 'TV series'],
    ['PodcastSeries', 'Podcast'],
    ['PodcastEpisode', 'Episode'],
    ['MusicEvent', 'Concert'],
    ['ScholarlyArticle', 'Paper'],
    ['NewsArticle', 'News article'],
    ['BlogPosting', 'Blog post'],
    ['DiscussionForumPosting', 'Forum post'],
    ['SoftwareSourceCode', 'Code'],
    ['MobileApplication', 'Mobile app'],
    ['WebApplication', 'Web app'],
    ['VideoGame', 'Game'],
    ['City', 'City'],
  ])('says the word people use for %s, "%s"', (type, words) => {
    expect(getResourceTypeWords(type, typeWords)).toBe(words);
  });

  it('reads a type named like a built-in object property in words', () => {
    expect(getResourceTypeWords('constructor', typeWords)).toBe('constructor');
    expect(getResourceTypeWords('toString', typeWords)).toBe('to string');
  });
});

describe('getResourceTypePluralWords', () => {
  it.each([
    ['MusicRecording', 'Songs'],
    ['MusicAlbum', 'Albums'],
    ['MusicGroup', 'Artists'],
    ['MusicPlaylist', 'Playlists'],
    ['VideoObject', 'Videos'],
    ['Movie', 'Movies'],
    ['TVSeries', 'TV series'],
    ['TVEpisode', 'TV episodes'],
    ['PodcastSeries', 'Shows'],
    ['PodcastEpisode', 'Episodes'],
    ['MusicEvent', 'Concerts'],
    ['Restaurant', 'Restaurants'],
    ['Store', 'Stores'],
    ['GroceryStore', 'Grocery stores'],
    ['Museum', 'Museums'],
    ['Hotel', 'Hotels'],
    ['Bakery', 'Bakeries'],
    ['Park', 'Parks'],
    ['City', 'Cities'],
    ['ScholarlyArticle', 'Papers'],
    ['Report', 'Reports'],
    ['NewsArticle', 'News'],
    ['BlogPosting', 'Blog posts'],
    ['DiscussionForumPosting', 'Forum posts'],
    ['SoftwareSourceCode', 'Code'],
    ['MobileApplication', 'Mobile apps'],
    ['WebApplication', 'Web apps'],
    ['VideoGame', 'Games'],
    ['WebPage', 'Web pages'],
  ])('says the word for many %s, "%s"', (type, words) => {
    expect(getResourceTypePluralWords(type, typeWords)).toBe(words);
  });

  it.each(['BitcoinBlock', 'FAQPage', 'TVSeason', 'ImageObject', 'ZooOrAquarium', 'constructor', 'toString'])(
    'reads %s, a type the table does not have, as for one of it',
    (type) => {
      expect(getResourceTypePluralWords(type, typeWords)).toBe(getResourceTypeWords(type, typeWords));
    },
  );

  it('reads a type the table does not have in words, never as a built-in object property', () => {
    expect(getResourceTypePluralWords('FAQPage', typeWords)).toBe('FAQ page');
    expect(getResourceTypePluralWords('constructor', typeWords)).toBe('constructor');
  });
});
