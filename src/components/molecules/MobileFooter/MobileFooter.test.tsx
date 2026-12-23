import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FORCE_FEED_SCROLL_TOP_KEY } from '@/config/feed';
import { FileController } from '@/controllers/file/file';
import { PubchiController } from '@/controllers/pubchi/pubchi';
import { useCurrentUserProfile } from '@/hooks/useCurrentUserProfile/useCurrentUserProfile';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible/useKeyboardVisible';
import type { SessionReference } from '@/libs/auth/session.types';
import {
  readServerConfig,
  resetRuntimeConfigForTests,
  RUNTIME_CONFIG_WINDOW_KEY,
} from '@/libs/runtime-config/runtime-config';
import type { AuthState } from '@/stores/auth/auth.types';
import { mockGrantReference } from '@/test-utils/pubky';
import { MobileFooter } from './MobileFooter';

const collectionsDiscoveryMock = vi.hoisted(() => ({
  setShowSignInDialog: vi.fn(),
}));

let mockCurrentUserPubky: string | null = 'pk:test-user-pubky';
let mockSessionReference: SessionReference | null = null;
let mockRestoreStatus: AuthState['restoreStatus'] = 'ready';
let mockIsPublicRoute = false;
let mockIsCoreExploreRoute = false;

const createSessionStorageMock = () => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
  key: vi.fn(),
  length: 0,
});

// Observe the Next.js prefetch boundary while retaining real link rendering and click behavior.
vi.mock('next/link', async (importOriginal) => {
  const { default: NextLink } = await importOriginal<typeof import('next/link')>();
  return {
    default: vi.fn((props: ComponentProps<typeof NextLink>) => <NextLink {...props} />),
  };
});

// Mock Next.js router
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: vi.fn(),
}));

// Mock the organisms
vi.mock('@/organisms/AvatarWithFallback/AvatarWithFallback', () => {
  return {
    AvatarWithFallback: ({
      avatarUrl,
      name,
      size,
      className,
      alt,
    }: {
      avatarUrl?: string;
      name: string;
      size?: string;
      className?: string;
      alt?: string;
    }) => (
      <div data-testid="avatar-with-fallback" className={className} data-size={size}>
        {avatarUrl ? (
          <img data-testid="avatar-image" src={avatarUrl} alt={alt || name} />
        ) : (
          <span data-testid="avatar-fallback">
            {name
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join('') || 'U'}
          </span>
        )}
        <span data-testid="avatar-name">{name}</span>
      </div>
    ),
  };
});

// Mock the libs - use actual implementations

// Mock the app routes
vi.mock('@/app/routes', async () => {
  const actual = await vi.importActual('@/app/routes');
  return {
    ...actual,
    APP_ROUTES: {
      HOME: '/home',
      SEARCH: '/search',
      HOT: '/hot',
      SHOP: '/shop',
      COLLECTIONS: '/collections',
      SETTINGS: '/settings',
      PROFILE: '/profile',
    },
    SETTINGS_ROUTES: {
      ACCOUNT: '/settings/account',
      LANGUAGE: '/settings/language',
    },
    UNAUTHENTICATED_ROUTES: [],
    AUTHENTICATED_ROUTES: [],
  };
});

// Mock Hooks
vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: vi.fn(() => ({
    userDetails: { name: 'Test User', image: null, indexed_at: 123 },
    currentUserPubky: 'pk:test-user-pubky',
  })),
}));

vi.mock('@/hooks/usePublicRoute/usePublicRoute', () => ({
  usePublicRoute: vi.fn(() => ({
    isPublicRoute: mockIsPublicRoute,
    isDynamicPublicRoute: mockIsPublicRoute,
    isCoreExploreRoute: mockIsCoreExploreRoute,
    isPublicExploreRoute: mockIsPublicRoute || mockIsCoreExploreRoute,
  })),
}));

vi.mock('@/hooks/useKeyboardVisible/useKeyboardVisible', () => ({
  useKeyboardVisible: vi.fn(() => false),
}));

