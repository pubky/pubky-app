import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_DELETION_ROUTES,
  AUTH_ROUTES,
  HOME_ROUTES,
  LEGAL_ROUTES,
  ONBOARDING_ROUTES,
  ROOT_ROUTES,
} from '@/app/routes';
import { AuthStatus } from '@/hooks/useAuthStatus/useAuthStatus.types';
import type { SessionReference } from '@/libs/auth/session.types';
import { writeSocialMigrationSignedOutNotice } from '@/libs/social-migration/signed-out-notice';
import { mockGrantReference } from '@/test-utils/pubky';
import { Header } from './Header';

// Mock Next.js navigation
const mockUsePathname = vi.fn();
const mockUseRouter = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => mockUseRouter(),
}));

// Mock auth store - use selector pattern (component calls useAuthStore with selector function)
let mockCurrentUserPubky: string | null = null;
let mockSessionReference: SessionReference | null = null;
let mockRestoreStatus = 'ready';
// The header reads the auth status only for the gate page's logo (a held account keeps its sign-out notice)
let mockAuthStatus: AuthStatus = AuthStatus.UNAUTHENTICATED;
vi.mock('@/hooks/useAuthStatus/useAuthStatus', () => ({
  useAuthStatus: () => ({ status: mockAuthStatus, isLoading: false }),
}));
// Mock dexie-react-hooks
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: vi.fn((_queryFn, deps) => ({ query: deps[0], data: { name: 'Test User', image: 'test-image.jpg' } })),
}));

// Mock atoms, libs, config, and app
vi.mock('@/atoms/Avatar/Avatar', () => {
  return {
    Avatar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    AvatarImage: ({ src }: { src?: string }) => <img src={src} alt="avatar" />,
    AvatarFallback: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  };
});

vi.mock('@/atoms/Badge/Badge', () => {
  return {
    Badge: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

vi.mock('@/atoms/Button/Button', () => {
  return {
    Button: ({ children, onClick, variant }: { children: React.ReactNode; onClick?: () => void; variant?: string }) => (
      <button onClick={onClick} data-variant={variant}>
        {children}
      </button>
    ),
  };
});

vi.mock('@/atoms/Container/Container', () => {
  return {
    Container: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <div className={className}>{children}</div>
    ),
  };
});

vi.mock('@/atoms/Link/Link', () => {
  return {
    Link: ({ children, href }: { children: React.ReactNode; href?: string }) => <a href={href}>{children}</a>,
  };
});

vi.mock('@/atoms/Typography/Typography', () => {
  return {
    Typography: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  };
});

// Keep real libs for icons and utilities; only stub helpers we rely on for deterministic tests

vi.mock('@/config/externalLinks', () => ({
  GITHUB_URL: 'https://github.com',
  TWITTER_GETPUBKY_URL: 'https://twitter.com',
  TELEGRAM_URL: 'https://telegram.com',
}));

vi.mock('@/app/routes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/routes')>();
  return {
    ...actual,
    AUTH_ROUTES: { SIGN_IN: '/sign-in', LOGOUT: '/logout', MIGRATION: '/migration' },
    HOME_ROUTES: { HOME: '/home' },
    ROOT_ROUTES: '/',
    ONBOARDING_ROUTES: {
      HUMAN: '/onboarding/human',
      INSTALL: '/onboarding/install',
      SCAN: '/onboarding/scan',
      PROFILE: '/onboarding/profile',
      TAGS: '/onboarding/tags',
      FOLLOW: '/onboarding/follow',
    },
  };
});

vi.mock('@/stores/auth/auth.store', () => ({
  useAuthStore: (
    selector: (state: {
      currentUserPubky: string | null;
      session: null;
      sessionReference: SessionReference | null;
      restoreStatus: string;
    }) => unknown,
  ) =>
    selector({
      currentUserPubky: mockCurrentUserPubky,
      session: null,
      sessionReference: mockSessionReference,
      restoreStatus: mockRestoreStatus,
    }),
}));
vi.mock('@/stores/notification/notification.store', () => ({
  useNotificationStore: () => ({ selectUnread: () => 0 }),
}));
vi.mock('@/controllers/profile/profile', () => ({
  ProfileController: {
    read: vi.fn(() => Promise.resolve({ name: 'Test User', image: 'test-image.jpg' })),
  },
}));
vi.mock('@/controllers/file/file', () => ({
  FileController: {
    getAvatarUrl: vi.fn((pubky: string) => `https://cdn.example.com/avatar/${pubky}`),
  },
}));
vi.mock('@/database/franky/franky', () => ({
  db: {
    user_details: {
      get: vi.fn(() => Promise.resolve({ name: 'Test User', image: 'test-image.jpg' })),
    },
  },
}));

