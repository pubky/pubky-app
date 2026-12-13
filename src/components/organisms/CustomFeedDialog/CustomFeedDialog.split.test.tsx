import { describe, expect, it, vi } from 'vitest';

// The feed dialog is in every feed page's first load (its trigger sits in the feed navigation); the
// External resources filter panel is not: what the dialog shares with it lives outside the panel's modules.
const loads = vi.hoisted(() => ({ panel: 0 }));
vi.mock('@/organisms/SearchResources/SearchResourceFilters', () => {
  loads.panel += 1;
  return {};
});
vi.mock('@/organisms/SearchResources/SearchResourceKindFilters', () => {
  loads.panel += 1;
  return {};
});

describe('CustomFeedDialog code split', () => {
  it('brings none of the filter panel’s code with the dialog or its rows', async () => {
    const { CustomFeedDialog } = await import('./CustomFeedDialog');
    const { getFeedResourceFilterRows } = await import('./CustomFeedDialog.utils');

    expect(CustomFeedDialog).toBeTypeOf('function');
    expect(getFeedResourceFilterRows).toBeTypeOf('function');
    expect(loads.panel).toBe(0);
  });
});