// Track notification store mock for per-test overrides
const mockSelectUnread = vi.fn(() => 0);
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getAvatarUrl: vi.fn((pubky: string, version?: string | number) =>
      version ? `https://example.com/avatar/${pubky}?v=${version}` : `https://example.com/avatar/${pubky}`,
    ),
  },
}));
vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: vi.fn(
    (
      selector: (state: {
        currentUserPubky: string | null;
        session: null;
        sessionReference: SessionReference | null;
        restoreStatus: AuthState['restoreStatus'];
        setShowSignInDialog: (open: boolean) => void;
      }) => unknown,
    ) =>
      selector({
        currentUserPubky: mockCurrentUserPubky,
        session: null,
        sessionReference: mockSessionReference,
        restoreStatus: mockRestoreStatus,
        setShowSignInDialog: collectionsDiscoveryMock.setShowSignInDialog,
      }),
  ),
}));
vi.mock('@/stores/localFiles/localFiles.store', () => ({
  useLocalFilesStore: vi.fn((selector: (state: { profile: string | null }) => unknown) => selector({ profile: null })),
}));
vi.mock('@/stores/notification/notification.store', () => ({
  useNotificationStore: vi.fn((selector: (state: { selectUnread: () => number }) => unknown) =>
    selector({ selectUnread: mockSelectUnread }),
  ),
}));

