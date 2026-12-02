import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LOCAL_INDEX_UNAVAILABLE_TEXT } from '@/config/nexus';
import { TimelineErrorState } from './TimelineErrorState';

describe('TimelineErrorState', () => {
  it('renders the error message', () => {
    render(<TimelineErrorState message="Network error" />);

    expect(screen.getByText('Error: Network error')).toBeInTheDocument();
  });

  it('states a read the local index cannot answer as a fact, not an error', () => {
    render(<TimelineErrorState message={LOCAL_INDEX_UNAVAILABLE_TEXT} />);

    expect(screen.getByTestId('local-index-unavailable')).toHaveTextContent(LOCAL_INDEX_UNAVAILABLE_TEXT);
    expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument();
  });
});
