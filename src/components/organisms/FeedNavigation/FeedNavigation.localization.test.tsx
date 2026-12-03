import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import type { FeedModelSchema } from '@/models/feed/feed.schema';
import { FilterReach } from '@/molecules/Filters/FilterReach/FilterReach';
import { HotMobileMenu } from '@/molecules/HotMobileMenu/HotMobileMenu';
import { HotSection } from '@/molecules/HotMobileMenu/HotMobileMenu.types';
import { CustomFeedDialog } from '@/organisms/CustomFeedDialog/CustomFeedDialog';
import spanish from '../../../../messages/es.json';
import indonesian from '../../../../messages/id.json';
import brazilian from '../../../../messages/pt-BR.json';
import portuguese from '../../../../messages/pt-PT.json';
import turkish from '../../../../messages/tr.json';
import { FeedNavigation } from './FeedNavigation';

vi.unmock('next-intl');
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/home',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/useTagSuggestions/useTagSuggestions', () => ({ useTagSuggestions: () => ({ suggestions: [] }) }));
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }));

const feed: FeedModelSchema = {
  id: 'existing-feed',
  name: 'My jazz picks',
  tags: ['jazz'],
  domain_tags: [],
  reach: 'wot',
  sort: 'recent',
  layout: 'columns',
  content: null,
  created_at: 1,
  updated_at: 1,
};

it.each([
  {
    locale: 'pt-BR',
    messages: brazilian,
    labels: ['Minha rede', 'Com a tag', 'Seguindo', 'Amigos', 'Eu', 'Todos'],
    posts: 'Publicações',
  },
  {
    locale: 'pt-PT',
    messages: portuguese,
    labels: ['A minha rede', 'Com a etiqueta', 'A seguir', 'Amigos', 'Eu', 'Todos'],
    posts: 'Publicações',
  },
  {
    locale: 'es',
    messages: spanish,
    labels: ['Mi red', 'Con la etiqueta', 'Siguiendo', 'Amigos', 'Yo', 'Todos'],
    posts: 'Publicaciones',
  },
  {
    locale: 'id',
    messages: indonesian,
    labels: ['Jaringan saya', 'Dengan tag', 'Mengikuti', 'Teman', 'Saya', 'Semua'],
    posts: 'Postingan',
  },
  {
    locale: 'tr',
    messages: turkish,
    labels: ['Ağım', 'Etikete göre', 'Takip ettiklerim', 'Arkadaşlar', 'Ben', 'Tümü'],
    posts: 'Gönderiler',
  },
])(
  'shows the $locale reach labels in guest filters, navigation and the feed editor',
  async ({ locale, messages, labels, posts }) => {
    const [network, , , , , all] = labels;
    const { unmount } = render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <FilterReach showTaggedAs />
        <FeedNavigation />
        <HotMobileMenu activeSection={HotSection.POSTS} onSectionChange={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole('radio').map((option) => option.getAttribute('aria-label'))).toEqual(labels);
    expect(screen.getByRole('link', { name: all })).toHaveTextContent(all);
    expect(screen.getByRole('button', { name: posts })).toHaveTextContent(posts);
    unmount();

    render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <TooltipProvider>
          <CustomFeedDialog mode="edit" feed={feed} open />
        </TooltipProvider>
      </NextIntlClientProvider>,
    );
    expect(within(screen.getByTestId('reach-filter-section')).getByRole('combobox')).toHaveTextContent(network);
    expect(await screen.findByDisplayValue(feed.name)).toBeInTheDocument();
  },
);
