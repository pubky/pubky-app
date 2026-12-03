import { describe, expect, it } from 'vitest';
import { getPageIconLinks, isFaviconContentType, sniffImageType } from './favicon.utils';

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe('sniffImageType', () => {
  it('names the raster formats a favicon comes in by their first bytes', () => {
    expect(sniffImageType(bytes(0x00, 0x00, 0x01, 0x00, 0x01, 0x00))).toBe('image/x-icon');
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe('image/png');
    expect(sniffImageType(text('GIF89a...'))).toBe('image/gif');
    expect(sniffImageType(text('GIF87a...'))).toBe('image/gif');
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImageType(text('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp');
  });

  it('refuses SVG, HTML and anything else, also when too short', () => {
    expect(sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffImageType(text('<?xml version="1.0"?><svg/>'))).toBeNull();
    expect(sniffImageType(text('<!DOCTYPE html><html></html>'))).toBeNull();
    expect(sniffImageType(text('RIFF\u0000\u0000\u0000\u0000WAVE'))).toBeNull();
    expect(sniffImageType(bytes(0x89, 0x50))).toBeNull();
    expect(sniffImageType(bytes())).toBeNull();
  });
});

describe('isFaviconContentType', () => {
  it('lets raster images, generic binary and no type through to the byte check', () => {
    expect(isFaviconContentType('image/x-icon')).toBe(true);
    expect(isFaviconContentType('image/vnd.microsoft.icon')).toBe(true);
    expect(isFaviconContentType('image/png; charset=binary')).toBe(true);
    expect(isFaviconContentType('application/octet-stream')).toBe(true);
    expect(isFaviconContentType(null)).toBe(true);
  });

  it('refuses SVG and documents', () => {
    expect(isFaviconContentType('image/svg+xml')).toBe(false);
    expect(isFaviconContentType('text/html; charset=utf-8')).toBe(false);
    expect(isFaviconContentType('application/json')).toBe(false);
  });
});

describe('getPageIconLinks', () => {
  const PAGE = new URL('https://www.example.com/a/page');
  const links = (html: string, page = PAGE) => getPageIconLinks(html, page).map(String);

  it('reads the icon a page names, resolved against the page', () => {
    expect(
      links('<head><link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32x32-543a.png"></head>'),
    ).toEqual(['https://www.example.com/assets/favicon-32x32-543a.png']);
    expect(links('<link href="icons/tab.png?v=2&amp;s=32" rel="icon">')).toEqual([
      'https://www.example.com/a/icons/tab.png?v=2&s=32',
    ]);
    expect(links('<link rel="icon" href="https://static.example.com/favicon.ico">')).toEqual([
      'https://static.example.com/favicon.ico',
    ]);
  });

  it('reads every spelling of the tag: other case, single or no quotes, a self-closing tag, `shortcut icon`', () => {
    expect(links(`<LINK REL='Shortcut Icon' HREF='/a.ico'>`)).toEqual(['https://www.example.com/a.ico']);
    expect(links('<link rel=icon href=/b.png>')).toEqual(['https://www.example.com/b.png']);
    expect(links('<link\n  rel = "icon"\n  href = "/c.png"\n/>')).toEqual(['https://www.example.com/c.png']);
  });

  it('lists the tab’s icons first, then the home screen’s, each in the page’s order and once', () => {
    const html = [
      '<link rel="apple-touch-icon" href="/touch.png">',
      '<link rel="icon" sizes="32x32" href="/32.png">',
      '<link rel="icon" sizes="16x16" href="/16.png">',
      '<link rel="alternate icon" href="/32.png">',
      '<link rel="apple-touch-icon-precomposed" href="/touch-precomposed.png">',
    ].join('\n');
    expect(links(html)).toEqual([
      'https://www.example.com/32.png',
      'https://www.example.com/16.png',
      'https://www.example.com/touch.png',
      'https://www.example.com/touch-precomposed.png',
    ]);
  });

  it('leaves out an SVG, which is never served, and every link that is no icon', () => {
    const html = [
      '<link rel="icon" type="image/svg+xml" href="/icon">',
      '<link rel="icon" href="/favicon.svg?v=3">',
      '<link rel="mask-icon" href="/mask.png">',
      '<link rel="stylesheet" href="/icon.css">',
      '<link rel="preload" as="image" href="/hero.png">',
      '<link rel="icon">',
      '<link data-rel="icon" data-href="/data.png">',
      '<a rel="icon" href="/anchor.png">',
      '<link rel="icon" href="http://[bad">',
    ].join('');
    expect(links(html)).toEqual([]);
  });

  it('hands back what the markup names, whatever it is: the caller’s guard says which may be read', () => {
    expect(
      links(
        '<link rel="icon" href="//cdn.other.example/i.png"><link rel="icon" href="data:image/png;base64,AAAA"><link rel="icon" href="javascript:alert(1)">',
      ),
    ).toEqual(['https://cdn.other.example/i.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)']);
  });

  it('reads short tags only, and a bounded number of them, whatever the page holds', () => {
    // An unclosed tag, and one longer than a tag is read: neither hides the real one after it.
    expect(
      links(
        `<link rel="icon" href="/never-closed" <link rel="icon" href="/${'a'.repeat(2000)}.png"><link rel="icon" href="/real.png">`,
      ),
    ).toContain('https://www.example.com/real.png');
    expect(links(`${'<link rel="stylesheet" href="/s.css">'.repeat(200)}<link rel="icon" href="/late.png">`)).toEqual(
      [],
    );

    // Hostile markup of the page's whole size: no pattern runs over more than one short tag.
    const started = performance.now();
    expect(links('<link rel="'.repeat(24_000))).toEqual([]);
    expect(links(`<link${' href="'.repeat(145)}>`.repeat(256))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
