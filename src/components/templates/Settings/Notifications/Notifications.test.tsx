import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Notifications } from './Notifications';

describe('Notifications', () => {
  it('renders notifications content', async () => {
    render(<Notifications />);
    expect(screen.getByText('Platform notifications')).toBeInTheDocument();
    expect(screen.getByText('Browser Push Notifications (PoC)')).toBeInTheDocument();
    expect(await screen.findByText(/This browser does not support Web Push notifications/i)).toBeInTheDocument();
  });

  it('renders all notification switches', async () => {
    render(<Notifications />);
    expect(screen.getByText('New follower')).toBeInTheDocument();
    expect(screen.getByText('New reply to your post')).toBeInTheDocument();
    expect(screen.getByText('Someone mentioned your profile')).toBeInTheDocument();
    expect(screen.getByText('New repost to your post')).toBeInTheDocument();
    expect(screen.getByText('New friend')).toBeInTheDocument();
    expect(await screen.findByText(/This browser does not support Web Push notifications/i)).toBeInTheDocument();
  });
});