// Mock molecules
vi.mock('@/molecules/Header/HeaderPublicContent', () => ({
  HeaderContainer: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div data-testid="header-container" data-class-name={className}>
      {children}
    </div>
  ),
}));
vi.mock('@/molecules/Header/Header', () => {
  return {
    HeaderTitle: ({ currentTitle }: { currentTitle: string }) => <div data-testid="header-title">{currentTitle}</div>,
    HeaderOnboarding: ({ currentStep }: { currentStep: number }) => (
      <div data-testid="onboarding-header" data-step={currentStep}>
        Onboarding Step {currentStep}
      </div>
    ),
    HeaderSocialLinks: () => <div data-testid="header-social-links">Social Links</div>,
    HeaderNavigationButtons: ({ avatarImage, avatarInitial }: { avatarImage?: string; avatarInitial?: string }) => (
      <div data-testid="header-navigation-buttons" data-avatar-image={avatarImage} data-avatar-initial={avatarInitial}>
        Navigation Buttons
      </div>
    ),
    HeaderExploreNavigationButtons: () => <div data-testid="header-explore-navigation-buttons">Explore Navigation</div>,
  };
});

vi.mock('@/molecules/HeaderHome/HeaderHome', () => {
  return {
    HeaderHome: () => (
      <div data-testid="header-home">
        <div data-testid="header-social-links">Social Links</div>
        <button>Sign in</button>
      </div>
    ),
  };
});

vi.mock('@/molecules/HeaderSignIn/HeaderSignIn', () => {
  return {
    HeaderSignIn: () => (
      <div data-testid="header-sign-in">
        <div data-testid="search-input">Search Input</div>
        <div data-testid="header-navigation-buttons">Navigation Buttons</div>
      </div>
    ),
  };
});

vi.mock('@/molecules/Logo/Logo', () => {
  return {
    Logo: ({ noLink = false, onClick }: { noLink?: boolean; onClick?: React.MouseEventHandler<HTMLElement> }) => (
      <div data-testid="logo" data-no-link={noLink} onClick={onClick}>
        Logo
      </div>
    ),
  };
});

vi.mock('@/organisms/SearchInput/SearchInput', () => {
  return {
    SearchInput: () => <div data-testid="search-input">Search Input</div>,
  };
});

// Mock hooks
const mockIsPublicRoute = vi.fn();
const mockIsCoreExploreRoute = vi.fn();
vi.mock('@/hooks/useCurrentUserProfile/useCurrentUserProfile', () => ({
  useCurrentUserProfile: vi.fn(() => ({
    userDetails: { name: 'Test User', image: 'test-image.jpg' },
    currentUserPubky: 'test-pubky-123',
  })),
}));

vi.mock('@/hooks/usePublicRoute/usePublicRoute', () => ({
  usePublicRoute: () => ({
    isPublicRoute: mockIsPublicRoute(),
    isDynamicPublicRoute: mockIsPublicRoute(),
    isCoreExploreRoute: mockIsCoreExploreRoute(),
    isPublicExploreRoute: mockIsPublicRoute() || mockIsCoreExploreRoute(),
  }),
}));

