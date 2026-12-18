import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '@/database/franky/franky.helpers';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import type { Pubky } from '@/models/models.types';
import { nexusHealth } from '@/services/nexus/nexus.health';
import { ReadSourceService } from '@/services/read-source/read-source';
import { NetworkReadSource } from './NetworkReadSource';

const ALICE = 'alice-pubky' as Pubky;

function useBuild(sources: string) {
  process.env.PUBKY_RUNTIME_INDEXER_SOURCES = sources;
  resetRuntimeConfigForTests();
}

const useNexusSwitch = () => screen.getByRole('switch', { name: 'Use the Pubky indexer' });
const failoverSwitch = () =>
  screen.queryByRole('switch', { name: 'Switch to P2P when the Pubky indexer is not answering' });
const state = () => screen.getByTestId('network-read-source-state').textContent;

/** Clicks a switch and waits for the read source switch it starts, which the page hears of once it is done. */
const flip = async (element: HTMLElement) => {
  fireEvent.click(element);
  await act(() => ReadSourceService.settled());
};

describe('NetworkReadSource', () => {
  beforeEach(async () => {
    localStorage.clear();
    ReadSourceService.reset();
    nexusHealth.reset();
    await resetDatabase();
    ReadSourceService.setOwner(ALICE);
  });

  afterEach(async () => {
    await ReadSourceService.settled();
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
    nexusHealth.reset();
    ReadSourceService.reset();
    localStorage.clear();
  });

  it('reads from the Pubky indexer by default, and its switch off keeps the app to this device', async () => {
    render(<NetworkReadSource />);

    expect(state()).toBe('The app reads from the Pubky indexer.');
    expect(useNexusSwitch()).toBeChecked();
    expect(screen.getByText(/Building it takes a few minutes and uses data/)).toBeInTheDocument();

    await flip(useNexusSwitch());

    expect(ReadSourceService.choice().useNexus).toBe(false);
    expect(ReadSourceService.sources()).toEqual(['local']);
    expect(useNexusSwitch()).not.toBeChecked();
    expect(state()).toBe('The app reads only from the local index on this device.');
  });

  it('says another writer keeps the index while the app reads from it, and nothing of it while Nexus reads', async () => {
    ReadSourceService.setKeptElsewhere(ALICE, true);
    render(<NetworkReadSource />);
    const kept = () => screen.queryByTestId('network-read-source-kept');
    expect(kept()).toBeNull();

    await flip(useNexusSwitch());

    expect(kept()).toHaveTextContent('Your always-on indexer keeps your local index');
    act(() => ReadSourceService.setKeptElsewhere(ALICE, false));
    expect(kept()).toBeNull();
  });

  it('keeps the failover answer changeable here, and says when the app reads locally because of it', async () => {
    render(<NetworkReadSource />);
    expect(failoverSwitch()).not.toBeChecked();

    act(() => nexusHealth.adopt(false));
    await flip(failoverSwitch()!);

    expect(ReadSourceService.choice().failover).toBe('accepted');
    expect(failoverSwitch()).toBeChecked();
    expect(state()).toBe(
      'The Pubky indexer is not answering, so the app reads from the local index on this device until it is back.',
    );

    await flip(failoverSwitch()!);
    expect(ReadSourceService.choice().failover).toBe('declined');
    expect(state()).toBe('The app reads from the Pubky indexer.');
  });

  it('holds the failover answer while the Pubky indexer is off, since nothing fails over then', async () => {
    render(<NetworkReadSource />);
    await flip(useNexusSwitch());

    expect(failoverSwitch()).toBeDisabled();
  });

  it('documents a local first build as such, with no failover to answer', () => {
    useBuild('local,nexus');
    render(<NetworkReadSource />);

    expect(state()).toBe(
      'The app reads from the local index on this device first, and asks the Pubky indexer for what it cannot answer.',
    );
    expect(useNexusSwitch()).toBeChecked();
    expect(failoverSwitch()).toBeNull();
  });

  it('offers no switch in a build with one source', () => {
    useBuild('nexus');
    render(<NetworkReadSource />);

    expect(state()).toBe('The app reads from the Pubky indexer.');
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
