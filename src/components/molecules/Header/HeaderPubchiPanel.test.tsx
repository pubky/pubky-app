import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { usePubchiStore as PubchiStoreExport } from '@/stores/pubchi/pubchi.store';

type PanelProps = { open: boolean; onOpenChange: (open: boolean) => void };
type PubchiStoreHook = typeof PubchiStoreExport;

const OWNER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const POST_URI = `pubky://${OWNER}/pub/social/v1/posts/0034A0X7NJ52G`;
const PANEL_MODULE = '@/organisms/Pubchi/PubchiPanel/PubchiPanel';
const FAILED_TEXT = "Pubchi couldn't open. Check your connection, then reload the page.";

// The panel's module under test control: `load` is what the import gives back, so it can wait, arrive or fail.
const chunk = vi.hoisted(() => ({
  imported: vi.fn(),
  load: (): Promise<unknown> => new Promise(() => {}),
}));
vi.mock('@/organisms/Pubchi/PubchiPanel/PubchiPanel', () => {
  chunk.imported();
  return {
    get PubchiPanel() {
      return chunk.load();
    },
  };
});

// Outside a build `next/dynamic` is the Pages Router version, which does not suspend. This is the one the App gets.
vi.mock('next/dynamic', async () => ({ default: (await import('next/dist/shared/lib/app-dynamic')).default }));

const query = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('@/hooks/usePubchiQuery/usePubchiQuery', () => ({
  usePubchiQuery: () => ({
    form: useForm({ defaultValues: { question: '' } }),
    submit: query.submit,
    cancel: vi.fn(),
    reset: vi.fn(),
    loading: false,
    elapsedMs: 0,
    enabled: true,
    pubchiAvailable: true,
    signingAvailable: true,
    setupDevice: vi.fn(),
    setupLoading: false,
    cursorSource: 'none',
    canSkip: false,
    skipToNow: vi.fn(),
  }),
}));
vi.mock('@/hooks/usePubchiEnrollment/usePubchiEnrollment', () => ({
  usePubchiEnrollment: () => ({ loadState: 'ready', syncStatus: 'idle', needsReapproval: false, loading: false }),
}));
vi.mock('@/hooks/useDiscoveredTagSuggestions/useDiscoveredTagSuggestions', () => ({
  useDiscoveredTagSuggestions: () => ({ suggestions: [], revert: vi.fn(), reconcile: vi.fn() }),
}));
vi.mock('@/libs/pubchi/flags', () => ({ isPubchiPanelEnabled: () => true, isPubchiEnabled: () => true }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/home',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

/** Every test gets a fresh header, because a dynamic import is remembered for as long as its module lives. */
async function renderHeader(prepare?: (store: PubchiStoreHook) => void) {
  vi.resetModules();
  const { HeaderNavigationButtons } = await import('./Header');
  const { usePubchiStore } = await import('@/stores/pubchi/pubchi.store');
  const { useAuthStore } = await import('@/stores/auth/auth.store');
  useAuthStore.setState({ currentUserPubky: OWNER });
  prepare?.(usePubchiStore);
  const onOuterError = vi.fn();
  render(
    <ErrorBoundary fallback={<p>The whole App failed</p>} onError={onOuterError}>
      <HeaderNavigationButtons includePubchi avatarName="TU" />
    </ErrorBoundary>,
  );
  return { store: usePubchiStore, onOuterError };
}

/** Keeps the import waiting until the test lets it arrive or fail. */
function holdPanel() {
  let arrive!: (panel: ComponentType<PanelProps>) => void;
  let fail!: (error: Error) => void;
  const loading = new Promise<ComponentType<PanelProps>>((resolve, reject) => {
    arrive = resolve;
    fail = reject;
  });
  chunk.load = () => loading;
  return { arrive, fail };
}

const realPanel = async () =>
  (await vi.importActual<typeof import('@/organisms/Pubchi/PubchiPanel/PubchiPanel')>(PANEL_MODULE)).PubchiPanel;
const chunkLoadError = () => Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' });
const pressPubchi = () => userEvent.click(screen.getByRole('button', { name: 'Pubchi' }));

describe('HeaderPubchiPanel', () => {
  beforeEach(() => {
    chunk.imported.mockClear();
    query.submit.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('fetches the code of the panel only when it is first opened', async () => {
    holdPanel();
    await renderHeader();
    expect(chunk.imported).not.toHaveBeenCalled();

    await pressPubchi();

    await waitFor(() => expect(chunk.imported).toHaveBeenCalledOnce());
  });

  it('answers the press with a sheet at once and puts the panel in its place', async () => {
    const panel = holdPanel();
    await renderHeader();

    await pressPubchi();
    const waiting = screen.getByRole('dialog', { name: 'Pubchi' });
    expect(within(waiting).getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(waiting).toContainElement(document.activeElement as HTMLElement);

    panel.arrive(await realPanel());
    const content = await screen.findByTestId('pubchi-panel');
    const dialog = screen.getByRole('dialog', { name: 'Pubchi' });
    expect(dialog).toContainElement(content);
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument();
    await waitFor(() => expect(dialog).toHaveFocus());

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(document.body.style.pointerEvents).toBe(''));
  });

  it('can be closed while the code loads, and the late code does not open it again', async () => {
    const panel = holdPanel();
    const { store } = await renderHeader();
    await pressPubchi();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().flyout.open).toBe(false);

    await act(async () => panel.arrive(await realPanel()));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await pressPubchi();
    expect(await screen.findByTestId('pubchi-panel')).toBeInTheDocument();
  });

  it('shows and closes the same sheet when only the feed builder was opened', async () => {
    holdPanel();
    const { store } = await renderHeader();

    act(() => store.getState().openFeedBuilder());
    expect(screen.getByRole('dialog', { name: 'Pubchi' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().feedBuilder.open).toBe(false);
  });

  it('sends a question from a post menu once when the code arrives after it', async () => {
    const panel = holdPanel();
    const target = { kind: 'post' as const, uri: POST_URI };
    const { store } = await renderHeader((pubchi) =>
      pubchi.getState().openFlyout({ question: 'Summarize this thread', source: 'post-menu', target }, OWNER),
    );
    expect(screen.getByRole('dialog', { name: 'Pubchi' })).toBeInTheDocument();
    expect(query.submit).not.toHaveBeenCalled();
    expect(store.getState().flyout.prefill?.question).toBe('Summarize this thread');

    await act(async () => panel.arrive(await realPanel()));
    await screen.findByTestId('pubchi-panel');

    await waitFor(() => expect(query.submit).toHaveBeenCalledExactlyOnceWith('ask', { target }));
    expect(store.getState().flyout).toEqual({ open: true });
    act(() => store.setState({ quickQuestionsOpen: true }));
    expect(query.submit).toHaveBeenCalledOnce();
  });

  it('says that the code did not load and offers a reload, on every try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const panel = holdPanel();
    const { store, onOuterError } = await renderHeader();
    await pressPubchi();

    panel.fail(chunkLoadError());
    expect(await screen.findByText(FAILED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().flyout.open).toBe(false);

    await pressPubchi();
    expect(await screen.findByText(FAILED_TEXT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(onOuterError).not.toHaveBeenCalled();
  });

  it('leaves an error inside the panel to the error screen of the App', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const crash = new Error('render failed');
    chunk.load = () =>
      Promise.resolve(() => {
        throw crash;
      });
    const { onOuterError } = await renderHeader();

    await pressPubchi();

    expect(await screen.findByText('The whole App failed')).toBeInTheDocument();
    expect(onOuterError).toHaveBeenCalledWith(crash, expect.anything());
  });
});
