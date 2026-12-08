import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { useForm } from 'react-hook-form';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { customFeedFormDefaults } from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { resetViewport, setMobileViewport } from '@/test-utils/viewport';
import brazilian from '../../../../messages/pt-BR.json';
import portuguese from '../../../../messages/pt-PT.json';
import { CustomFeedDialog } from './CustomFeedDialog';

vi.unmock('next-intl');
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/home' }));
vi.mock('@/hooks/useCustomFeedForm/useCustomFeedForm', () => ({
  useCustomFeedForm: () => ({
    form: useForm({ defaultValues: customFeedFormDefaults }),
    loading: false,
    submit: vi.fn(),
    deleteFeed: vi.fn(),
  }),
}));
vi.mock('@/hooks/useTagSuggestions/useTagSuggestions', () => ({
  useTagSuggestions: () => ({ suggestions: [] }),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});
afterEach(resetViewport);

it.each(
  [
    { locale: 'pt-BR', messages: brazilian },
    { locale: 'pt-PT', messages: portuguese },
  ].flatMap((language) => [false, true].map((mobile) => ({ ...language, mobile }))),
)('translates every feed picker in $locale (mobile: $mobile)', async ({ locale, messages, mobile }) => {
  if (mobile) setMobileViewport();
  const user = userEvent.setup();
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <TooltipProvider>
        <CustomFeedDialog mode="create" open />
      </TooltipProvider>
    </NextIntlClientProvider>,
  );
  const { FilterReach: reach, FilterSort: sort, FilterLayout: layout, FilterContent: content } = messages;
  expect(screen.getByTestId('save-feed-button')).toHaveAccessibleName(messages.CustomFeedDialog.saveFeed);
  const options = {
    reach: [reach.network, reach.taggedAs, reach.following, reach.friends, reach.me, reach.all],
    sort: [sort.recent, sort.popularity],
    layout: [layout.columns, layout.wide, layout.visual, layout.list, layout.cards],
    content: [
      content.all,
      content.posts,
      content.articles,
      content.collections,
      content.images,
      content.videos,
      content.links,
      content.files,
    ],
  };
  for (const [section, labels] of Object.entries(options)) {
    await user.click(within(screen.getByTestId(section + '-filter-section')).getByRole('combobox'));
    for (const label of labels) expect(screen.getByRole('option', { name: label })).toBeVisible();
    await user.click(screen.getByRole('option', { name: labels[0] }));
  }
});
