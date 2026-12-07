import { describe, expect, it } from 'vitest';
import { POST_INPUT_VARIANT } from '../PostInput/PostInput.constants';
import { getButtonLabelKey } from './PostInputExpandableSection.utils';

describe('getButtonLabelKey', () => {
  it('returns "Post" for POST variant', () => {
    expect(getButtonLabelKey(POST_INPUT_VARIANT.POST)).toBe('submitPost');
  });

  it('returns "Reply" for REPLY variant', () => {
    expect(getButtonLabelKey(POST_INPUT_VARIANT.REPLY)).toBe('submitReply');
  });

  it('returns "Repost" for REPOST variant', () => {
    expect(getButtonLabelKey(POST_INPUT_VARIANT.REPOST)).toBe('submitRepost');
  });

  it('returns "Edit" for EDIT variant', () => {
    expect(getButtonLabelKey(POST_INPUT_VARIANT.EDIT)).toBe('submitEdit');
  });

  it('returns "Post" for undefined variant', () => {
    expect(getButtonLabelKey(undefined)).toBe('submitPost');
  });

  it('returns "Post" for unknown variant', () => {
    // @ts-expect-error - testing invalid input
    expect(getButtonLabelKey('unknown')).toBe('submitPost');
  });

  // Note: In practice, isArticle is true for the article sub-mode of POST (create)
  // and of EDIT (edit an article). Articles always submit as "Publish Article", so the
  // article sub-mode never reads as "Edit".
  describe('isArticle parameter', () => {
    it('returns "Publish Article" when isArticle is true', () => {
      expect(getButtonLabelKey(POST_INPUT_VARIANT.POST, true)).toBe('submitArticle');
    });

    it('returns "Publish Article" when isArticle is true for other variants', () => {
      expect(getButtonLabelKey(POST_INPUT_VARIANT.REPLY, true)).toBe('submitArticle');
      expect(getButtonLabelKey(POST_INPUT_VARIANT.REPOST, true)).toBe('submitArticle');
      expect(getButtonLabelKey(undefined, true)).toBe('submitArticle');
    });

    it('returns "Publish Article" when isArticle is true and variant is EDIT (editing an article)', () => {
      expect(getButtonLabelKey(POST_INPUT_VARIANT.EDIT, true)).toBe('submitArticle');
    });

    it('returns variant label when isArticle is false', () => {
      expect(getButtonLabelKey(POST_INPUT_VARIANT.POST, false)).toBe('submitPost');
      expect(getButtonLabelKey(POST_INPUT_VARIANT.REPLY, false)).toBe('submitReply');
    });

    it('returns variant label when isArticle is undefined', () => {
      expect(getButtonLabelKey(POST_INPUT_VARIANT.POST, undefined)).toBe('submitPost');
      expect(getButtonLabelKey(POST_INPUT_VARIANT.REPLY, undefined)).toBe('submitReply');
      expect(getButtonLabelKey(POST_INPUT_VARIANT.EDIT, undefined)).toBe('submitEdit');
    });
  });
});
