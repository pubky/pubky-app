import { describe, expect, it } from 'vitest';
import { stripMarkupTags } from './stripMarkupTags';

describe('stripMarkupTags', () => {
  it.each([
    ['a self-closing tag', '<b />', ''],
    ['a tag pair', '<i></i>', ''],
    ['a tag with attributes', '<a href="https://pubky.app">', ''],
    ['text inside tags', '<b>hi</b>', 'hi'],
  ])('removes %s', (_, text, expected) => {
    expect(stripMarkupTags(text)).toBe(expected);
  });

  it.each([
    ['an autolink', '<https://pubky.app>'],
    ['a mail autolink', '<mailto:user@example.com>'],
    ['an email autolink', '<user@example.com>'],
    ['a less-than sign', '1 < 2'],
    ['an unclosed tag', '<a<a<a'],
    ['an HTML comment', '<!-- note -->'],
  ])('keeps %s', (_, text) => {
    expect(stripMarkupTags(text)).toBe(text);
  });
});
