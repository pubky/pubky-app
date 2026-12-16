import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { NetworkSettings } from './NetworkSettings';

vi.mock('@/hooks/useReadSources/useReadSources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useReadSources/useReadSources')>()),
  useReadsLocalIndex: vi.fn(() => false),
}));
vi.mock('../NetworkStats/NetworkStats', () => ({ NetworkStats: () => <div data-testid="network-stats" /> }));

describe('NetworkSettings', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
  });

  it('offers the read source while the Pubky indexer reads, and no stats of an index that does not run', () => {
    render(<NetworkSettings />);

    expect(screen.getByRole('switch', { name: 'Use the Pubky indexer' })).toBeInTheDocument();
    expect(screen.queryByTestId('network-stats')).toBeNull();
  });

  it('shows the read source above the index’s stats while the index reads', () => {
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    render(<NetworkSettings />);

    const [source, stats] = [screen.getByTestId('network-read-source'), screen.getByTestId('network-stats')];
    expect(source.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows only the stats in a build whose one source is the local index', () => {
    process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local';
    resetRuntimeConfigForTests();
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    render(<NetworkSettings />);

    expect(screen.queryByTestId('network-read-source')).toBeNull();
    expect(screen.getByTestId('network-stats')).toBeInTheDocument();
  });
});
