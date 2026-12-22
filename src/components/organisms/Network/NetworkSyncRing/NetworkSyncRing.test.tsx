import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SyncKind } from '../network.sync';
import { NetworkSyncRing } from './NetworkSyncRing';

const arc = () => screen.getByTestId('network-sync-ring').querySelectorAll('circle')[1];

describe('NetworkSyncRing', () => {
  it('draws the work done as the arc while syncing, lime', () => {
    render(<NetworkSyncRing kind="syncing" percent={44} />);
    expect(screen.getByTestId('network-sync-ring')).toHaveClass('text-brand');
    expect(arc()).toHaveAttribute('stroke-dasharray', '44 100');
    expect(arc()).toHaveAttribute('pathLength', '100');
  });

  it.each<[SyncKind, string, string]>([
    ['synced', '48 0', 'text-muted-foreground'],
    ['delayed', '31 48', 'text-warning'],
    ['stale', '3.97 3.97', 'text-warning'],
  ])('draws the %s ring as a fixed pattern, never a progress', (kind, dashes, colour) => {
    render(<NetworkSyncRing kind={kind} percent={null} />);
    expect(screen.getByTestId('network-sync-ring')).toHaveClass(colour);
    expect(screen.getByTestId('network-sync-ring')).not.toHaveAttribute('data-percent');
    expect(arc()).toHaveAttribute('stroke-dasharray', dashes);
  });

  it('cuts the stale ring’s dashes square', () => {
    render(<NetworkSyncRing kind="stale" percent={null} />);
    expect(arc()).toHaveAttribute('stroke-linecap', 'butt');
  });

  it('shows a warning sign once the account’s homeserver changed', () => {
    render(<NetworkSyncRing kind="changed" percent={null} />);
    expect(screen.getByTestId('network-sync-ring').tagName.toLowerCase()).toBe('svg');
    expect(screen.getByTestId('network-sync-ring')).toHaveClass('text-warning');
    expect(screen.getByTestId('network-sync-ring').querySelector('circle')).toBeNull();
  });
});