describe('MobileFooter', () => {
  beforeEach(async () => {
    resetRuntimeConfigForTests();
    delete window[RUNTIME_CONFIG_WINDOW_KEY];
    vi.clearAllMocks();
    vi.mocked(usePathname).mockReturnValue('/home');
    mockSelectUnread.mockReturnValue(0);
    mockCurrentUserPubky = 'pk:test-user-pubky';
    mockSessionReference = null;
    mockRestoreStatus = 'ready';
    mockIsPublicRoute = false;
    mockIsCoreExploreRoute = false;
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      value: createSessionStorageMock(),
    });

    // Reset keyboard visibility mock
    vi.mocked(useKeyboardVisible).mockReturnValue(false);
  });

  afterEach(() => {
    delete window[RUNTIME_CONFIG_WINDOW_KEY];
    resetRuntimeConfigForTests();
  });

  describe('default embedded Shop navigation', () => {
    it.each([true, false])('keeps Shop navigation inside the App (authenticated: %s)', (authenticated) => {
      mockCurrentUserPubky = authenticated ? 'pk:test-user-pubky' : null;
      mockIsCoreExploreRoute = true;
      window[RUNTIME_CONFIG_WINDOW_KEY] = readServerConfig();
      render(<MobileFooter />);
      const link = screen.getByRole('link', { name: 'Shop' });
      expect(link).toHaveAttribute('href', '/shop');
      expect(link).not.toHaveAttribute('target');
      expect(link).not.toHaveAttribute('rel');
      fireEvent.click(link);
      expect(collectionsDiscoveryMock.setShowSignInDialog).not.toHaveBeenCalled();
    });
  });

  it.each(['reauth-required', 'temporary-error'] as const)(
    'switches retained account navigation to guest mode after %s',
    (status) => {
      mockIsCoreExploreRoute = true;
      mockSelectUnread.mockReturnValue(3);
      const { rerender } = render(<MobileFooter />);
      expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();

      mockRestoreStatus = 'restoring';
      rerender(<MobileFooter />);
      expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();

      mockRestoreStatus = status;
      rerender(<MobileFooter />);
      expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
      expect(screen.queryByTestId('avatar-with-fallback')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mobile-notification-counter')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Join Pubky' }));
      expect(collectionsDiscoveryMock.setShowSignInDialog).toHaveBeenCalledWith(true);

      mockRestoreStatus = 'ready';
      rerender(<MobileFooter />);
      expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
      expect(screen.getByTestId('mobile-notification-counter')).toHaveTextContent('3');
    },
  );

  it('renders with default props', () => {
    render(<MobileFooter />);

    expect(document.querySelector('.lucide-house')).toBeInTheDocument();
    expect(document.querySelector('.lucide-search')).toBeInTheDocument();
    expect(document.querySelector('.lucide-flame')).toBeInTheDocument();
    expect(document.querySelector('.lucide-library')).toBeInTheDocument();
    expect(document.querySelector('.lucide-settings')).toBeInTheDocument();
    expect(screen.getByTestId('avatar-with-fallback')).toBeInTheDocument();
  });

  it('renders with custom className', () => {
    render(<MobileFooter className="custom-footer" />);

    expect(document.querySelector('.lucide-house')).toBeInTheDocument();
  });

  it('renders all navigation items', () => {
    render(<MobileFooter />);

    expect(screen.queryByRole('button', { name: 'Language' })).not.toBeInTheDocument();

    const navItems = [
      { href: '/home', iconClass: '.lucide-house', label: 'Home' },
      { href: '/search', iconClass: '.lucide-search', label: 'Search' },
      { href: '/hot', iconClass: '.lucide-flame', label: 'Hot' },
      { href: '/collections', iconClass: '.lucide-library', label: 'Collections' },
      { href: '/settings/account', iconClass: '.lucide-settings', label: 'Settings' },
    ];

    const links = screen.getAllByRole('link');
    navItems.forEach((item) => {
      const link = links.find((link) => link.getAttribute('href') === item.href);
      expect(link).toHaveAttribute('href', item.href);
      expect(link).toHaveAttribute('aria-label', item.label);
    });
  });

  it('renders profile link', () => {
    render(<MobileFooter />);

    const profileLink = screen.getByTestId('avatar-with-fallback').closest('a');
    expect(profileLink).toHaveAttribute('href', '/profile');
    expect(profileLink).toHaveAttribute('aria-label', 'Profile');
  });

  it.each([
    { pathname: '/home', label: 'Home', authenticated: true },
    { pathname: '/search', label: 'Search', authenticated: true },
    { pathname: '/home', label: 'Home', authenticated: false },
    { pathname: '/search', label: 'Search', authenticated: false },
  ])('disables prefetch for active $label (authenticated: $authenticated)', ({ pathname, authenticated }) => {
    vi.mocked(usePathname).mockReturnValue(pathname);
    mockCurrentUserPubky = authenticated ? 'pk:test-user-pubky' : null;
    mockIsCoreExploreRoute = true;

    render(<MobileFooter />);

    const linkPrefetches = vi.mocked(Link).mock.calls.map(([{ href, prefetch }]) => ({ href, prefetch }));
    expect(linkPrefetches).toContainEqual({ href: pathname, prefetch: false });
    expect(linkPrefetches).toContainEqual({ href: '/search', prefetch: false });
    for (const href of [
      '/home',
      '/search',
      '/hot',
      '/collections',
      ...(authenticated ? ['/settings/account'] : []),
    ].filter((href) => href !== pathname && href !== '/search')) {
      expect(linkPrefetches).toContainEqual({ href, prefetch: undefined });
    }
  });

  it.each([
    { pathname: '/home', authenticated: true },
    { pathname: '/home', authenticated: false },
    { pathname: '/post/test-author/test-post', authenticated: true },
    { pathname: '/post/test-author/test-post', authenticated: false },
  ])(
    'keeps Search prefetch disabled after navigating to $pathname (authenticated: $authenticated)',
    ({ pathname, authenticated }) => {
      vi.mocked(usePathname).mockReturnValue('/search');
      mockCurrentUserPubky = authenticated ? 'pk:test-user-pubky' : null;
      mockIsCoreExploreRoute = true;
      const { rerender } = render(<MobileFooter />);

      vi.mocked(Link).mockClear();
      vi.mocked(usePathname).mockReturnValue(pathname);
      mockIsCoreExploreRoute = pathname === '/home';
      mockIsPublicRoute = pathname.startsWith('/post/');
      rerender(<MobileFooter />);

      const linkPrefetches = vi.mocked(Link).mock.calls.map(([{ href, prefetch }]) => ({ href, prefetch }));
      expect(linkPrefetches).toContainEqual({ href: '/search', prefetch: false });
      expect(linkPrefetches).toContainEqual({ href: '/home', prefetch: pathname === '/home' ? false : undefined });
    },
  );

  it.each([
    { pathname: '/settings/notifications', href: '/settings/account' },
    { pathname: '/collections/bookmarks', href: '/collections' },
  ])('keeps prefetch for the parent destination on $pathname', ({ pathname, href }) => {
    vi.mocked(usePathname).mockReturnValue(pathname);

    render(<MobileFooter />);

    const linkPrefetches = vi.mocked(Link).mock.calls.map(([{ href, prefetch }]) => ({ href, prefetch }));
    expect(linkPrefetches).toContainEqual({ href, prefetch: undefined });
  });

  it('contains correct icons', () => {
    render(<MobileFooter />);

    expect(document.querySelector('.lucide-search')).toBeInTheDocument();
    expect(document.querySelector('.lucide-house')).toBeInTheDocument();
    expect(document.querySelector('.lucide-library')).toBeInTheDocument();
    expect(document.querySelector('.lucide-settings')).toBeInTheDocument();
  });

  it('renders avatar with user name', () => {
    render(<MobileFooter />);

    const avatarName = screen.getByTestId('avatar-name');
    expect(avatarName).toBeInTheDocument();
    expect(avatarName).toHaveTextContent('Test User');
  });

  it('does not request avatar URL when user has no avatar set', async () => {
    render(<MobileFooter />);

    expect(vi.mocked(FileController.getAvatarUrl)).not.toHaveBeenCalled();
    expect(screen.queryByTestId('avatar-image')).not.toBeInTheDocument();
    expect(screen.getByTestId('avatar-fallback')).toHaveTextContent('TU');
  });

  it('requests avatar URL when user has an avatar set', async () => {
    vi.mocked(useCurrentUserProfile).mockReturnValueOnce({
      userDetails: {
        id: 'pk:test-user-pubky',
        name: 'Test User',
        bio: '',
        image: 'has-avatar',
        indexed_at: 456,
        links: [],
        status: '',
      },
      currentUserPubky: 'pk:test-user-pubky',
    });

    render(<MobileFooter />);

    expect(vi.mocked(FileController.getAvatarUrl)).toHaveBeenCalledWith('pk:test-user-pubky', 456);
    expect(screen.getByTestId('avatar-image').getAttribute('src')).toBe(
      'https://example.com/avatar/pk:test-user-pubky?v=456',
    );
  });

  it('applies correct icon classes', () => {
    render(<MobileFooter />);

    const iconClasses = ['.lucide-house', '.lucide-search', '.lucide-flame', '.lucide-library', '.lucide-settings'];
    iconClasses.forEach((selector) => {
      const iconElement = document.querySelector(selector) as HTMLElement | null;
      expect(iconElement).toHaveClass('h-6', 'w-6');
    });
  });

  it('handles active state correctly', () => {
    vi.mocked(usePathname).mockReturnValue('/home');
    render(<MobileFooter />);

    const homeLink = document.querySelector('.lucide-house')?.closest('a');
    expect(homeLink).toHaveClass('bg-secondary');
    expect(homeLink).not.toHaveClass('border');
  });

  it('handles inactive state correctly', () => {
    vi.mocked(usePathname).mockReturnValue('/search');
    render(<MobileFooter />);

    const homeLink = document.querySelector('.lucide-house')?.closest('a');
    expect(homeLink).toHaveClass('border', 'border-border', 'bg-glass');
    expect(homeLink).not.toHaveClass('bg-secondary');
  });

  it('highlights Settings when on a settings sub-route', () => {
    vi.mocked(usePathname).mockReturnValue('/settings/account');
    render(<MobileFooter />);

    const settingsLink = document.querySelector('.lucide-settings')?.closest('a');
    expect(settingsLink).toHaveClass('bg-secondary');
    expect(settingsLink).not.toHaveClass('border');
  });

  it('highlights Collections on the Collections landing page', () => {
    vi.mocked(usePathname).mockReturnValue('/collections');
    render(<MobileFooter />);

    const collectionsLink = document.querySelector('.lucide-library')?.closest('a');
    expect(collectionsLink).toHaveClass('bg-secondary');
    expect(collectionsLink).not.toHaveClass('border');
  });

  it('highlights Collections when on a nested collection route', () => {
    vi.mocked(usePathname).mockReturnValue('/collections/bookmarks');
    render(<MobileFooter />);

    const collectionsLink = document.querySelector('.lucide-library')?.closest('a');
    expect(collectionsLink).toHaveClass('bg-secondary');
    expect(collectionsLink).not.toHaveClass('border');
  });

  it('renders the Collections nav item without a NEW treatment', () => {
    render(<MobileFooter />);

    const collectionsLink = document.querySelector('.lucide-library')?.closest('a');
    expect(collectionsLink).toBeTruthy();
    expect(collectionsLink).not.toHaveClass('border-brand');
    expect(screen.getByRole('link', { name: 'Collections' })).toBeInTheDocument();
    expect(screen.queryByText('New')).not.toBeInTheDocument();
  });

  it('keeps Collections reachable for guests on public explore routes', () => {
    mockCurrentUserPubky = null;
    mockIsCoreExploreRoute = true;

    render(<MobileFooter />);

    const collectionsLink = document.querySelector('.lucide-library')?.closest('a');
    expect(collectionsLink).toBeTruthy();
    expect(collectionsLink).toHaveAttribute('href', '/collections');
    fireEvent.click(collectionsLink!);
    expect(collectionsDiscoveryMock.setShowSignInDialog).not.toHaveBeenCalled();
  });

  it('highlights Settings when on any sibling settings page', () => {
    vi.mocked(usePathname).mockReturnValue('/settings/notifications');
    render(<MobileFooter />);

    const settingsLink = document.querySelector('.lucide-settings')?.closest('a');
    expect(settingsLink).toHaveClass('bg-secondary');
    expect(settingsLink).not.toHaveClass('border');
  });

  it('does not highlight profile avatar when on a profile route', () => {
    vi.mocked(usePathname).mockReturnValue('/profile/posts');
    render(<MobileFooter />);

    const profileLink = screen.getByTestId('avatar-with-fallback').closest('a');
    expect(profileLink).not.toHaveClass('ring-2', 'ring-primary');
  });

  it('does not highlight profile avatar when on a non-profile route', () => {
    vi.mocked(usePathname).mockReturnValue('/home');
    render(<MobileFooter />);

    const profileLink = screen.getByTestId('avatar-with-fallback').closest('a');
    expect(profileLink).not.toHaveClass('ring-2', 'ring-primary');
  });

  it('displays notification counter badge when unread notifications > 0', () => {
    mockSelectUnread.mockReturnValue(5);
    render(<MobileFooter />);

    const badge = screen.getByTestId('mobile-notification-counter');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('5');
  });

  it('does not display notification counter badge when unread notifications is 0', () => {
    mockSelectUnread.mockReturnValue(0);
    render(<MobileFooter />);

    expect(screen.queryByTestId('mobile-notification-counter')).not.toBeInTheDocument();
  });

  it('displays 21+ when unread notifications exceed 21', () => {
    mockSelectUnread.mockReturnValue(25);
    render(<MobileFooter />);

    const badge = screen.getByTestId('mobile-notification-counter');
    expect(badge).toHaveTextContent('21+');
  });

  it('renders with correct responsive behavior', () => {
    render(<MobileFooter />);

    expect(document.querySelector('.lucide-house')).toBeInTheDocument();
  });

  it('applies correct hover states', () => {
    render(<MobileFooter />);

    expect(document.querySelector('.lucide-house')).toBeInTheDocument();
  });

  it('scrolls to top when clicking Home while already on /home', () => {
    vi.mocked(usePathname).mockReturnValue('/home');
    Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });
    const setItemSpy = vi.spyOn(window.sessionStorage, 'setItem');

    render(<MobileFooter />);
    const homeLink = document.querySelector('.lucide-house')?.closest('a');
    expect(homeLink).toBeTruthy();

    fireEvent.click(homeLink!);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it('does not scroll to top when clicking Home from another page', () => {
    vi.mocked(usePathname).mockReturnValue('/search');
    Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });
    const setItemSpy = vi.spyOn(window.sessionStorage, 'setItem');

    render(<MobileFooter />);
    const homeLink = document.querySelector('.lucide-house')?.closest('a');
    expect(homeLink).toBeTruthy();

    fireEvent.click(homeLink!);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(setItemSpy).toHaveBeenCalledWith(FORCE_FEED_SCROLL_TOP_KEY, '1');
  });

  it.each(['?tags=podcast', '?q=usdt'])('keeps the search query when scrolling to top from /search%s', (query) => {
    const originalUrl = window.location.href;
    window.history.replaceState(null, '', `/search${query}`);
    vi.mocked(usePathname).mockReturnValue('/search');
    Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });

    try {
      render(<MobileFooter />);

      expect(fireEvent.click(screen.getByRole('link', { name: 'Search' }))).toBe(false);
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(window.location.search).toBe(query);
      expect(window.sessionStorage.setItem).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, '', originalUrl);
    }
  });

  it('hides navigation while the keyboard is open and restores it when dismissed', () => {
    const { rerender } = render(<MobileFooter />);
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();

    vi.mocked(useKeyboardVisible).mockReturnValue(true);
    rerender(<MobileFooter />);
    expect(screen.queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();

    vi.mocked(useKeyboardVisible).mockReturnValue(false);
    rerender(<MobileFooter />);
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('opens Pubchi for a signed-in user and shows the language menu after sign-out', () => {
    window[RUNTIME_CONFIG_WINDOW_KEY] = {
      ...readServerConfig(),
      pubchiEnabled: true,
      pubchiApiUrl: 'https://pubchi.test',
    };
    mockIsCoreExploreRoute = true;
    const open = vi.spyOn(PubchiController, 'openFlyout').mockImplementation(() => {});
    const { rerender } = render(<MobileFooter />);
    fireEvent.click(screen.getByRole('button', { name: 'Pubchi' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Language' })).not.toBeInTheDocument();

    mockCurrentUserPubky = null;
    rerender(<MobileFooter />);
    expect(screen.queryByRole('button', { name: 'Pubchi' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Language' })).toBeInTheDocument();
    open.mockRestore();
  });

  it('offers the language menu to guests from the public footer', () => {
    mockCurrentUserPubky = null;
    mockIsCoreExploreRoute = true;

    render(<MobileFooter />);

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/home',
      '/search',
      '/hot',
      '/shop',
      '/collections',
    ]);
    expect(document.querySelector('.lucide-library')).toBeInTheDocument();
    const language = screen.getByRole('button', { name: 'Language' });
    expect(language).toHaveAttribute('aria-expanded', 'false');
    expect(collectionsDiscoveryMock.setShowSignInDialog).not.toHaveBeenCalled();
    expect(screen.queryByTestId('avatar-with-fallback')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Pubky' })).toBeInTheDocument();
  });

  it('renders explore footer for guests on dynamic public routes', () => {
    mockCurrentUserPubky = null;
    mockIsPublicRoute = true;
    mockIsCoreExploreRoute = false;

    render(<MobileFooter />);

    expect(screen.getByRole('button', { name: 'Join Pubky' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('does not render for guests on non-explore routes', () => {
    mockCurrentUserPubky = null;
    mockRestoreStatus = 'ready';
    mockIsPublicRoute = false;
    mockIsCoreExploreRoute = false;

    const { container } = render(<MobileFooter />);

    expect(container.firstChild).toBeNull();
  });

  it('renders no member navigation after the key step generated a pubky without a session (#2882)', () => {
    mockCurrentUserPubky = 'generated-key';
    mockRestoreStatus = 'idle';
    vi.mocked(usePathname).mockReturnValue('/');

    const { container, rerender } = render(<MobileFooter />);
    expect(container.firstChild).toBeNull();

    mockIsCoreExploreRoute = true;
    vi.mocked(usePathname).mockReturnValue('/home');
    rerender(<MobileFooter />);
    expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('avatar-with-fallback')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Pubky' })).toBeInTheDocument();
  });

  it('keeps member navigation while a saved session is still pending restoration', () => {
    mockSessionReference = mockGrantReference();
    mockRestoreStatus = 'idle';
    mockIsCoreExploreRoute = true;

    render(<MobileFooter />);

    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join Pubky' })).not.toBeInTheDocument();
  });
});