describe('Header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default mock return values
    mockCurrentUserPubky = null; // Not authenticated by default
    mockSessionReference = null;
    mockRestoreStatus = 'ready';
    mockAuthStatus = AuthStatus.UNAUTHENTICATED;
    sessionStorage.clear();
    mockUsePathname.mockReturnValue(ROOT_ROUTES);
    mockUseRouter.mockReturnValue({ push: vi.fn() });
    mockIsPublicRoute.mockReturnValue(false);
    mockIsCoreExploreRoute.mockReturnValue(false);
  });

  it.each(['reauth-required', 'temporary-error'])(
    'shows the landing sign-in navigation on mobile and desktop after %s',
    (restoreStatus) => {
      mockCurrentUserPubky = 'retained-account';
      mockRestoreStatus = restoreStatus;
      render(<Header />);
      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
      expect(screen.getByTestId('header-container')).not.toHaveAttribute('data-class-name', 'hidden lg:block');
    },
  );

  it('keeps account navigation visible while restoring', () => {
    mockCurrentUserPubky = 'retained-account';
    mockRestoreStatus = 'restoring';
    render(<Header />);
    expect(screen.getByTestId('header-sign-in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('keeps account navigation visible while a saved session is still pending restoration', () => {
    mockCurrentUserPubky = 'retained-account';
    mockSessionReference = mockGrantReference();
    mockRestoreStatus = 'idle';
    render(<Header />);
    expect(screen.getByTestId('header-sign-in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('shows the landing guest header on mobile and desktop after the key step generated a pubky without a session (#2882)', () => {
    mockCurrentUserPubky = 'generated-key';
    mockRestoreStatus = 'idle';
    render(<Header />);
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
    expect(screen.getByTestId('header-container')).not.toHaveAttribute('data-class-name', 'hidden lg:block');
  });

  it('renders header container with logo and home header', () => {
    mockUsePathname.mockReturnValue(ROOT_ROUTES);

    render(<Header />);

    expect(screen.getByTestId('header-container')).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    // HeaderHome renders social links and sign in button
    expect(screen.getByTestId('header-social-links')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('hides header container on mobile when signed in outside onboarding', () => {
    mockCurrentUserPubky = 'test-pubky-123';
    mockUsePathname.mockReturnValue(HOME_ROUTES.HOME);

    render(<Header />);

    const headerContainer = screen.getByTestId('header-container');
    expect(headerContainer).toHaveAttribute('data-class-name', 'hidden lg:block');
  });

  it('keeps header visible on mobile during onboarding when signed in', () => {
    mockCurrentUserPubky = 'test-pubky-123';
    mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);

    render(<Header />);

    const headerContainer = screen.getByTestId('header-container');
    expect(headerContainer).not.toHaveAttribute('data-class-name', 'hidden lg:block');
  });

  it('shows home header for non-onboarding paths', () => {
    mockUsePathname.mockReturnValue(ROOT_ROUTES);

    render(<Header />);

    // HeaderHome renders social links and sign in button
    expect(screen.getByTestId('header-social-links')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
  });

  it('shows onboarding header for onboarding paths', () => {
    mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

    render(<Header />);

    expect(screen.getByTestId('onboarding-header')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('displays correct step for install path', () => {
    mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

    render(<Header />);

    const onboardingHeader = screen.getByTestId('onboarding-header');
    expect(onboardingHeader).toHaveAttribute('data-step', '2');
    expect(screen.getByTestId('logo')).toBeInTheDocument();
  });

  it('displays correct step for scan path', () => {
    mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.SCAN);

    render(<Header />);

    const onboardingHeader = screen.getByTestId('onboarding-header');
    expect(onboardingHeader).toHaveAttribute('data-step', '2');
    expect(screen.getByTestId('logo')).toBeInTheDocument();
  });

  it('handles unknown paths with default values', () => {
    mockUsePathname.mockReturnValue('/unknown-path');

    render(<Header />);

    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
  });

  it('updates when pathname changes', () => {
    mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

    const { rerender } = render(<Header />);

    expect(screen.getByTestId('onboarding-header')).toBeInTheDocument();
    const onboardingHeader = screen.getByTestId('onboarding-header');
    expect(onboardingHeader).toHaveAttribute('data-step', '2');

    // Change pathname
    mockUsePathname.mockReturnValue(ROOT_ROUTES);
    rerender(<Header />);

    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
  });

  it('correctly identifies onboarding paths', () => {
    const onboardingPaths = [ONBOARDING_ROUTES.INSTALL, ONBOARDING_ROUTES.SCAN];

    onboardingPaths.forEach((path) => {
      mockUsePathname.mockReturnValue(path);

      const { rerender } = render(<Header />);

      expect(screen.getByTestId('onboarding-header')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();

      rerender(<></>); // Clear for next iteration
    });
  });

  it('correctly identifies non-onboarding paths', () => {
    // TODO: Is it in purpose sigin? or it should be sign-in?
    const nonOnboardingPaths = [ROOT_ROUTES, '/about', '/contact', '/signin'];

    nonOnboardingPaths.forEach((path) => {
      mockUsePathname.mockReturnValue(path);

      const { rerender } = render(<Header />);

      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();

      rerender(<></>); // Clear for next iteration
    });
  });

  describe('Authentication Logic', () => {
    it('renders SignInHeader when user is authenticated', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      // HeaderSignIn renders search input and navigation buttons
      expect(screen.getByTestId('search-input')).toBeInTheDocument();
      expect(screen.getByTestId('header-navigation-buttons')).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
    });

    it('renders HomeHeader when user is not authenticated', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByTestId('search-input')).not.toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
    });

    it('does not render HeaderTitle when user is authenticated', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      expect(screen.queryByTestId('header-title')).not.toBeInTheDocument();
    });

    it('renders HomeHeader when user is not authenticated', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByTestId('search-input')).not.toBeInTheDocument();
    });

    it('prioritizes onboarding header over authentication state', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

      render(<Header />);

      expect(screen.getByTestId('onboarding-header')).toBeInTheDocument();
      expect(screen.queryByTestId('search-input')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
    });
  });

  describe('Logo Configuration', () => {
    it('renders logo with noLink=true when on profile step', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);

      render(<Header />);

      const logo = screen.getByTestId('logo');
      expect(logo).toHaveAttribute('data-no-link', 'true');
    });

    it('renders logo with noLink=true when on tags step', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.TAGS);

      render(<Header />);

      const logo = screen.getByTestId('logo');
      expect(logo).toHaveAttribute('data-no-link', 'true');
    });

    it('renders logo with noLink=false when not on a post-auth onboarding step', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

      render(<Header />);

      const logo = screen.getByTestId('logo');
      expect(logo).toHaveAttribute('data-no-link', 'false');
    });
  });

  describe('Logout Path Configuration', () => {
    it('handles logout path correctly', () => {
      mockUsePathname.mockReturnValue(AUTH_ROUTES.LOGOUT);

      render(<Header />);

      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.getByTestId('logo')).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
    });

    it('sets correct step for logout path', () => {
      mockUsePathname.mockReturnValue(AUTH_ROUTES.LOGOUT);

      render(<Header />);

      // Since logout is not an onboarding path, it should show HomeHeader
      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByTestId('onboarding-header')).not.toBeInTheDocument();
    });
  });

  describe('Migration gate path (ADR-0026)', () => {
    it('shows the logo and Update title while the account is held behind the gate', () => {
      mockCurrentUserPubky = 'held-account';
      mockSessionReference = mockGrantReference();
      mockRestoreStatus = 'social-migration';
      mockUsePathname.mockReturnValue(AUTH_ROUTES.MIGRATION);

      render(<Header />);

      expect(screen.getByTestId('logo')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Update');
      expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
      expect(screen.queryByTestId('header-home')).not.toBeInTheDocument();
      expect(screen.getByTestId('header-container')).not.toHaveAttribute(
        'data-class-name',
        expect.stringContaining('hidden'),
      );
    });

    it('keeps the Update title after the forced sign-out', () => {
      mockUsePathname.mockReturnValue(AUTH_ROUTES.MIGRATION);

      render(<Header />);

      expect(screen.getByTestId('logo')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Update');
      expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
    });

    // FIX-FINAL-7: the route guard brings a signed-out tab back to the explanation while its notice is pending, so the
    // logo, which links to the landing page from there, has to settle the notice like the Homepage button does
    it('settles the sign-out notice when a signed-out tab leaves the explanation through the logo', () => {
      mockUsePathname.mockReturnValue(AUTH_ROUTES.MIGRATION);
      writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });

      render(<Header />);
      fireEvent.click(screen.getByTestId('logo'));

      expect(sessionStorage.getItem('social-migration:signed-out')).toBeNull();
    });

    it('keeps the sign-out notice when a held account clicks the logo, as the gate sends it back anyway', () => {
      mockCurrentUserPubky = 'held-account';
      mockSessionReference = mockGrantReference();
      mockRestoreStatus = 'social-migration';
      mockAuthStatus = AuthStatus.NEEDS_SOCIAL_MIGRATION;
      mockUsePathname.mockReturnValue(AUTH_ROUTES.MIGRATION);
      writeSocialMigrationSignedOutNotice({ reason: 'missing-scopes' });

      render(<Header />);
      fireEvent.click(screen.getByTestId('logo'));

      expect(sessionStorage.getItem('social-migration:signed-out')).toBe(JSON.stringify({ reason: 'missing-scopes' }));
    });
  });

  describe('Path Configuration', () => {
    it('displays correct step for human path', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.HUMAN);

      render(<Header />);

      const onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '1');
      expect(screen.getByTestId('logo')).toBeInTheDocument();
    });

    it('displays correct step for profile path', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);

      render(<Header />);

      const onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '3');
      expect(screen.getByTestId('logo')).toBeInTheDocument();
    });

    it('displays correct step for tags path', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.TAGS);

      render(<Header />);

      const onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '4');
      expect(screen.getByTestId('logo')).toBeInTheDocument();
    });

    it('keeps the follow path on the Experience step', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.FOLLOW);

      render(<Header />);

      const onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '4');
      expect(screen.getByTestId('logo')).toBeInTheDocument();
    });
  });

  describe('HeaderTitle Display Logic', () => {
    it('does not render HeaderTitle for unauthenticated users on public routes', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      // No title should be shown on public routes (like /, /profile/[pubky], /post/[x]/[y])
      // This matches Pubky-app behavior where header shows just Logo + Join button
      expect(screen.queryByTestId('header-title')).not.toBeInTheDocument();
    });

    it('renders HeaderTitle for unauthenticated users on logout route', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(AUTH_ROUTES.LOGOUT);

      render(<Header />);

      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Signed out');
    });

    it('renders the "Sign in" HeaderTitle for unauthenticated users on the sign-in route', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(AUTH_ROUTES.SIGN_IN);

      render(<Header />);

      expect(screen.getByTestId('header-title')).toHaveTextContent('Sign in');
    });

    it('renders HeaderTitle when on the profile step even if signed in', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);

      render(<Header />);

      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Profile');
    });

    it('renders HeaderTitle when on the tags step even if signed in', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.TAGS);

      render(<Header />);

      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Experience');
    });

    it('does not render HeaderTitle when signed in outside onboarding', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      expect(screen.queryByTestId('header-title')).not.toBeInTheDocument();
    });

    it('renders HeaderTitle on every onboarding step regardless of authentication state', () => {
      const onboardingPaths = Object.values(ONBOARDING_ROUTES);

      [null, 'test-pubky-123'].forEach((pubky) => {
        onboardingPaths.forEach((path) => {
          mockCurrentUserPubky = pubky;
          mockUsePathname.mockReturnValue(path);

          const { rerender } = render(<Header />);

          expect(screen.getByTestId('header-title')).toBeInTheDocument();

          rerender(<></>); // Clear for next iteration
        });
      });
    });

    it('renders HeaderTitle with correct title for each onboarding step', () => {
      const testCases = [
        { path: ONBOARDING_ROUTES.HUMAN, expectedTitle: 'Create account' },
        { path: ONBOARDING_ROUTES.INSTALL, expectedTitle: 'Identity keys' },
        { path: ONBOARDING_ROUTES.SCAN, expectedTitle: 'Identity keys' },
        { path: ONBOARDING_ROUTES.PROFILE, expectedTitle: 'Profile' },
        { path: ONBOARDING_ROUTES.TAGS, expectedTitle: 'Experience' },
        { path: ONBOARDING_ROUTES.FOLLOW, expectedTitle: 'Experience' },
        { path: AUTH_ROUTES.LOGOUT, expectedTitle: 'Signed out' },
      ];

      testCases.forEach(({ path, expectedTitle }) => {
        mockUsePathname.mockReturnValue(path);
        mockCurrentUserPubky = null;

        const { rerender } = render(<Header />);

        expect(screen.getByTestId('header-title')).toHaveTextContent(expectedTitle);

        rerender(<></>); // Clear for next iteration
      });
    });
  });

  describe('Post-auth Onboarding Steps (Profile, Tags) Specific Logic', () => {
    it('renders logo with noLink=true on the profile, tags and follow steps', () => {
      const postAuthPaths = [ONBOARDING_ROUTES.PROFILE, ONBOARDING_ROUTES.TAGS, ONBOARDING_ROUTES.FOLLOW];

      postAuthPaths.forEach((path) => {
        mockUsePathname.mockReturnValue(path);

        const { rerender } = render(<Header />);

        const logo = screen.getByTestId('logo');
        expect(logo).toHaveAttribute('data-no-link', 'true');

        rerender(<></>); // Clear for next iteration
      });
    });

    it('renders logo with noLink=false on all other steps', () => {
      const nonPostAuthPaths = [
        ONBOARDING_ROUTES.INSTALL,
        ONBOARDING_ROUTES.SCAN,
        ONBOARDING_ROUTES.HUMAN,
        ROOT_ROUTES,
        AUTH_ROUTES.LOGOUT,
      ];

      nonPostAuthPaths.forEach((path) => {
        mockUsePathname.mockReturnValue(path);

        const { rerender } = render(<Header />);

        const logo = screen.getByTestId('logo');
        expect(logo).toHaveAttribute('data-no-link', 'false');

        rerender(<></>); // Clear for next iteration
      });
    });

    it('shows HeaderTitle on the profile step regardless of authentication state', () => {
      // Test with authenticated user
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);

      const { rerender } = render(<Header />);

      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Profile');

      // Test with unauthenticated user
      mockCurrentUserPubky = null;
      rerender(<Header />);

      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Profile');
    });
  });

  describe('Public Route Behavior', () => {
    it('renders explore navigation when unauthenticated on another user profile', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue('/profile/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy');

      render(<Header />);

      expect(screen.getByTestId('header-explore-navigation-buttons')).toBeInTheDocument();
      expect(screen.queryByTestId('header-home')).not.toBeInTheDocument();
      expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
    });

    it('renders explore navigation when unauthenticated on a post page', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue('/post/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy/0034BBBDFK83G');

      render(<Header />);

      expect(screen.getByTestId('header-explore-navigation-buttons')).toBeInTheDocument();
    });

    it('renders explore navigation when unauthenticated on the collections overview', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(false);
      mockIsCoreExploreRoute.mockReturnValue(true);
      mockUsePathname.mockReturnValue('/collections');

      render(<Header />);

      expect(screen.getByTestId('header-explore-navigation-buttons')).toBeInTheDocument();
    });

    it('renders explore navigation when unauthenticated on a single collection page', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue(
        '/collections/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy/0034BBBDFK83G',
      );

      render(<Header />);

      expect(screen.getByTestId('header-explore-navigation-buttons')).toBeInTheDocument();
    });

    it('renders HeaderHome when unauthenticated on non-public route', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(false);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      render(<Header />);

      expect(screen.getByTestId('header-home')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    });

    it('does not enable the landing join button on non-landing HeaderHome routes', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(false);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue(AUTH_ROUTES.SIGN_IN);

      render(<Header />);

      expect(screen.getByTestId('header-home')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    });

    it('renders explore navigation when unauthenticated on a core explore route', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(false);
      mockIsCoreExploreRoute.mockReturnValue(true);
      mockUsePathname.mockReturnValue(HOME_ROUTES.HOME);

      render(<Header />);

      expect(screen.getByTestId('header-explore-navigation-buttons')).toBeInTheDocument();
      expect(screen.queryByTestId('header-home')).not.toBeInTheDocument();
      expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
    });

    it('renders HeaderSignIn when authenticated regardless of public route', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(true);

      render(<Header />);

      expect(screen.getByTestId('header-sign-in')).toBeInTheDocument();
      expect(screen.queryByTestId('header-home')).not.toBeInTheDocument();
    });

    it('hides header on mobile when signed in on a post page', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue('/post/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy/0034BBBDFK83G');

      render(<Header />);

      const headerContainer = screen.getByTestId('header-container');
      expect(headerContainer).toHaveAttribute('data-class-name', 'hidden lg:block');
      expect(screen.getByTestId('header-sign-in')).toBeInTheDocument();
      expect(screen.getByTestId('search-input')).toBeInTheDocument();
    });

    it('hides header on mobile when signed in on another user profile page', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockIsPublicRoute.mockReturnValue(true);
      mockIsCoreExploreRoute.mockReturnValue(false);
      mockUsePathname.mockReturnValue('/profile/o1gg96ewuojmopcjbz8895478wdtxtzzber7aezq6ror5a91j7dy');

      render(<Header />);

      const headerContainer = screen.getByTestId('header-container');
      expect(headerContainer).toHaveAttribute('data-class-name', 'hidden lg:block');
      expect(screen.getByTestId('header-sign-in')).toBeInTheDocument();
      expect(screen.getByTestId('search-input')).toBeInTheDocument();
    });

    it.each([LEGAL_ROUTES.TERMS_OF_USE, LEGAL_ROUTES.PRIVACY_POLICY, ACCOUNT_DELETION_ROUTES.DELETE_ACCOUNT])(
      'renders HeaderHome for a signed-out visitor on %s',
      (pathname) => {
        mockCurrentUserPubky = null;
        mockIsPublicRoute.mockReturnValue(false);
        mockIsCoreExploreRoute.mockReturnValue(false);
        mockUsePathname.mockReturnValue(pathname);

        render(<Header />);

        expect(screen.getByTestId('header-home')).toBeInTheDocument();
        expect(screen.getByTestId('header-container')).not.toHaveAttribute('data-class-name', 'hidden lg:block');
      },
    );

    it.each([LEGAL_ROUTES.TERMS_OF_USE, LEGAL_ROUTES.PRIVACY_POLICY, ACCOUNT_DELETION_ROUTES.DELETE_ACCOUNT])(
      'shows only the logo, on every viewport, when signed in on %s, which renders outside the app shell',
      (pathname) => {
        mockCurrentUserPubky = 'test-pubky-123';
        mockIsPublicRoute.mockReturnValue(false);
        mockIsCoreExploreRoute.mockReturnValue(false);
        mockUsePathname.mockReturnValue(pathname);

        render(<Header />);

        expect(screen.getByTestId('logo')).toBeInTheDocument();
        expect(screen.queryByTestId('header-sign-in')).not.toBeInTheDocument();
        expect(screen.queryByTestId('header-home')).not.toBeInTheDocument();
        expect(screen.getByTestId('header-container')).not.toHaveAttribute('data-class-name');
      },
    );

    it.each([LEGAL_ROUTES.TERMS_OF_USE, LEGAL_ROUTES.PRIVACY_POLICY, ACCOUNT_DELETION_ROUTES.DELETE_ACCOUNT])(
      'server-renders only the logo on %s, before the auth store is known',
      (pathname) => {
        mockCurrentUserPubky = null;
        mockUsePathname.mockReturnValue(pathname);

        const html = renderToString(<Header />);

        expect(html).toContain('data-testid="logo"');
        expect(html).not.toContain('data-testid="header-home"');
      },
    );

    it('prioritizes onboarding header over public route state', () => {
      mockCurrentUserPubky = null;
      mockIsPublicRoute.mockReturnValue(true);
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

      render(<Header />);

      expect(screen.getByTestId('onboarding-header')).toBeInTheDocument();
    });
  });

  describe('State Updates', () => {
    it('updates authentication state when isAuthenticated changes', () => {
      mockCurrentUserPubky = null;
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      const { rerender } = render(<Header />);

      expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();

      // Change authentication state
      mockCurrentUserPubky = 'test-pubky-123';
      rerender(<Header />);

      expect(screen.getByTestId('search-input')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
    });

    it('updates path configuration when pathname changes', () => {
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.INSTALL);

      const { rerender } = render(<Header />);

      let onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '2');

      // Change pathname
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);
      rerender(<Header />);

      onboardingHeader = screen.getByTestId('onboarding-header');
      expect(onboardingHeader).toHaveAttribute('data-step', '3');
    });

    it('updates HeaderTitle visibility when authentication state changes on configured routes', () => {
      // Use logout route which has a title configured
      mockUsePathname.mockReturnValue(AUTH_ROUTES.LOGOUT);
      mockCurrentUserPubky = null;

      const { rerender } = render(<Header />);

      // Should show HeaderTitle when not authenticated on configured route
      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Signed out');

      // Change to authenticated
      mockCurrentUserPubky = 'test-pubky-123';
      rerender(<Header />);

      // Should hide HeaderTitle when authenticated outside onboarding
      expect(screen.queryByTestId('header-title')).not.toBeInTheDocument();
    });

    it('updates HeaderTitle visibility when moving into onboarding while authenticated', () => {
      mockCurrentUserPubky = 'test-pubky-123';
      mockUsePathname.mockReturnValue(ROOT_ROUTES);

      const { rerender } = render(<Header />);

      // Should not show HeaderTitle when authenticated outside onboarding
      expect(screen.queryByTestId('header-title')).not.toBeInTheDocument();

      // Move to the profile step
      mockUsePathname.mockReturnValue(ONBOARDING_ROUTES.PROFILE);
      rerender(<Header />);

      // Should show HeaderTitle on an onboarding step, even if authenticated
      expect(screen.getByTestId('header-title')).toBeInTheDocument();
      expect(screen.getByTestId('header-title')).toHaveTextContent('Profile');
    });
  });
});
