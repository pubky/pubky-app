import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientErrorCode } from '@/libs/error/error.codes';
import { Err } from '@/libs/error/error.factories';
import { ErrorService } from '@/libs/error/error.types';
import { WebPushSettings } from './WebPushSettings';

const mocks = vi.hoisted(() => ({
  getWebPushStatus: vi.fn(),
  subscribeToWebPush: vi.fn(),
  unsubscribeFromWebPush: vi.fn(),
  sendTestWebPush: vi.fn(),
  isIosDevice: vi.fn(() => false),
  isStandaloneDisplayMode: vi.fn(() => false),
  toast: vi.fn(),
}));

vi.mock('@/libs/push/push.client', () => ({
  getWebPushStatus: mocks.getWebPushStatus,
  subscribeToWebPush: mocks.subscribeToWebPush,
  unsubscribeFromWebPush: mocks.unsubscribeFromWebPush,
  sendTestWebPush: mocks.sendTestWebPush,
}));

vi.mock('@/libs/pwa/platform', () => ({
  isIosDevice: mocks.isIosDevice,
  isStandaloneDisplayMode: mocks.isStandaloneDisplayMode,
}));

vi.mock('@/molecules/Toaster/toast', () => ({
  toast: mocks.toast,
}));

const SAMPLE_ENDPOINT = 'https://fcm.googleapis.com/fcm/send/ui-test-token';

describe('WebPushSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isIosDevice.mockReturnValue(false);
    mocks.isStandaloneDisplayMode.mockReturnValue(false);
  });

  it('shows a clear fallback message when Web Push is unsupported', async () => {
    mocks.getWebPushStatus.mockResolvedValue({
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    });

    render(<WebPushSettings />);

    expect(await screen.findByText(/This browser does not support Web Push notifications/i)).toBeInTheDocument();
  });

  it('shows the iOS Home Screen hint when unsupported on iOS Safari outside standalone mode', async () => {
    mocks.isIosDevice.mockReturnValue(true);
    mocks.isStandaloneDisplayMode.mockReturnValue(false);
    mocks.getWebPushStatus.mockResolvedValue({
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    });

    render(<WebPushSettings />);

    expect(
      await screen.findByText(/Web Push on iOS Safari requires adding Pubky to your Home Screen/i),
    ).toBeInTheDocument();
  });

  it('enables push notifications and displays test controls once subscribed', async () => {
    mocks.getWebPushStatus
      .mockResolvedValueOnce({
        supported: true,
        permission: 'default',
        subscribed: false,
        endpoint: null,
      })
      .mockResolvedValueOnce({
        supported: true,
        permission: 'granted',
        subscribed: true,
        endpoint: SAMPLE_ENDPOINT,
      });
    mocks.subscribeToWebPush.mockResolvedValue({ status: 'subscribed', endpoint: SAMPLE_ENDPOINT });

    render(<WebPushSettings />);

    const enableButton = await screen.findByRole('button', { name: 'Enable push notifications' });
    expect(screen.getByTestId('web-push-permission-badge')).toHaveTextContent('Not requested');
    expect(screen.getByTestId('web-push-subscription-badge')).toHaveTextContent('Not subscribed');

    fireEvent.click(enableButton);

    await waitFor(() => {
      expect(mocks.subscribeToWebPush).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('button', { name: 'Disable push notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send test notification' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send in 5s (close tab to test)' })).toBeInTheDocument();
    expect(mocks.toast).toHaveBeenCalledWith({ title: 'Browser push notifications enabled' });
  });

  it('triggers immediate and 5-second delayed test notifications when subscribed', async () => {
    mocks.getWebPushStatus.mockResolvedValue({
      supported: true,
      permission: 'granted',
      subscribed: true,
      endpoint: SAMPLE_ENDPOINT,
    });
    mocks.sendTestWebPush
      .mockResolvedValueOnce({ scheduled: false, delaySeconds: 0, targets: 1, sent: 1, failed: 0 })
      .mockResolvedValueOnce({ scheduled: true, delaySeconds: 5, targets: 1 });

    render(<WebPushSettings />);

    const immediateButton = await screen.findByRole('button', { name: 'Send test notification' });
    fireEvent.click(immediateButton);

    await waitFor(() => {
      expect(mocks.sendTestWebPush).toHaveBeenCalledWith({
        endpoint: SAMPLE_ENDPOINT,
        delaySeconds: 0,
        url: '/settings/notifications',
      });
    });
    expect(mocks.toast).toHaveBeenCalledWith({ title: 'Test push notification sent' });

    const delayedButton = screen.getByRole('button', { name: 'Send in 5s (close tab to test)' });
    fireEvent.click(delayedButton);

    await waitFor(() => {
      expect(mocks.sendTestWebPush).toHaveBeenCalledWith({
        endpoint: SAMPLE_ENDPOINT,
        delaySeconds: 5,
        url: '/settings/notifications',
      });
    });
    expect(mocks.toast).toHaveBeenCalledWith({
      variant: 'info',
      description: 'Test notification scheduled for 5 seconds — close this tab now to test.',
    });
  });

  it('warns when the server no longer holds the local in-memory subscription', async () => {
    mocks.getWebPushStatus.mockResolvedValue({
      supported: true,
      permission: 'granted',
      subscribed: true,
      endpoint: SAMPLE_ENDPOINT,
    });
    mocks.sendTestWebPush.mockRejectedValueOnce(
      Err.client(ClientErrorCode.NOT_FOUND, 'Not found', {
        service: ErrorService.NextJsServer,
        operation: 'push.sendTest',
        context: { statusCode: 404 },
      }),
    );

    render(<WebPushSettings />);

    fireEvent.click(await screen.findByRole('button', { name: 'Send test notification' }));

    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith({
        variant: 'warning',
        description: 'Subscription not found on this server. Disable and re-enable push notifications.',
      });
    });
  });

  it('disables push notifications cleanly', async () => {
    mocks.getWebPushStatus
      .mockResolvedValueOnce({
        supported: true,
        permission: 'granted',
        subscribed: true,
        endpoint: SAMPLE_ENDPOINT,
      })
      .mockResolvedValueOnce({
        supported: true,
        permission: 'granted',
        subscribed: false,
        endpoint: null,
      });
    mocks.unsubscribeFromWebPush.mockResolvedValue({ unsubscribed: true, endpoint: SAMPLE_ENDPOINT });

    render(<WebPushSettings />);

    fireEvent.click(await screen.findByRole('button', { name: 'Disable push notifications' }));

    await waitFor(() => {
      expect(mocks.unsubscribeFromWebPush).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('button', { name: 'Enable push notifications' })).toBeInTheDocument();
    expect(mocks.toast).toHaveBeenCalledWith({ title: 'Browser push notifications disabled' });
  });

  it('disables the enable button and shows guidance when browser permission is blocked', async () => {
    mocks.getWebPushStatus.mockResolvedValue({
      supported: true,
      permission: 'denied',
      subscribed: false,
      endpoint: null,
    });

    render(<WebPushSettings />);

    const enableButton = await screen.findByRole('button', { name: 'Enable push notifications' });
    expect(enableButton).toBeDisabled();
    expect(screen.getByTestId('web-push-permission-badge')).toHaveTextContent('Blocked');
    expect(screen.getByText(/Notifications are blocked for this site/i)).toBeInTheDocument();
  });
});
