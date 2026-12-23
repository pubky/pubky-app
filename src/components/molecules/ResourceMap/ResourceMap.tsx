'use client';

import { Fragment, type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, MapPinOff } from 'lucide-react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { Button } from '@/atoms/Button/Button';
import { Container } from '@/atoms/Container/Container';
import { Link } from '@/atoms/Link/Link';
import { Skeleton } from '@/atoms/Skeleton/Skeleton';
import { Typography } from '@/atoms/Typography/Typography';
import {
  MAP_ATTRIBUTION,
  MAP_CONTEXT_RESTORE_MS,
  MAP_FIT_MAX_ZOOM,
  MAP_FIT_PADDING_PX,
  MAP_PREVIEW_ZOOM,
  MAP_STYLE_URLS,
} from '@/config/maps';
import { useThemePreference } from '@/hooks/useThemePreference/useThemePreference';
import { useViewportObserver } from '@/hooks/useViewportObserver/useViewportObserver';
import { canDrawMap, loadMapLibrary, toPrivateMapRequest } from '@/libs/maps/maplibre';
import { cn } from '@/libs/utils/utils';
import { getPointsBounds } from '@/pipes/resource/resource.cluster';
import type { TPinakesPoint } from '@/services/pinakes/pinakes.types';
import { formatCoordinates } from './ResourceMap.utils';

/** West, south, east, north in degrees. */
type TResourceMapBounds = [number, number, number, number];

/** One pin of a map: a place or an event, or several too close to tell apart at the map's zoom. */
export type TResourceMapMarker = {
  id: string;
  point: TPinakesPoint;
  /** What the pin is: a name, or "3 results here". The pin's accessible name on a map to explore. */
  label: string;
  /** How many results the pin stands for, shown on it when more than one. */
  count?: number;
  /** The area a group's results lie in: a press zooms there. Without one (results at one spot) it selects. */
  bounds?: TResourceMapBounds;
};

// exported for tests
export interface ResourceMapProps {
  /** The pins; a map without any is not rendered. */
  markers: TResourceMapMarker[];
  /** The map's accessible name ("Map of <place>"). */
  label: string;
  /**
   * `preview` (a card's map): drawn but inert until tapped. `explore` (a map of results): moved at
   * once, each pin a button.
   */
  mode?: 'preview' | 'explore';
  /** `small` on a card, `large` on the resource page, `wide` for a map of results. */
  size?: 'small' | 'large' | 'wide';
  /** How close a map of one point shows it. */
  zoom?: number;
  /** The points the map shows at first, and again whenever they change; the pins' own without. */
  fit?: readonly TPinakesPoint[];
  /** The pin shown as picked. */
  selectedId?: string | null;
  /** A pin was pressed (`explore`), with the pin's own element: where on the page it is. */
  onSelect?: (id: string, pin: HTMLElement) => void;
  /** How close the map is, once drawn and after every zoom: what its pins are grouped for. */
  onZoom?: (zoom: number) => void;
  /** A control in the map's top right corner in every state: "Open in Maps". */
  corner?: ReactNode;
}

type TMapStatus = 'idle' | 'loading' | 'ready' | 'failed';

const SIZE_CLASSES: Record<NonNullable<ResourceMapProps['size']>, string> = {
  small: 'h-36',
  large: 'h-64 sm:h-80',
  wide: 'h-80 sm:h-96',
};

const FIT_OPTIONS = { padding: MAP_FIT_PADDING_PX, maxZoom: MAP_FIT_MAX_ZOOM };

/**
 * A map of one or more points (MapLibre GL on OpenFreeMap's tiles, `@/config/maps`), for a place's
 * or an event's card, its page and a map of search results.
 *
 * Nothing is loaded for a map before it is on screen: not a tile, and not the library unless the
 * Map view of a search already asked for it (`loadMapLibrary`). It is removed again when it leaves
 * the screen or its card goes away, so no card off screen holds a WebGL context; only a drawn map to
 * explore (`explore`, one a page) stays, so scrolling to the cards under it and back does not reset
 * where the viewer moved it. Every request goes
 * to the app's own map route, which reads the tile host itself, without credentials or a referrer
 * (`toPrivateMapRequest`): the map is drawn at once, with nothing asked from another host.
 *
 * Until the map's style is read, a map that may load shows a loading skeleton, from the first render
 * on. The pins and the credit go on as soon as the style is read; the tiles fill in under them.
 *
 * A card's map (`preview`) cannot be moved, scrolled or focused until it is tapped; any map then
 * asks for two fingers or a modifier key, so the page's scroll never stops on it. Where the map
 * cannot be drawn (no WebGL, the style or its first tiles failed, the context was lost) it says so
 * and keeps the `corner` control, as it does while off screen and while it loads. A drawn map shows
 * its credit; the library's own is off.
 */
