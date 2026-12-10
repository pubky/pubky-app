import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@/molecules/Toaster/toast';
import { useCopyToClipboard } from './useCopyToClipboard';

const { mockCopyToClipboard } = vi.hoisted(() => ({
  mockCopyToClipboard: vi.fn(),
}));

vi.mock('@/libs/utils/utils', async () => {
  const actual = await vi.importActual<typeof import('@/libs/utils/utils')>('@/libs/utils/utils');
  return {
    ...actual,
    copyToClipboard: mockCopyToClipboard,
  };
});

vi.mock('@/molecules/Toaster/toast');
vi.mock('@/atoms/Button/Button', () => ({
  Button: ({
    children,
    onClick,
    ...props
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    [key: string]: unknown;
  }) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));

describe('useCopyToClipboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCopyToClipboard.mockResolvedValue(undefined);
    vi.mocked(toast).mockReturnValue({ dismiss: vi.fn() });
  });

  it('should return a copyToClipboard function', () => {
    const { result } = renderHook(() => useCopyToClipboard());

    expect(result.current.copyToClipboard).toBeDefined();
    expect(typeof result.current.copyToClipboard).toBe('function');
  });

  it('should accept options and return them in the hook', () => {
    const options = {
      successTitle: 'Custom success',
      errorDescription: 'Custom error',
      onSuccess: vi.fn(),
      onError: vi.fn(),
    };

    const { result } = renderHook(() => useCopyToClipboard(options));

    expect(result.current.copyToClipboard).toBeDefined();
    expect(typeof result.current.copyToClipboard).toBe('function');
  });

  it('should use default options when none provided', () => {
    const { result } = renderHook(() => useCopyToClipboard());

    expect(result.current.copyToClipboard).toBeDefined();
    expect(typeof result.current.copyToClipboard).toBe('function');
  });

  it('should memoize the copyToClipboard function based on dependencies', () => {
    const { result, rerender } = renderHook(({ options }) => useCopyToClipboard(options), {
      initialProps: { options: { successTitle: 'Title 1' } },
    });

    const firstFunction = result.current.copyToClipboard;

    // Rerender with same options
    rerender({ options: { successTitle: 'Title 1' } });
    expect(result.current.copyToClipboard).toBe(firstFunction);

    // Rerender with different options
    rerender({ options: { successTitle: 'Title 2' } });
    expect(result.current.copyToClipboard).not.toBe(firstFunction);
  });

  it('should handle different option combinations', () => {
    const { result: result1 } = renderHook(() => useCopyToClipboard({ successTitle: 'Success' }));
    const { result: result2 } = renderHook(() => useCopyToClipboard({ errorDescription: 'Error' }));
    const { result: result3 } = renderHook(() => useCopyToClipboard({ onSuccess: vi.fn() }));
    const { result: result4 } = renderHook(() => useCopyToClipboard({ onError: vi.fn() }));

    expect(result1.current.copyToClipboard).toBeDefined();
    expect(result2.current.copyToClipboard).toBeDefined();
    expect(result3.current.copyToClipboard).toBeDefined();
    expect(result4.current.copyToClipboard).toBeDefined();
  });

  it('should handle empty options object', () => {
    const { result } = renderHook(() => useCopyToClipboard({}));

    expect(result.current.copyToClipboard).toBeDefined();
    expect(typeof result.current.copyToClipboard).toBe('function');
  });

  it('should handle undefined options', () => {
    const { result } = renderHook(() => useCopyToClipboard(undefined));

    expect(result.current.copyToClipboard).toBeDefined();
    expect(typeof result.current.copyToClipboard).toBe('function');
  });

  // Note: The hook is designed to work with valid options or undefined.
  // Passing null would cause a destructuring error, which is expected behavior.

  it('should return the same function reference when options do not change', () => {
    const options = { successTitle: 'Test' };
    const { result, rerender } = renderHook(() => useCopyToClipboard(options));

    const firstFunction = result.current.copyToClipboard;

    // Rerender with same options object
    rerender();
    expect(result.current.copyToClipboard).toBe(firstFunction);
  });

  it('should return different function reference when options change', () => {
    const { result, rerender } = renderHook(({ successTitle }) => useCopyToClipboard({ successTitle }), {
      initialProps: { successTitle: 'Title 1' },
    });

    const firstFunction = result.current.copyToClipboard;

    // Rerender with different options
    rerender({ successTitle: 'Title 2' });
    expect(result.current.copyToClipboard).not.toBe(firstFunction);
  });

  it('uses a neutral confirmation when copying text with the default options', async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    await expect(result.current.copyToClipboard('test text')).resolves.toBe(true);
    expect(mockCopyToClipboard).toHaveBeenCalledWith({ text: 'test text' });
    expect(toast).toHaveBeenCalledWith({ variant: 'info', title: 'Copied to clipboard', dismissButton: true });
  });

  it('shows the complete public key that was written to the clipboard', async () => {
    const pubky = 'pubky' + 'y'.repeat(52);
    const { result } = renderHook(() => useCopyToClipboard({ kind: 'pubky' }));

    await expect(result.current.copyToClipboard(pubky)).resolves.toBe(true);

    expect(mockCopyToClipboard).toHaveBeenCalledWith({ text: pubky });
    expect(toast).toHaveBeenCalledWith({ title: 'Pubky copied to clipboard', description: pubky });
  });

  it('keeps the copied value out of ordinary copy confirmations', async () => {
    const { result } = renderHook(() => useCopyToClipboard({ successTitle: 'Link copied to clipboard' }));
    await result.current.copyToClipboard('https://example.com');

    expect(toast).toHaveBeenCalledWith({
      variant: 'info',
      title: 'Link copied to clipboard',
      dismissButton: true,
    });
  });

  it('should resolve to false when copying fails', async () => {
    const error = new Error('clipboard failed');
    mockCopyToClipboard.mockRejectedValueOnce(error);

    const { result } = renderHook(() => useCopyToClipboard());

    await expect(result.current.copyToClipboard('test text')).resolves.toBe(false);
    expect(vi.mocked(toast)).toHaveBeenCalledWith({
      variant: 'error',
      description: 'Could not copy to clipboard',
    });
  });
});
