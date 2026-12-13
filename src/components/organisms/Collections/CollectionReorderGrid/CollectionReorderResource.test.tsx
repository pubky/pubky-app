import { render, screen } from '@testing-library/react';
import { fakeOwner } from 'pubky-social-specs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionReorderResource } from './CollectionReorderResource';

const pinakes = vi.hoisted(() => ({
  cards: new Map<string, { name?: string | null; site?: string | null }>(),
  asked: [] as (string | null)[],
}));
vi.mock('@/hooks/usePinakesCard/usePinakesCard', () => ({
  usePinakesCard: (uri: string | null) => {
    pinakes.asked.push(uri);
    return { data: (uri && pinakes.cards.get(uri)) ?? null, isLoading: false, isError: false };
  },
}));

const files = vi.hoisted(() => ({ byUri: new Map<string, { name: string }>() }));
vi.mock('@/hooks/usePubkyAppFile/usePubkyAppFile', () => ({
  usePubkyAppFile: (uri: string) => ({ file: files.byUri.get(uri) ?? null, isLoading: false }),
}));

const users = vi.hoisted(() => ({ byId: new Map<string, { name: string }>() }));
vi.mock('@/hooks/useUserDetails/useUserDetails', () => ({
  useUserDetails: (userId: string) => ({ userDetails: users.byId.get(userId) ?? null, isLoading: false }),
}));

const KEY = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const LINK = 'https://www.example.org/articles/one';

const row = () => screen.getByTestId('collection-reorder-resource');

describe('CollectionReorderResource', () => {
  beforeEach(() => {
    pinakes.cards.clear();
    pinakes.asked.length = 0;
    files.byUri.clear();
    users.byId.clear();
  });

  it('names a web link by the link as written and its site when Pinakes has no card for it', () => {
    render(<CollectionReorderResource uri={LINK} />);

    expect(row()).toHaveTextContent('example.org/articles/one');
    expect(row()).toHaveTextContent('example.org');
    expect(screen.queryByText('Post not found.')).not.toBeInTheDocument();
  });

  it('names a web link by the name Pinakes has for it, over its site', () => {
    pinakes.cards.set(LINK, { name: ' An article about owls ', site: 'Example Press' });

    render(<CollectionReorderResource uri={LINK} />);

    expect(screen.getByText('An article about owls')).toBeInTheDocument();
    expect(screen.getByText('Example Press')).toBeInTheDocument();
    expect(row()).not.toHaveTextContent('articles/one');
  });

  it('tells two links of one site apart', () => {
    render(
      <>
        <CollectionReorderResource uri={LINK} />
        <CollectionReorderResource uri="https://www.example.org/articles/two" />
      </>,
    );

    const [first, second] = screen.getAllByTestId('collection-reorder-resource');
    expect(first).toHaveTextContent('example.org/articles/one');
    expect(second).toHaveTextContent('example.org/articles/two');
  });

  it('loads its icon from the app only, never from the link’s site', () => {
    const { container } = render(<CollectionReorderResource uri={LINK} />);

    const sources = Array.from(container.querySelectorAll('img')).map(
      (image) => new URL(image.getAttribute('src') ?? '', window.location.origin),
    );
    expect(sources.map((source) => source.pathname)).toEqual(['/api/favicon']);
    expect(sources.every((source) => source.origin === window.location.origin)).toBe(true);
  });

  it('is no link and holds no control: the reorder cell is the only thing to act on', () => {
    render(<CollectionReorderResource uri={LINK} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('names an identifier by its text, and by the name Pinakes has for it over the identifier', () => {
    const { unmount } = render(<CollectionReorderResource uri="isbn:9780140328721" />);
    expect(row()).toHaveTextContent('9780140328721');
    unmount();

    pinakes.cards.set('isbn:9780140328721', { name: 'A book about owls' });
    render(<CollectionReorderResource uri="isbn:9780140328721" />);
    expect(screen.getByText('A book about owls')).toBeInTheDocument();
    expect(screen.getByText('9780140328721')).toBeInTheDocument();
  });

  it('names another Pubky app’s object by its app, never by its path', () => {
    render(<CollectionReorderResource uri={`pubky://${KEY}/pub/loopky/decks/0034A0X7NJ52G`} />);

    expect(row()).toHaveTextContent('loopky');
    expect(row()).not.toHaveTextContent('decks');
  });

  it('never asks Pinakes about a URI it does not read', () => {
    render(
      <>
        <CollectionReorderResource uri="javascript:alert(1)" />
        <CollectionReorderResource uri={`pubky://${KEY}/pub/pubky.app/files/0034A0X7NJ52G`} />
        <CollectionReorderResource uri={`pubky://${KEY}`} />
      </>,
    );

    expect(pinakes.asked.filter((uri) => uri !== null)).toEqual([]);
  });

  it('names a pubky.app file by its file name, "File" while Nexus has none, and a profile "Profile"', () => {
    const fileUri = `pubky://${KEY}/pub/pubky.app/files/0034A0X7NJ52G`;
    const { unmount } = render(<CollectionReorderResource uri={fileUri} />);
    expect(row()).toHaveTextContent('File');
    unmount();

    files.byUri.set(fileUri, { name: 'owls.pdf' });
    const file = render(<CollectionReorderResource uri={fileUri} />);
    expect(screen.getByText('owls.pdf')).toBeInTheDocument();
    file.unmount();

    render(<CollectionReorderResource uri={`pubky://${KEY}`} />);
    expect(row()).toHaveTextContent('Profile');
  });

  it('tells two profiles apart, also two of one name: each by its name and its shortened key next to "Profile"', () => {
    const [first, second] = [fakeOwner(1), fakeOwner(2)];
    users.byId.set(first, { name: 'Alice Example' });
    users.byId.set(second, { name: 'Alice Example' });
    render(
      <>
        <CollectionReorderResource uri={`pubky://${first}`} />
        <CollectionReorderResource uri={`pubky://${second}/pub/pubky.app/profile.json`} />
      </>,
    );

    const rows = screen.getAllByTestId('collection-reorder-resource');
    const short = (key: string) => `${key.slice(0, 4)}...${key.slice(-4)}`;
    expect(short(first)).not.toBe(short(second));
    expect(rows[0]).toHaveTextContent(`Alice Example Profile · ${short(first)}`);
    expect(rows[1]).toHaveTextContent(`Alice Example Profile · ${short(second)}`);
  });

  it('names a profile by its shortened key until its profile is read and when it has no name', () => {
    const owner = fakeOwner(1);
    render(<CollectionReorderResource uri={`pubky://${owner}`} />);

    expect(row()).toHaveTextContent(`${owner.slice(0, 4)}...${owner.slice(-4)} Profile`);
  });
});
