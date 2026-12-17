import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReadsLocalIndex } from '@/hooks/useReadSources/useReadSources';
import { resetRuntimeConfigForTests } from '@/libs/runtime-config/runtime-config';
import { NetworkSettings } from './NetworkSettings';

vi.mock('@/hooks/useReadSources/useReadSources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useReadSources/useReadSources')>()),
  useReadsLocalIndex: vi.fn(() => false),
}));
vi.mock('../NetworkSections/NetworkSections', () => ({
  NetworkSections: () => <div data-testid="network-sections" />,
}));

describe('NetworkSettings', () => {
  afterEach(() => {
    delete process.env.PUBKY_RUNTIME_INDEXER_SOURCES;
    resetRuntimeConfigForTests();
  });

  it('offers the read source while the Pubky indexer reads, and no details of an index that does not run', () => {
    render(<NetworkSettings />);

    expect(screen.getByRole('switch', { name: 'Use the Pubky indexer' })).toBeInTheDocument();
    expect(screen.queryByTestId('network-sections')).toBeNull();
  });

  it('shows the read source above the index’s details while the index reads', () => {
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    render(<NetworkSettings />);

    const [source, sections] = [screen.getByTestId('network-read-source'), screen.getByTestId('network-sections')];
    expect(source.compareDocumentPosition(sections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows only the details in a build whose one source is the local index', () => {
    process.env.PUBKY_RUNTIME_INDEXER_SOURCES = 'local';
    resetRuntimeConfigForTests();
    vi.mocked(useReadsLocalIndex).mockReturnValue(true);
    render(<NetworkSettings />);

    expect(screen.queryByTestId('network-read-source')).toBeNull();
    expect(screen.getByTestId('network-sections')).toBeInTheDocument();
  });
});
