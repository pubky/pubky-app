import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NetworkEmpty } from './NetworkEmpty';

describe('NetworkEmpty', () => {
  it('says Home is built from follows and links to finding people', () => {
    render(<NetworkEmpty />);

    expect(screen.getByText('Nothing from your network yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find people' })).toHaveAttribute('href', '/search');
    expect(screen.getByRole('link', { name: 'Who to follow' })).toHaveAttribute('href', '/who-to-follow');
  });
});
