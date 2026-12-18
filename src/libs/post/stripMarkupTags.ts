// A tag name, then anything but `<` or `>`: an autolink such as `<https://pubky.app>` stays, and an unclosed
// `<a<a<a` fails at once instead of scanning to the end from every `<`
const MARKUP_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi;

/** The text without its HTML tags, so markup alone, such as `<b />`, reads as blank. */
export function stripMarkupTags(text: string): string {
  return text.replace(MARKUP_TAG, '');
}
