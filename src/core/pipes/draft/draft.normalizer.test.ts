import { buildPost } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { describe, expect, it } from 'vitest';
import { ValidationErrorCode } from '@/libs/error/error.codes';
import { DRAFT_AUTOSAVE_ID } from '@/models/draft/draft.schema';
import { DraftNormalizer } from '@/pipes/draft/draft.normalizer';
import type { DraftContent } from '@/pipes/draft/draft.types';

const content = (overrides: Partial<DraftContent> = {}): DraftContent => ({
  content: '',
  articleTitle: '',
  isArticle: false,
  tags: [],
  attachments: [],
  inlineMedia: [],
  ...overrides,
});

describe('DraftNormalizer', () => {
  it('compares drafts by their content, and files by name, type, date and size', () => {
    const file = (size: number) => new File([new Uint8Array(size)], 'a.png', { type: 'image/png', lastModified: 7 });
    const draft = (overrides: Partial<DraftContent> = {}): DraftContent => ({
      content: 'hi',
      articleTitle: '',
      isArticle: false,
      tags: ['pubky'],
      attachments: [file(2)],
      inlineMedia: [],
      ...overrides,
    });

    expect(DraftNormalizer.isSameContent(draft(), draft())).toBe(true);
    expect(DraftNormalizer.isSameContent(draft(), draft({ attachments: [file(3)] }))).toBe(false);
    expect(DraftNormalizer.isSameContent(draft(), draft({ tags: [] }))).toBe(false);
    expect(DraftNormalizer.isSameContent(draft(), draft({ content: 'hi!' }))).toBe(false);
    expect(DraftNormalizer.isSameContent(draft(), draft({ articleTitle: 'Title' }))).toBe(false);
    expect(DraftNormalizer.isSameContent(draft(), draft({ isArticle: true }))).toBe(false);
    expect(
      DraftNormalizer.isSameContent(draft(), draft({ embed: { picked: 'https://b.example/', removed: null } })),
    ).toBe(false);
    expect(
      DraftNormalizer.isSameContent(draft(), draft({ embed: { picked: null, removed: 'https://a.example/' } })),
    ).toBe(false);
    // A draft saved before the choice was kept
    expect(DraftNormalizer.isSameContent(draft(), draft({ embed: null }))).toBe(true);
    const inline = (uri: string) => ({ uri, file: file(1) });
    expect(
      DraftNormalizer.isSameContent(draft({ inlineMedia: [inline('a')] }), draft({ inlineMedia: [inline('b')] })),
    ).toBe(false);
  });

  it('reports a stored post the data model refuses as a validation error', () => {
    const { url } = buildPost(fakeOwner(1), { content: 'hi', root: 'private' });

    expect(() => DraftNormalizer.decodePost(url, new TextEncoder().encode('{'))).toThrow(
      expect.objectContaining({ code: ValidationErrorCode.INVALID_INPUT }),
    );
  });

  it('rebuilds a stored file', async () => {
    const bytes = new Uint8Array([9, 8]).buffer;

    const file = DraftNormalizer.fromStoredFile({ name: 'a.png', type: 'image/png', last_modified: 3, bytes });

    expect(file).toMatchObject({ name: 'a.png', type: 'image/png', lastModified: 3 });
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([9, 8]));
  });

  it('marks the autosave row', () => {
    const stored = {
      content: '',
      article_title: '',
      is_article: false,
      tags: [],
      attachments: [],
      inline_media: [],
      updated_at: 1,
      remote_head: null,
      remote_media: [],
      unsent: false,
    };

    expect(DraftNormalizer.fromStored({ id: DRAFT_AUTOSAVE_ID, ...stored }).isAutosave).toBe(true);
    expect(DraftNormalizer.fromStored({ id: 'a', ...stored }).isAutosave).toBe(false);
  });

  it.each([
    ['blank text', content({ content: '  \n' }), true],
    ['tags only', content({ tags: ['pubky'] }), false],
    ['markup alone', content({ content: '<b />\n<i></i>' }), true],
    ['text in markup', content({ content: '<b>hi</b>' }), false],
    ['a less-than sign', content({ content: '1 < 2' }), false],
    ['an autolink', content({ content: '<https://pubky.app>' }), false],
    ['text', content({ content: 'hi' }), false],
    ['an article title', content({ articleTitle: 'Title' }), false],
    ['an image', content({ attachments: [new File([], 'a.png')] }), false],
  ])('treats a composer with %s as empty: %s', (_, draft, expected) => {
    expect(DraftNormalizer.isEmpty(draft)).toBe(expected);
  });

  it.each([
    ['an untitled article', { is_article: true, article_title: ' ', content: 'Body' }, false],
    ['a titled article', { is_article: true, article_title: 'Title', content: '' }, true],
    ['tags only', { is_article: false, article_title: '', content: ' ' }, false],
    ['text', { is_article: false, article_title: '', content: 'hi' }, true],
  ])('stores %s as a post: %s', (_, fields, expected) => {
    const row = {
      id: 'a',
      tags: ['pubky'],
      attachments: [],
      inline_media: [],
      updated_at: 1,
      remote_head: null,
      remote_media: [],
      unsent: false,
      ...fields,
    };
    expect(DraftNormalizer.isPost(row)).toBe(expected);
  });

  it.each([
    ['post', false, true],
    ['post', true, true],
    ['reply', false, true],
    ['reply', true, false],
    ['repost', false, true],
    ['repost', true, false],
  ] as const)('loads into %s an article draft (%s): %s', (target, isArticle, expected) => {
    expect(DraftNormalizer.canLoad({ isArticle }, target)).toBe(expected);
  });
});
