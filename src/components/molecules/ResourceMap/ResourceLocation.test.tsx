import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAP_DETAIL_ZOOM, MAP_PREVIEW_ZOOM } from '@/config/maps';
import { getLocationRowText, isLocationRow, ResourceLocation } from './ResourceLocation';
import { ResourceLocationProvider } from './ResourceLocationContext';
import type { ResourceMapProps } from './ResourceMap';

const mocks = vi.hoisted(() => ({ maps: [] as unknown[] }));

// The map itself is tested in ResourceMap.test: here, what the location hands it
vi.mock('./ResourceMap', () => ({
  ResourceMap: (props: ResourceMapProps) => {
    mocks.maps.push(props);
    return (
      <div data-testid="resource-map" aria-label={props.label}>
        {props.corner}
      </div>
    );
  },
}));

const POINT = { lat: 47.3708689, lon: 8.5418241 };
const CAFE = { point: POINT, label: 'Conditorei schober', address: 'Stegengasse, 8001 Zürich, Switzerland' };
const ADDRESS_ONLY = { point: null, label: 'Henrici', address: 'Niederdorfstrasse 1, 8001 Zürich' };

const lastMap = () => mocks.maps.at(-1) as ResourceMapProps;

describe('ResourceLocation', () => {
  beforeEach(() => {
    mocks.maps.length = 0;
  });

  it('draws a point as a small preview map named by its label, with Open in Maps on its corner', () => {
    render(<ResourceLocation id="cafe" destination={CAFE} />);

    const map = screen.getByTestId('resource-map');
    expect(map).toHaveAttribute('aria-label', 'Map of Conditorei schober');
    expect(lastMap()).toMatchObject({
      markers: [{ id: 'cafe', point: POINT, label: 'Conditorei schober' }],
      size: 'small',
      zoom: MAP_PREVIEW_ZOOM,
    });
    // A card's map is a preview: only a map to explore is told a mode
    expect(lastMap().mode).toBeUndefined();
    expect(within(map).getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();
    expect(screen.queryByTestId('resource-location-row')).toBeNull();
  });

  it('draws the larger, closer map on the resource page’s card', () => {
    render(<ResourceLocation id="cafe" destination={CAFE} size="large" />);

    expect(lastMap()).toMatchObject({ size: 'large', zoom: MAP_DETAIL_ZOOM });
  });

  it('names a point that has no label by its coordinates, on the map and on its pin', () => {
    render(<ResourceLocation id="spot" destination={{ point: POINT, label: null, address: null }} />);

    expect(screen.getByTestId('resource-map')).toHaveAttribute('aria-label', 'Map of 47.37087, 8.54182');
    expect(lastMap().markers).toEqual([{ id: 'spot', point: POINT, label: '47.37087, 8.54182' }]);
  });

  it('says an address without a point as one line ending in Open in Maps, with no map', () => {
    render(<ResourceLocation id="henrici" destination={ADDRESS_ONLY} />);

    const row = screen.getByTestId('resource-location-row');
    expect(row).toHaveTextContent('Niederdorfstrasse 1, 8001 Zürich');
    expect(within(row).getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();
    // Its presses are the row's own, not the card's
    expect(row).toHaveAttribute('data-resource-controls');
    expect(screen.queryByTestId('resource-map')).toBeNull();
    expect(mocks.maps).toHaveLength(0);
  });

  it('says a point as one line, with no map, where a map beside the card already shows it', () => {
    render(
      <ResourceLocationProvider variant="row">
        <ResourceLocation id="cafe" destination={CAFE} />
      </ResourceLocationProvider>,
    );

    const row = screen.getByTestId('resource-location-row');
    expect(row).toHaveTextContent('Stegengasse, 8001 Zürich, Switzerland');
    expect(within(row).getByRole('button', { name: 'Open in Maps' })).toBeInTheDocument();
    expect(mocks.maps).toHaveLength(0);
  });

  it('writes the coordinates on the line of a point that has no address', () => {
    render(
      <ResourceLocationProvider variant="row">
        <ResourceLocation id="spot" destination={{ point: POINT, label: 'A spot', address: null }} />
      </ResourceLocationProvider>,
    );

    expect(screen.getByTestId('resource-location-row')).toHaveTextContent('47.37087, 8.54182');
  });
});

describe('isLocationRow', () => {
  it('is a line where the card is told so, and for a destination with no point to draw', () => {
    expect(isLocationRow(CAFE, 'map')).toBe(false);
    expect(isLocationRow(CAFE, 'row')).toBe(true);
    expect(isLocationRow(ADDRESS_ONLY, 'map')).toBe(true);
    expect(isLocationRow(ADDRESS_ONLY, 'row')).toBe(true);
  });
});

describe('getLocationRowText', () => {
  it('is the address, else the coordinates, else nothing', () => {
    expect(getLocationRowText(CAFE)).toBe('Stegengasse, 8001 Zürich, Switzerland');
    expect(getLocationRowText({ point: POINT, label: 'A spot', address: null })).toBe('47.37087, 8.54182');
    expect(getLocationRowText({ point: null, label: 'A name', address: null })).toBeNull();
  });
});
