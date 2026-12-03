/**
 * Whether a link may be sent to Pinakes: it parses and carries no username or password, nor holds
 * another link that does (`hasCredentialLink`).
 */
export function isResolvableLink(uri: string): boolean {
  try {
    const url = new URL(uri);
    return !url.username && !url.password && !hasCredentialLink(uri);
  } catch {
    return false;
  }
}

/** Where a link starts: `scheme://`, or `http:`/`https:` with fewer or back slashes, as a browser reads them. */
const LINK_START = /[a-z][a-z\d+.-]*:\/\/|https?:[/\\]*/i;

/**
 * Whether a text holds a link that carries a username or password (`https://user:password@…`), also
 * where the rest of it does not parse (`<https://user@host>`) or it sits inside another link
 * (`https://host/?u=https://user@…`): such a text is never sent.
 */
export function hasCredentialLink(text: string): boolean {
  // A browser drops tabs and line breaks inside a link (`https://ali<tab>ce:pw@…` is `alice:pw@…`)
  return text
    .replace(/[\t\n\r]/g, '')
    .split(/\s+/)
    .some((token) => {
      const [, ...links] = token.split(LINK_START);
      return links.some((rest, index) => {
        // A username or password ends in `@` before the link's path, query or fragment; in a link held in
        // another link's query, `&` ends it too (the outer link's next parameter: `?url=https://a.org&text=@me`)
        const inQuery = /^[^#]*\?[^#]*$/.test(links.slice(0, index).join(''));
        return rest.split(inQuery ? /[/?#\\&]/ : /[/?#\\]/, 1)[0].includes('@');
      });
    });
}
