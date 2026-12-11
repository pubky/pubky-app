import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexerController } from '@/controllers/indexer/indexer';
import { NOOK_POLL_MS, NOOK_WAIT_MS } from '../useNook';
import { NetworkNook } from './NetworkNook';

vi.mock('@/controllers/indexer/indexer', () => ({
  IndexerController: { fetchNookWriter: vi.fn(), startNookEnrollment: vi.fn() },
}));
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr-code" data-value={value} />,
}));

const LINK = 'pubkyauth://signin_grant?secret=abc';
const writer = vi.mocked(IndexerController.fetchNookWriter);
const enroll = vi.mocked(IndexerController.startNookEnrollment);

const nookState = () => screen.getByTestId('network-nook').getAttribute('data-nook-state');
/** Lets the promises the section waits on settle, with the fake clock moved on by `ms`. */
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('NetworkNook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('shows the Nook on when the saved copy names a Nook writer', async () => {
    writer.mockResolvedValue('nook-main');
    render(<NetworkNook />);
    await settle();

    expect(nookState()).toBe('on');
    expect(screen.getByText(/nook-main keeps your saved copy/)).toBeTruthy();
    expect(enroll).not.toHaveBeenCalled();
  });

  it('offers a Nook when none keeps the saved copy, or the read fails', async () => {
    writer.mockRejectedValue(new Error('offline'));
    render(<NetworkNook />);
    await settle();

    expect(nookState()).toBe('off');
    expect(screen.getByTestId('network-nook-connect').textContent).toBe('Connect a Nook');
  });

  it('shows the link to approve, and turns on once the Nook folded the saved copy', async () => {
    writer.mockResolvedValue(null);
    enroll.mockResolvedValue({ status: 'ready', url: LINK });
    render(<NetworkNook />);
    await settle();

    fireEvent.click(screen.getByTestId('network-nook-connect'));
    await settle();
    expect(nookState()).toBe('approve');
    expect(screen.getByTestId('qr-code').getAttribute('data-value')).toBe(LINK);
    expect(screen.getByTestId('network-nook-link').getAttribute('href')).toBe(LINK);

    await settle(NOOK_POLL_MS);
    expect(nookState()).toBe('approve');

    writer.mockResolvedValue('nook-main');
    await settle(NOOK_POLL_MS);
    expect(nookState()).toBe('on');
  });

  it('reads the saved copy once at a time while it waits, however slow the read', async () => {
    writer.mockResolvedValue(null);
    enroll.mockResolvedValue({ status: 'ready', url: LINK });
    render(<NetworkNook />);
    await settle();
    fireEvent.click(screen.getByTestId('network-nook-connect'));
    await settle();

    let answer: (value: string | null) => void = () => {};
    writer.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await settle(NOOK_POLL_MS * 3);
    // The mount's read, then one poll still waiting on its answer
    expect(writer).toHaveBeenCalledTimes(2);

    answer('nook-main');
    await settle();
    expect(nookState()).toBe('on');
  });

  it('takes a link nobody approved in time as lapsed, and a tap on the code asks for a new one', async () => {
    writer.mockResolvedValue(null);
    enroll.mockResolvedValue({ status: 'ready', url: LINK });
    render(<NetworkNook />);
    await settle();
    fireEvent.click(screen.getByTestId('network-nook-connect'));
    await settle();

    await settle(NOOK_WAIT_MS);
    expect(nookState()).toBe('lapsed');
    expect(screen.queryByTestId('network-nook-link')).toBeNull();

    enroll.mockResolvedValue({ status: 'ready', url: `${LINK}2` });
    fireEvent.click(screen.getByRole('button', { name: 'Get a new Nook link' }));
    await settle();
    expect(nookState()).toBe('approve');
    expect(screen.getByTestId('network-nook-link').getAttribute('href')).toBe(`${LINK}2`);
  });

  it.each([
    ['busy', /too many people waiting/],
    ['unavailable', /did not answer/],
  ] as const)('says when the Nook is %s, and offers to try again', async (status, words) => {
    writer.mockResolvedValue(null);
    enroll.mockResolvedValue({ status });
    render(<NetworkNook />);
    await settle();

    fireEvent.click(screen.getByTestId('network-nook-connect'));
    await settle();

    expect(nookState()).toBe(status);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByTestId('network-nook-connect').textContent).toBe('Try again');
  });
});
