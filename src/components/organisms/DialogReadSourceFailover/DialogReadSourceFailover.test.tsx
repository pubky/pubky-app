import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '@/database/franky/franky.helpers';
import type { Pubky } from '@/models/models.types';
import { nexusHealth } from '@/services/nexus/nexus.health';
import { ReadSourceService } from '@/services/read-source/read-source';
import { DialogReadSourceFailover } from './DialogReadSourceFailover';

const ALICE = 'alice-pubky' as Pubky;
const TITLE = 'The Pubky indexer is not answering';

describe('DialogReadSourceFailover', () => {
  beforeEach(async () => {
    localStorage.clear();
    ReadSourceService.reset();
    nexusHealth.reset();
    await resetDatabase();
    ReadSourceService.setOwner(ALICE);
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    nexusHealth.reset();
    ReadSourceService.reset();
    localStorage.clear();
  });

  it('asks nothing while the Pubky indexer answers', () => {
    render(<DialogReadSourceFailover />);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('asks once the Pubky indexer stops answering, saying what reading locally costs', () => {
    render(<DialogReadSourceFailover />);
    act(() => nexusHealth.adopt(false));

    expect(screen.getByRole('dialog', { name: TITLE })).toBeInTheDocument();
    expect(
      screen.getByText(/Switch to P2P and read your feed from a local index on this device\?/),
    ).toBeInTheDocument();
    expect(screen.getByText(/takes a few minutes and uses data/)).toBeInTheDocument();
  });

  it('says reading locally only loads files when another writer is known to keep the account’s index', () => {
    ReadSourceService.setKeptElsewhere(ALICE, true);
    render(<DialogReadSourceFailover />);
    act(() => nexusHealth.adopt(false));

    expect(screen.getByRole('dialog', { name: TITLE })).toBeInTheDocument();
    expect(screen.getByText(/Your always-on indexer keeps it, so this device only loads it./)).toBeInTheDocument();
    expect(screen.queryByText(/takes a few minutes and uses data/)).toBeNull();
  });

  it('reads from this device once accepted, and asks no more', async () => {
    render(<DialogReadSourceFailover />);
    act(() => nexusHealth.adopt(false));

    fireEvent.click(screen.getByRole('button', { name: 'Switch to P2P' }));
    // The switch is heard once the cache let go of what the Pubky indexer answered.
    await act(() => ReadSourceService.settled());

    expect(ReadSourceService.choice().failover).toBe('accepted');
    expect(ReadSourceService.sources()).toEqual(['local']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps reading the Pubky indexer once declined, and asks no more', () => {
    render(<DialogReadSourceFailover />);
    act(() => nexusHealth.adopt(false));

    fireEvent.click(screen.getByRole('button', { name: 'Keep waiting' }));

    expect(ReadSourceService.choice().failover).toBe('declined');
    expect(ReadSourceService.sources()).toEqual(['nexus']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes a dismissal as declining, which Settings can change later', () => {
    render(<DialogReadSourceFailover />);
    act(() => nexusHealth.adopt(false));

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(ReadSourceService.choice().failover).toBe('declined');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