export function ResourceMap({
  markers,
  label,
  mode = 'preview',
  size = 'small',
  zoom = MAP_PREVIEW_ZOOM,
  fit,
  selectedId = null,
  onSelect,
  onZoom,
  corner,
}: ResourceMapProps) {
  const ui = useTranslations('ResourceMap');
  const attributionText = useTranslations('MapAttribution');
  // The viewport itself, with no margin: a map still below the fold asks the tile host for nothing
  const { ref, isVisible } = useViewportObserver({ rootMargin: '0px' });
  const { isLightApplied } = useThemePreference();
  const [isTapped, setIsTapped] = useState(false);
  const [loaded, setLoaded] = useState<{ key: string; status: TMapStatus } | null>(null);
  const [pins, setPins] = useState<{ marker: TResourceMapMarker; element: HTMLElement }[]>([]);
  const canvasRef = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: MapLibreMap; createMarker: (element: HTMLElement) => Marker } | null>(null);

  const styleUrl = isLightApplied ? MAP_STYLE_URLS.light : MAP_STYLE_URLS.dark;
  const fitPoints = fit ?? markers.map((marker) => marker.point);
  const fitKey = JSON.stringify(fitPoints);
  const fitted = useRef(fitKey);
  const hasPoints = fitPoints.length > 0;
  // A map to explore stays once drawn (one a page): off screen it keeps where the viewer moved it. One that
  // still loads or has failed is released there like a card's, and made again when it is back.
  const isKept = mode === 'explore' && loaded?.key === styleUrl && loaded.status === 'ready';
  const shouldLoad = hasPoints && (isVisible || isKept);
  const status: TMapStatus = shouldLoad ? (loaded?.key === styleUrl ? loaded.status : 'loading') : 'idle';
  const isReady = status === 'ready';
  const isInteractive = mode === 'explore' || isTapped;
  const reportZoom = useEffectEvent((value: number) => onZoom?.(value));

  useEffect(() => {
    const container = canvasRef.current;
    if (!shouldLoad || !container) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let contextLost: ReturnType<typeof setTimeout> | undefined;
    let hasFailed = false;
    const fail = () => {
      // Once: the library may tell of several failures before the map is removed
      if (hasFailed) return;
      hasFailed = true;
      clearTimeout(contextLost);
      contextLost = undefined;
      const failed = map;
      map = null;
      if (!cancelled) live.current = null;
      if (failed) {
        // After the library has finished telling of the failure: it goes on using the map meanwhile
        queueMicrotask(() => failed.remove());
      } else {
        // No map was made; a constructor that threw had marked the container and added to it
        container.replaceChildren();
        container.classList.remove('maplibregl-map');
      }
      if (!cancelled) setLoaded({ key: styleUrl, status: 'failed' });
    };
    // A lost context is waited for only while the page is in view: in the background the browser
    // gives none back, and its timers run late, so the wait starts over when the page returns
    const awaitContext = () => {
      clearTimeout(contextLost);
      contextLost = setTimeout(() => {
        if (document.visibilityState === 'visible') fail();
      }, MAP_CONTEXT_RESTORE_MS);
    };
    const onVisibility = () => {
      if (contextLost !== undefined && document.visibilityState === 'visible') awaitContext();
    };
    loadMapLibrary()
      .then((maplibre) => {
        if (cancelled) return;
        const bounds = getPointsBounds(fitPoints);
        if (!bounds) return;
        // No WebGL2 (an old device, a locked-down browser): the fallback says so
        if (!canDrawMap()) {
          fail();
          return;
        }
        const isOnePoint = bounds[0] === bounds[2] && bounds[1] === bounds[3];
        try {
          map = new maplibre.Map({
            container,
            style: styleUrl,
            ...(isOnePoint ? { center: [bounds[0], bounds[1]], zoom } : { bounds, fitBoundsOptions: FIT_OPTIONS }),
            attributionControl: false,
            cooperativeGestures: true,
            // The library's own words that show here (its canvas's name, its gesture hints), in the interface
            // language as of when the map is made: a language change alone does not make the map again
            locale: {
              'Map.Title': ui('map'),
              'CooperativeGesturesHandler.WindowsHelpText': ui('useCtrlScrollToZoomTheMap'),
              'CooperativeGesturesHandler.MacHelpText': ui('useCommandScrollToZoomTheMap'),
              'CooperativeGesturesHandler.MobileHelpText': ui('useTwoFingersToMoveTheMap'),
            },
            transformRequest: toPrivateMapRequest,
          });
        } catch {
          fail();
          return;
        }
        const made = map;
        let isDrawn = false;
        fitted.current = fitKey;
        live.current = {
          map: made,
          createMarker: (element) => new maplibre.Marker({ element, anchor: 'bottom' }),
        };
        let isShown = false;
        // The pins are elements over the map, not drawn in it: they need the style, not its tiles
        const show = () => {
          if (isShown || cancelled) return;
          isShown = true;
          setLoaded({ key: styleUrl, status: 'ready' });
          reportZoom(made.getZoom());
        };
        made.on('style.load', show);
        made.on('load', () => {
          isDrawn = true;
          show();
        });
        made.on('zoomend', () => {
          if (!cancelled) reportZoom(made.getZoom());
        });
        // A style or tile that fails before the map is first drawn whole (`load`) leaves no map to
        // show, pins or not; later, a missing tile is a gap in a map that is still one
        made.on('error', () => {
          if (!isDrawn) fail();
        });
        // The library loses and restores the context itself when it restarts its workers (a phone back
        // from the background): only a context that stays lost leaves no map
        made.on('webglcontextlost', awaitContext);
        made.on('webglcontextrestored', () => {
          clearTimeout(contextLost);
          contextLost = undefined;
        });
        // A failed import, and anything that throws while the map is set up: the fallback says so
      })
      .catch(fail);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(contextLost);
      map?.remove();
      live.current = null;
      setLoaded(null);
      setIsTapped(false);
    };
    // The map is made once per time on screen (a drawn map to explore: once) and style; its points are
    // fitted by the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldLoad, styleUrl]);

  // The pins: one MapLibre marker each, its content rendered by React into the marker's element
  const markersKey = JSON.stringify(markers);
  useEffect(() => {
    const current = live.current;
    if (!isReady || !current) return;
    const made = markers.map((marker) => {
      const element = document.createElement('div');
      const handle = current.createMarker(element).setLngLat([marker.point.lon, marker.point.lat]).addTo(current.map);
      return { marker, element, handle };
    });
    setPins(made.map(({ marker, element }) => ({ marker, element })));
    return () => {
      for (const { handle } of made) handle.remove();
      setPins([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `markers` is a new array at every render: `markersKey` is its content
  }, [isReady, markersKey]);

  // What the map shows changed (another page of results): fit it again
  useEffect(() => {
    const bounds = getPointsBounds(fitPoints);
    if (!isReady || !live.current || !bounds || fitted.current === fitKey) return;
    fitted.current = fitKey;
    live.current.map.fitBounds(bounds, FIT_OPTIONS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fitPoints` is a new array at every render: `fitKey` is its content
  }, [isReady, fitKey]);

  // A tapped preview: its button goes away, so the keyboard moves on to the map it opened. After
  // the render that ends `inert`: a browser focuses nothing inside an inert part
  useEffect(() => {
    if (isTapped && isReady) live.current?.map.getCanvas().focus({ preventScroll: true });
  }, [isTapped, isReady]);

  if (!hasPoints) return null;

  const pressPin = (marker: TResourceMapMarker, pin: HTMLElement) => {
    if (marker.bounds && live.current) {
      // The pin pressed is replaced by the ones it stood for: the keyboard stays on the map
      live.current.map.getCanvas().focus({ preventScroll: true });
      live.current.map.fitBounds(marker.bounds, FIT_OPTIONS);
    } else onSelect?.(marker.id, pin);
  };
  return (
    <Container overrideDefaults className="flex min-w-0 flex-col gap-1">
      <Container
        overrideDefaults
        ref={ref}
        role="group"
        aria-label={label}
        data-resource-controls
        data-testid="resource-map"
        data-status={status}
        // `isolate`: the library's own overlays (its gesture hint has a z-index far above the app's
        // scale) stay inside the map's box, under the app's menus and bars. A 1px border (`border-input`:
        // `border-border` is the card's own colour in the dark theme) sets the box off from the card in
        // every state: loading, drawn and unavailable.
        className={cn(
          'relative isolate w-full cursor-auto overflow-hidden rounded-md border border-input bg-muted',
          SIZE_CLASSES[size],
        )}
      >
        <Container
          overrideDefaults
          ref={canvasRef}
          inert={!isInteractive || !isReady}
          data-testid="resource-map-canvas"
          // Sized by its box: the library's stylesheet sets `position: relative` on this element outside
          // any layer, which beats a layered `absolute` and would leave it without a height
          className={cn('size-full', status === 'failed' && 'hidden')}
        />
        {/* Also before the viewport is known to show the map: an empty box reads as a map that failed */}
        {(status === 'loading' || status === 'idle') && (
          <Skeleton className="absolute inset-0 rounded-none" data-testid="resource-map-loading" />
        )}
        {status === 'failed' && (
          <Container
            overrideDefaults
            data-testid="resource-map-fallback"
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center"
          >
            <MapPinOff aria-hidden="true" className="size-5 text-muted-foreground" />
            <Typography size="sm" className="font-medium text-muted-foreground">
              {ui('mapUnavailable')}
            </Typography>
            {markers.length === 1 && (
              <Typography size="xs" className="font-normal text-muted-foreground">
                {formatCoordinates(markers[0].point)}
              </Typography>
            )}
          </Container>
        )}
        {isReady && !isInteractive && (
          <Button
            type="button"
            overrideDefaults
            aria-label={ui('interactWithTheMap')}
            title={ui('interactWithTheMap')}
            onClick={() => setIsTapped(true)}
            className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
        )}
        {corner && (
          <Container overrideDefaults className="absolute top-2 right-2 z-10 flex">
            {corner}
          </Container>
        )}
        {pins.map(({ marker, element }) =>
          createPortal(
            <ResourceMapPin
              marker={marker}
              isSelected={marker.id === selectedId}
              onPress={mode === 'explore' ? (pin) => pressPin(marker, pin) : undefined}
            />,
            element,
            marker.id,
          ),
        )}
      </Container>
      {isReady && (
        <Typography
          size="xs"
          data-testid="resource-map-attribution"
          className="font-normal wrap-anywhere text-muted-foreground"
        >
          {MAP_ATTRIBUTION.map((part, index) => (
            <Fragment key={part.href}>
              {index > 0 && ' '}
              <Link href={part.href} overrideDefaults className="hover:text-brand hover:underline">
                {'labelKey' in part ? attributionText(part.labelKey) : part.label}
              </Link>
            </Fragment>
          ))}
        </Typography>
      )}
    </Container>
  );
}

/**
 * A pin: on a card's map the point itself, no control; on a map to explore a button named by what
 * it stands for, pressed when picked, with its count when it stands for several results. A picked
 * pin, one place or a group, is larger and in the foreground colour, so it stands out on the map.
 */
function ResourceMapPin({
  marker,
  isSelected,
  onPress,
}: {
  marker: TResourceMapMarker;
  isSelected: boolean;
  onPress?: (pin: HTMLElement) => void;
}) {
  const isGroup = (marker.count ?? 1) > 1;
  const pin = isGroup ? (
    <Typography
      as="span"
      overrideDefaults
      className={cn(
        'flex size-8 items-center justify-center rounded-full border-2 border-background bg-brand text-xs font-bold text-brand-foreground shadow-md',
        isSelected && 'size-10 bg-foreground text-background',
      )}
    >
      {marker.count}
    </Typography>
  ) : (
    <MapPin
      aria-hidden="true"
      className={cn('size-7 fill-brand text-background drop-shadow-md', isSelected && 'size-9 fill-foreground')}
    />
  );
  if (!onPress) {
    return (
      <Container overrideDefaults aria-hidden="true" data-testid="resource-map-pin" className="flex">
        {pin}
      </Container>
    );
  }
  return (
    <Button
      type="button"
      overrideDefaults
      aria-label={marker.label}
      aria-pressed={isSelected}
      title={marker.label}
      onClick={(event) => onPress(event.currentTarget)}
      data-testid="resource-map-pin"
      className="flex cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {pin}
    </Button>
  );
}
