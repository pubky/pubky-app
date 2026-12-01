import { NextIntlClientProvider } from 'next-intl';
import { useForm } from 'react-hook-form';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { TooltipProvider } from '@/atoms/Tooltip/Tooltip';
import { customFeedFormDefaults } from '@/hooks/useCustomFeedForm/useCustomFeedForm.types';
import { CustomFeedDialog } from '@/organisms/CustomFeedDialog/CustomFeedDialog';
import { renderForVRT } from '@/test-utils/vrt';
import { VRT_VIEWPORT_DESKTOP, VRT_VIEWPORT_MOBILE } from '@/test-utils/vrt.viewports';
import brazilian from '../../../../messages/pt-BR.json';
import portuguese from '../../../../messages/pt-PT.json';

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

it.each([
  { name: 'desktop', viewport: VRT_VIEWPORT_DESKTOP },
  { name: 'mobile', viewport: VRT_VIEWPORT_MOBILE },
])('selects Cards in the real custom feed picker on $name', async ({ viewport }) => {
  await renderForVRT(
    <TooltipProvider delayDuration={0}>
      <CustomFeedDialog mode="create" open />
    </TooltipProvider>,
    { viewport },
  );
  const layoutPicker = page.getByTestId('layout-filter-section').getByRole('combobox');
  await layoutPicker.click();
  await page.getByRole('option', { name: 'Cards', exact: true }).click();
  await expect.element(layoutPicker).toHaveTextContent('Cards');

  await page.getByTestId('content-filter-section').getByRole('combobox').click();
  for (const name of ['All', 'Posts', 'Articles', 'Collections', 'Images', 'Videos', 'Links', 'Files']) {
    await expect.element(page.getByRole('option', { name, exact: true })).toBeVisible();
  }
});

it.each([true, false])('keeps the mobile hint readable after a touch sequence (click: %s)', async (synthesizeClick) => {
  await renderForVRT(
    <TooltipProvider delayDuration={0}>
      <CustomFeedDialog mode="create" open />
    </TooltipProvider>,
    { viewport: VRT_VIEWPORT_MOBILE },
  );
  const trigger = page.getByRole('button', { name: 'About layout settings' });
  const tap = () => {
    trigger
      .element()
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    trigger
      .element()
      .dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    if (synthesizeClick) trigger.element().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  tap();
  await expect.element(page.getByRole('tooltip')).toBeVisible();
  tap();
  await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument();
  tap();
  await expect.element(page.getByRole('tooltip')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument();
  await expect.element(page.getByRole('dialog')).toBeVisible();
});

it.each(
  [
    { locale: 'pt-BR', messages: brazilian },
    { locale: 'pt-PT', messages: portuguese },
  ].flatMap((language) => [VRT_VIEWPORT_DESKTOP, VRT_VIEWPORT_MOBILE].map((viewport) => ({ ...language, viewport }))),
)('localizes every feed picker in $locale at $viewport.width px', async ({ locale, messages, viewport }) => {
  await renderForVRT(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <TooltipProvider>
        <CustomFeedDialog mode="create" open />
      </TooltipProvider>
    </NextIntlClientProvider>,
    { viewport },
  );
  const options = {
    reach: ['network', 'taggedAs', 'following', 'friends', 'me', 'all'].map(
      (key) => messages.FilterReach[key as keyof typeof messages.FilterReach],
    ),
    sort: [messages.FilterSort.recent, messages.FilterSort.popularity],
    layout: [
      messages.FilterLayout.columns,
      messages.FilterLayout.wide,
      messages.FilterLayout.visual,
      messages.FilterLayout.list,
      messages.FilterLayout.cards,
    ],
    content: [
      messages.FilterContent.all,
      messages.FilterContent.posts,
      messages.FilterContent.articles,
      messages.FilterContent.collections,
      messages.FilterContent.images,
      messages.FilterContent.videos,
      messages.FilterContent.links,
      messages.FilterContent.files,
    ],
  };
  for (const [section, labels] of Object.entries(options)) {
    await page
      .getByTestId(section + '-filter-section')
      .getByRole('combobox')
      .click();
    for (const label of labels)
      await expect.element(page.getByRole('option', { name: label, exact: true })).toBeVisible();
    await page.getByRole('option', { name: labels[0], exact: true }).click();
  }
});
