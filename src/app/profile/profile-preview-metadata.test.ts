import { createDefaultMetadata } from 'next/dist/lib/metadata/default-metadata';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '@/config/app';
import spanish from '../../../messages/es.json';
import { generateMetadata } from './[pubky]/followers/page';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => createTranslator({ locale: 'es', messages: spanish, namespace: 'SocialPreview' }),
}));

describe('public profile subpage metadata', () => {
  const key = 'o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy';
  const title = { absolute: 'Pubky', template: null };
  const parent = Promise.resolve({
    ...createDefaultMetadata(),
    openGraph: { title, locale: 'es_ES', url: 'https://pubky.app' },
    twitter: {
      card: 'summary_large_image' as const,
      title,
      site: '@pubky',
      siteId: null,
      creator: null,
      creatorId: null,
      description: null,
    },
  });

  it('shares one localized profile image on each social network across nested routes', async () => {
    const result = await generateMetadata({ params: Promise.resolve({ pubky: 'pk%3A' + key }) }, parent);
    const path = '/profile/' + key;
    const version = '?v=' + encodeURIComponent(APP_VERSION);
    const image = { alt: spanish.SocialPreview.profile, type: 'image/png', width: 1200, height: 630 };
    expect(result.openGraph).toMatchObject({
      title,
      locale: 'es_ES',
      url: 'https://pubky.app',
      images: [{ ...image, url: path + '/opengraph-image' + version }],
    });
    expect(result.twitter).toMatchObject({
      card: 'summary_large_image',
      title,
      site: '@pubky',
      images: [{ ...image, url: path + '/twitter-image' + version }],
    });
    expect(result.alternates).toBeUndefined();
  });

  it('inherits site metadata when the profile identifier is malformed', async () => {
    expect(await generateMetadata({ params: Promise.resolve({ pubky: 'abc%' }) }, parent)).toEqual({});
  });
});
