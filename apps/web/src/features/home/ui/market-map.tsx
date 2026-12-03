import { EXPLICIT_CAMERA_RANK, type MarketCamera } from "#/features/home/logic/market-camera";
export type { MarketCamera } from "#/features/home/logic/market-camera";
import "maplibre-gl/dist/maplibre-gl.css";
import type { RegionOverlay } from "@clc/core/features/regions/logic";
import { Trans } from "@lingui/react/macro";
import MapLibreGL, {
  type DataDrivenPropertyValueSpecification,
  type ErrorEvent as MapErrorEvent,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type MapMouseEvent,
} from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { BRAND_THEME_COLOR } from "#/lib/brand";
import {
  type MarketMapMode,
  resolveMapStyleUrl,
  satelliteMapStyleUrl,
  standardMapStyleUrl,
} from "#/lib/map-appearance";
import {
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS,
  DEFAULT_CLUSTER_OPTIONS,
  clusterExplosion,
} from "#/features/home/logic/market-map-clusters";
import { cn } from "#/lib/utils";
import { useHydratedTheme } from "#/providers/theme";
import {
  MAP_MAX_ZOOM,
  MARKET_SOURCE_ID,
  marketMinimumZoom,
  type MarketLocation,
} from "./market-data";
import { keepMarketLabelsInsideViewport } from "./market-label-edges";
import {
  MARKET_NETWORK_BADGE_COLOR,
  MARKET_NETWORK_BADGE_IMAGE_ID,
  SELECTED_PIN_SUFFIX,
  addMarketMarkerImages,
  addMarketNetworkBadgeImage,
  markerArt,
  markerPin,
} from "./market-markers";
import {
  type MarketStack,
  groupByProximity,
  spiderPageCount,
  spiderPageMembers,
  spiderfyOffsets,
} from "./market-stacks";

const WORLD = { lat: 0, lng: 20 };
const DEFAULT_ZOOM = 2;

const LABEL_LAYER_ID = "market-point-labels";
const SELECTED_LABEL_LAYER_ID = "market-point-selected-label";
const CLUSTERS_LAYER_ID = "market-clusters";
const CLUSTER_COUNT_LAYER_ID = "market-cluster-count";
const UNCLUSTERED_LAYER_ID = "market-points";
const SELECTED_LAYER_ID = "market-point-selected";
const STACK_LAYER_ID = "market-stacks";
const STACK_COUNT_LAYER_ID = "market-stack-count";
const SPIDER_SOURCE_ID = "market-spider";
const SPIDER_LEG_LAYER_ID = "market-spider-legs";
const SPIDER_POINT_LAYER_ID = "market-spider-points";
const SPIDER_LABEL_LAYER_ID = "market-spider-labels";
const REGION_SOURCE_ID = "market-assigned-regions";
const REGION_FILL_LAYER_ID = "market-assigned-region-fill";
const REGION_OUTLINE_LAYER_ID = "market-assigned-region-outline";

const INTERACTIVE_LAYER_IDS = [
  CLUSTERS_LAYER_ID,
  CLUSTER_COUNT_LAYER_ID,
  UNCLUSTERED_LAYER_ID,
  STACK_LAYER_ID,
  STACK_COUNT_LAYER_ID,
  SELECTED_LAYER_ID,
  SPIDER_POINT_LAYER_ID,
  SPIDER_LABEL_LAYER_ID,
  LABEL_LAYER_ID,
  SELECTED_LABEL_LAYER_ID,
];

const VIEWPORT_SETTLE_MS = 100;
const STYLE_RETRY_DELAYS_MS = [1_000, 3_000] as const;
const STYLE_RETRY_JITTER_MS = 250;

type StyleRequest = { url: string; mode: MarketMapMode; retries: number };

/** Font stacks available from both the standard and satellite style glyph endpoints. */
const LABEL_FONT = ["Noto Sans Regular"];
const SELECTED_LABEL_FONT = ["Noto Sans Bold"];
const LABEL_SIZE = 12;
const LABEL_GAP = 5;
const LABEL_PADDING = 1;

/**
 * Pins point at their location, so the image sits above the coordinate. The
 * offset cancels the transparent padding under the tip.
 */
const PIN_OFFSET: [number, number] = [0, markerPin.padding];

/**
 * The pin image already carries a transparent margin, so its collision box
 * gets no more. MapLibre's default of 2 px pushes the box past the gap to the
 * pin's own name, and every name is then dropped as colliding with its pin.
 */
const PIN_COLLISION_PADDING = 0;

/**
 * A fanned pin is drawn with its disc on the end of its leg, at the 24 px the
 * spiral spacing in `market-stacks` is laid out for.
 */
const FAN_PIN_SIZE = 24 / (markerPin.base.radius * 2);
const FAN_PIN_OFFSET: [number, number] = [0, markerPin.base.tail / 2];

/**
 * Inflates a badge count's collision box to roughly the badge around it, so a
 * name beside a nearby pin does not run underneath the badge.
 */
const BADGE_COLLISION_PADDING = 6;

/** The Material place pin, the silhouette Google Maps drops on a location. */
const USER_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="36" viewBox="4.25 1.25 15.5 21.5" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" fill="currentColor" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="12" cy="9" r="2.75" fill="#000000" fill-opacity="0.3"/></svg>`;

type UserLocation = { lat: number; lng: number };

type SymbolLayer = Extract<LayerSpecification, { type: "symbol" }>;

export type MarketViewport = {
  center: { lat: number; lng: number };
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
  userInitiated: boolean;
};

export type MarketFitBounds = {
  key: string;
  west: number;
  south: number;
  east: number;
  north: number;
};

export type MarketMapZoomControls = {
  zoomIn: () => void;
  zoomOut: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
};

const FILTER_FIT_MAX_ZOOM = 14;

const FILTER_FIT_PADDING = { top: 96, bottom: 160, left: 48, right: 48 };

/** Added to the camera's own padding, which already clears the sheet. */
function fitPadding(bottomInset: number) {
  return {
    ...FILTER_FIT_PADDING,
    bottom: Math.max(0, FILTER_FIT_PADDING.bottom - bottomInset),
  };
}

/** How far above a sheet's edge a selected pin's tip must sit to count as visible. */
const REVEAL_MARGIN = 24;

type MarketMapProps = {
  locations: MarketLocation[];
  mode?: MarketMapMode;
  selectedLocationId: string | null;
  camera: MarketCamera | null;
  fitBounds?: MarketFitBounds | null;
  cameraScope?: string;
  userLocation: UserLocation | null;
  assignedRegions?: readonly RegionOverlay[];
  onSelectLocation: (id: string) => void;
  /** The pointer is over a pin, or has left every pin. Absent on the phone map. */
  onHoverLocation?: (id: string | null) => void;
  /** A tap on the map that lands on nothing. */
  onDeselect?: () => void;
  /** The viewer started dragging the map. */
  onUserPan?: () => void;
  /**
   * Pixels covered at the bottom by a sheet and the controls riding it. The
   * camera frames the area above, and names keep clear of it.
   */
  bottomInset?: number;
  onViewportSettled?: (viewport: MarketViewport) => void;
  onZoomControlsChange?: (controls: MarketMapZoomControls | null) => void;
  onSatelliteUnavailable?: () => void;
  className?: string;
};

type StackFeature = {
  type: "Feature";
  properties: {
    key: string;
    count: number;
    id: string;
    name: string;
  } & PinProperties;
  geometry: { type: "Point"; coordinates: [number, number] };
};

/** The pin's image id and the darker shade of it the name beside it takes. */
type PinProperties = { pin: string; label: string };

type SpiderFeature = {
  type: "Feature";
  properties: {
    id: string;
    name: string;
    labelAnchor:
      | "top"
      | "bottom"
      | "left"
      | "right"
      | "top-left"
      | "top-right"
      | "bottom-left"
      | "bottom-right";
  } & PinProperties;
  geometry:
    | { type: "Point"; coordinates: [number, number] }
    | { type: "LineString"; coordinates: [number, number][] };
};

type FeatureCollection<T> = { type: "FeatureCollection"; features: T[] };

function hasWebGlSupport(): boolean {
  const canvas = document.createElement("canvas");
  return !!(canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl"));
}

function emptyCollection<T>(): FeatureCollection<T> {
  return { type: "FeatureCollection", features: [] };
}

function pinProperties(location: MarketLocation | undefined): PinProperties {
  const art = markerArt(location ?? { kind: "voucher", markerIcon: null, markerColor: null });
  return { pin: art.image, label: art.label };
}

function createStackCollection(stacks: MarketStack[]): FeatureCollection<StackFeature> {
  return {
    type: "FeatureCollection",
    features: stacks.map((stack) => {
      const first = stack.members[0];
      const single = stack.members.length === 1 && first ? first : null;
      return {
        type: "Feature" as const,
        properties: {
          key: stack.key,
          count: stack.members.length,
          id: single ? single.id : "",
          name: single?.name ?? "",
          ...pinProperties(first),
        },
        geometry: {
          type: "Point" as const,
          coordinates: [stack.lng, stack.lat] as [number, number],
        },
      };
    }),
  };
}

/**
 * Puts back the source's normal cluster levels after a cluster click exploded
 * it. A no-op when nothing is exploded.
 */
function restoreClustering(map: MapLibreGL.Map, explodedAt: { current: number | null }): void {
  if (explodedAt.current === null) return;
  explodedAt.current = null;
  const source = map.getSource(MARKET_SOURCE_ID) as GeoJSONSource | undefined;
  source?.setClusterOptions(DEFAULT_CLUSTER_OPTIONS);
}

function createUserMarker(): HTMLDivElement {
  const marker = document.createElement("div");
  // `text-primary` follows `data-brand`: green on prod, red on staging, and the
  // dark-scheme variant of the same token. The white stroke keeps the pin
  // readable on the basemap, and its taller, glyph-free silhouette sets it
  // apart from the voucher pins. No pulse.
  marker.className = "text-primary drop-shadow-sm";
  marker.innerHTML = USER_PIN_SVG;
  return marker;
}

/** North-up and flat. Pan and zoom stay; bearing and pitch cannot change. */
function lockMapUpright(map: MapLibreGL.Map): void {
  map.dragRotate.disable();
  map.touchPitch.disable();
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.setMaxPitch(0);
  map.setPitch(0);
  map.setBearing(0);
}

/**
 * Each feature names its own pin, so the expression stays the same size
 * however many resource glyphs the palette grows to.
 */
function pinImage(selected: boolean): DataDrivenPropertyValueSpecification<string> {
  return selected ? ["concat", ["get", "pin"], SELECTED_PIN_SUFFIX] : ["get", "pin"];
}

/**
 * A location's name, Google Maps style: beside the pin's body in a darker shade
 * of the pin, on the right where it fits and the left where it does not.
 */
function labelLayout(
  shape: { radius: number; tail: number },
  font: string[],
): NonNullable<SymbolLayer["layout"]> {
  // Offsets are in ems of the label size, measured from the pin's tip.
  const x = (shape.radius + LABEL_GAP) / LABEL_SIZE;
  const y = -(shape.radius + shape.tail) / LABEL_SIZE;
  return {
    "text-field": ["get", "name"],
    "text-font": font,
    "text-size": LABEL_SIZE,
    "text-max-width": 8,
    "text-line-height": 1.15,
    "text-justify": "auto",
    "text-variable-anchor-offset": ["left", [x, y], "right", [-x, y]],
    "text-padding": LABEL_PADDING,
  };
}

function labelPaint(theme: "light" | "dark"): NonNullable<SymbolLayer["paint"]> {
  return theme === "dark"
    ? {
        "text-color": "#fafafa",
        "text-halo-color": "rgba(9, 9, 11, 0.92)",
        "text-halo-width": 2.5,
        "text-halo-blur": 0.75,
      }
    : {
        "text-color": ["get", "label"],
        "text-halo-color": "#ffffff",
        "text-halo-width": 2,
        "text-halo-blur": 0.5,
      };
}

function spiderLabelAnchor({
  dx,
  dy,
}: {
  dx: number;
  dy: number;
}): SpiderFeature["properties"]["labelAnchor"] {
  const horizontal = Math.abs(dx) > 0.35 * Math.abs(dy);
  const vertical = Math.abs(dy) > 0.35 * Math.abs(dx);

  if (horizontal && vertical) {
    if (dx > 0) return dy > 0 ? "top-left" : "bottom-left";
    return dy > 0 ? "top-right" : "bottom-right";
  }
  if (horizontal) return dx > 0 ? "left" : "right";
  return dy > 0 ? "top" : "bottom";
}

/** The selected location uses its own text layer, below every pin and badge. */
function labelFilter(selectedId: string | null): FilterSpecification {
  return [
    "all",
    ["!", ["has", "point_count"]],
    ["==", ["get", "count"], 1],
    ["!=", ["get", "id"], selectedId ?? ""],
  ];
}

function selectedFilter(selectedId: string | null): FilterSpecification {
  return [
    "all",
    ["!", ["has", "point_count"]],
    ["==", ["get", "count"], 1],
    ["==", ["get", "id"], selectedId ?? ""],
  ];
}

const singleFilter: FilterSpecification = [
  "all",
  ["!", ["has", "point_count"]],
  ["==", ["get", "count"], 1],
];

const stackFilter: FilterSpecification = [
  "all",
  ["!", ["has", "point_count"]],
  [">", ["get", "count"], 1],
];

function countLabel(property: string): DataDrivenPropertyValueSpecification<string> {
  return [
    "step",
    ["get", property],
    ["to-string", ["get", property]],
    1000,
    ["concat", ["to-string", ["round", ["/", ["get", property], 1000]]], "k"],
  ];
}

function addMarketLayers(
  map: MapLibreGL.Map,
  locations: MarketLocation[],
  stacks: MarketStack[],
  selectedLocationId: string | null,
  theme: "light" | "dark",
) {
  addMarketMarkerImages(map, locations);
  addMarketNetworkBadgeImage(map, theme);

  // MapLibre clusters every point in its worker, hierarchically and
  // independent of the viewport, so a badge's count never changes as the map
  // pans. `markerCount` sums stack sizes: a badge counts resources, not stacks.
  map.addSource(MARKET_SOURCE_ID, {
    type: "geojson",
    data: createStackCollection(stacks),
    cluster: true,
    clusterRadius: CLUSTER_RADIUS,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    clusterProperties: { markerCount: ["+", ["get", "count"]] },
  });
  map.addSource(SPIDER_SOURCE_ID, { type: "geojson", data: emptyCollection<SpiderFeature>() });

  // Lowest of the market layers. MapLibre places symbols from the top layer
  // down, so every pin and badge count above has claimed its space by the time
  // names are placed: a name gives way to a pin and never runs under one.
  map.addLayer({
    id: LABEL_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: labelFilter(selectedLocationId),
    layout: labelLayout(markerPin.base, LABEL_FONT),
    paint: labelPaint(theme),
  });
  map.addLayer({
    id: SELECTED_LABEL_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: selectedFilter(selectedLocationId),
    layout: labelLayout(markerPin.selected, SELECTED_LABEL_FONT),
    paint: labelPaint(theme),
  });

  map.addLayer({
    id: CLUSTERS_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: ["has", "point_count"],
    layout: {
      "icon-image": MARKET_NETWORK_BADGE_IMAGE_ID[theme],
      "icon-size": 1,
      "icon-padding": 0,
      "icon-allow-overlap": true,
    },
  });
  map.addLayer({
    id: CLUSTER_COUNT_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: ["has", "point_count"],
    layout: {
      "text-field": countLabel("markerCount"),
      "text-font": LABEL_FONT,
      "text-size": 11,
      "text-anchor": "center",
      "text-allow-overlap": true,
      "text-padding": BADGE_COLLISION_PADDING,
    },
    paint: { "text-color": MARKET_NETWORK_BADGE_COLOR[theme].ink },
  });

  map.addLayer({
    id: UNCLUSTERED_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: singleFilter,
    layout: {
      "icon-image": pinImage(false),
      "icon-size": 1,
      "icon-anchor": "bottom",
      "icon-offset": PIN_OFFSET,
      "icon-padding": PIN_COLLISION_PADDING,
      "icon-allow-overlap": true,
    },
  });

  map.addLayer({
    id: STACK_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: stackFilter,
    layout: {
      "icon-image": MARKET_NETWORK_BADGE_IMAGE_ID[theme],
      "icon-size": 1,
      "icon-padding": 0,
      "icon-allow-overlap": true,
    },
  });
  map.addLayer({
    id: STACK_COUNT_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: stackFilter,
    layout: {
      "text-field": countLabel("count"),
      "text-font": LABEL_FONT,
      "text-size": 11,
      "text-anchor": "center",
      "text-allow-overlap": true,
      "text-padding": BADGE_COLLISION_PADDING,
    },
    paint: { "text-color": MARKET_NETWORK_BADGE_COLOR[theme].ink },
  });

  map.addLayer({
    id: SELECTED_LAYER_ID,
    type: "symbol",
    source: MARKET_SOURCE_ID,
    filter: selectedFilter(selectedLocationId),
    layout: {
      "icon-image": pinImage(true),
      "icon-size": 1,
      "icon-anchor": "bottom",
      "icon-offset": PIN_OFFSET,
      "icon-padding": PIN_COLLISION_PADDING,
      "icon-allow-overlap": true,
    },
  });

  map.addLayer({
    id: SPIDER_LEG_LAYER_ID,
    type: "line",
    source: SPIDER_SOURCE_ID,
    filter: ["==", ["geometry-type"], "LineString"],
    paint: {
      "line-color": MARKET_NETWORK_BADGE_COLOR[theme].ink,
      "line-width": 1.25,
      "line-opacity": 0.6,
    },
  });
  map.addLayer({
    id: SPIDER_POINT_LAYER_ID,
    type: "symbol",
    source: SPIDER_SOURCE_ID,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "icon-image": pinImage(false),
      "icon-size": FAN_PIN_SIZE,
      "icon-offset": FAN_PIN_OFFSET,
      "icon-padding": PIN_COLLISION_PADDING,
      "icon-allow-overlap": true,
    },
  });
  map.addLayer({
    id: SPIDER_LABEL_LAYER_ID,
    type: "symbol",
    source: SPIDER_SOURCE_ID,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "text-field": ["get", "name"],
      "text-font": LABEL_FONT,
      "text-size": LABEL_SIZE,
      "text-max-width": 7,
      "text-line-height": 1.15,
      "text-justify": "auto",
      "text-anchor": ["get", "labelAnchor"],
      "text-radial-offset": (markerPin.base.radius + LABEL_GAP) / LABEL_SIZE,
      "text-padding": 0,
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: labelPaint(theme),
  });
  map.setLayoutProperty(SPIDER_POINT_LAYER_ID, "icon-image", [
    "case",
    ["==", ["get", "id"], selectedLocationId ?? ""],
    pinImage(true),
    pinImage(false),
  ]);
}

export function MarketMap({
  locations,
  mode = "standard",
  selectedLocationId,
  camera,
  fitBounds,
  cameraScope,
  userLocation,
  assignedRegions,
  onSelectLocation,
  onHoverLocation,
  onDeselect,
  onUserPan,
  bottomInset = 0,
  onViewportSettled,
  onZoomControlsChange,
  onSatelliteUnavailable,
  className,
}: MarketMapProps) {
  const { theme } = useHydratedTheme();
  const containerRef = useRef<HTMLElement>(null);
  const mapRef = useRef<MapLibreGL.Map | null>(null);
  const userMarkerRef = useRef<MapLibreGL.Marker | null>(null);
  const appliedCameraRef = useRef<MarketCamera | null>(null);
  const appliedFitKeyRef = useRef<string | null>(null);
  const appliedInsetRef = useRef(0);
  const userHasInteractedRef = useRef(false);
  const loadedRef = useRef(false);
  const [failure, setFailure] = useState<"unsupported" | "error" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [recoveringStyle, setRecoveringStyle] = useState(false);
  const [styleRevision, setStyleRevision] = useState(0);
  const [spider, setSpider] = useState<{ key: string; page: number } | null>(null);

  const maptilerKey = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  const standardStyle = standardMapStyleUrl(theme);
  const satelliteStyle = satelliteMapStyleUrl(maptilerKey, theme);
  const mapStyle = resolveMapStyleUrl(maptilerKey, theme, mode);

  const stacks = useMemo(() => groupByProximity(locations), [locations]);
  const stacksByKey = useMemo(() => new Map(stacks.map((stack) => [stack.key, stack])), [stacks]);

  const stacksRef = useRef(stacks);
  stacksRef.current = stacks;
  /**
   * The integer zoom a cluster click exploded the source at, or null when the
   * source has its normal levels. Zooming out below it restores them.
   */
  const explodedAtRef = useRef<number | null>(null);
  const locationsRef = useRef(locations);
  locationsRef.current = locations;
  const selectedLocationIdRef = useRef(selectedLocationId);
  selectedLocationIdRef.current = selectedLocationId;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const standardStyleRef = useRef(standardStyle);
  standardStyleRef.current = standardStyle;
  const requestStyleRef = useRef<((url: string, mode: MarketMapMode) => void) | null>(null);
  const bottomInsetRef = useRef(bottomInset);
  bottomInsetRef.current = bottomInset;
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;
  const onHoverRef = useRef(onHoverLocation);
  onHoverRef.current = onHoverLocation;
  const hoverIdRef = useRef<string | null>(null);
  const onDeselectRef = useRef(onDeselect);
  onDeselectRef.current = onDeselect;
  const onUserPanRef = useRef(onUserPan);
  onUserPanRef.current = onUserPan;
  const onViewportSettledRef = useRef(onViewportSettled);
  onViewportSettledRef.current = onViewportSettled;
  const onZoomControlsChangeRef = useRef(onZoomControlsChange);
  onZoomControlsChangeRef.current = onZoomControlsChange;
  const onSatelliteUnavailableRef = useRef(onSatelliteUnavailable);
  onSatelliteUnavailableRef.current = onSatelliteUnavailable;
  // Seed each map instance from the current camera without rebuilding it when
  // the camera changes. Starting at Nairobi would flash before the load handler.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const lastReportedViewportRef = useRef<string | null>(null);

  const reportViewport = useCallback((map: MapLibreGL.Map) => {
    const report = onViewportSettledRef.current;
    if (!report) return;
    const bounds = map.getBounds().adjustAntiMeridian();
    const center = map.getCenter();
    const viewport = {
      center: { lat: center.lat, lng: center.lng },
      west: bounds.getWest(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      north: bounds.getNorth(),
      zoom: map.getZoom(),
      userInitiated: userHasInteractedRef.current,
    };
    const key = JSON.stringify([
      ...[center.lat, center.lng, viewport.west, viewport.south, viewport.east, viewport.north].map(
        (value) => Number(value.toFixed(6)),
      ),
      Number(viewport.zoom.toFixed(3)),
      viewport.userInitiated,
    ]);
    if (key === lastReportedViewportRef.current) return;
    lastReportedViewportRef.current = key;
    report(viewport);
  }, []);

  useEffect(() => {
    if (failure || !containerRef.current || mapRef.current) return;
    if (!hasWebGlSupport()) {
      setFailure("unsupported");
      return;
    }

    const initialStyle = standardStyleRef.current;
    let map: MapLibreGL.Map;
    try {
      const initialCamera = cameraRef.current;
      const initialMinZoom = marketMinimumZoom(containerRef.current.clientWidth);
      map = new MapLibreGL.Map({
        container: containerRef.current,
        style: initialStyle,
        center: initialCamera ? [initialCamera.lng, initialCamera.lat] : [WORLD.lng, WORLD.lat],
        zoom: initialCamera?.zoom ?? DEFAULT_ZOOM,
        minZoom: initialMinZoom,
        maxZoom: MAP_MAX_ZOOM,
        bearing: 0,
        pitch: 0,
        maxPitch: 0,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: 0,
        attributionControl: false,
      });
      lockMapUpright(map);
      map.addControl(new MapLibreGL.AttributionControl({ compact: true }), "bottom-left");
    } catch {
      setFailure("error");
      return;
    }

    mapRef.current = map;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let removeLabelEdgeListeners: (() => void) | undefined;
    let lastZoomAvailability: string | null = null;
    let appliedStyle = initialStyle;
    let pendingStyle: StyleRequest | null = { url: initialStyle, mode: "standard", retries: 0 };
    let styleRetryTimer: ReturnType<typeof setTimeout> | undefined;
    let styleRetry: { request: StyleRequest; delay: number } | null = null;

    function clearStyleRetry() {
      clearTimeout(styleRetryTimer);
      styleRetryTimer = undefined;
      styleRetry = null;
    }

    function failStyle() {
      clearStyleRetry();
      pendingStyle = null;
      setRecoveringStyle(false);
      setFailure("error");
    }

    function fallBackToStandard() {
      requestStyle(standardStyleRef.current, "standard");
      onSatelliteUnavailableRef.current?.();
    }

    function applyStyle(request: StyleRequest) {
      try {
        // There is nothing to diff against before the first successful style.
        // Once ready, leave the current style visible while its replacement downloads.
        if (loadedRef.current) map.setStyle(request.url);
        else map.setStyle(request.url, { diff: false });
      } catch {
        if (request.mode === "satellite") fallBackToStandard();
        else failStyle();
      }
    }

    function requestStyle(url: string, mode: MarketMapMode) {
      if (appliedStyle === url) return;
      clearStyleRetry();
      setRecoveringStyle(false);
      appliedStyle = url;
      pendingStyle = { url, mode, retries: 0 };
      applyStyle(pendingStyle);
    }

    function scheduleStyleRetry() {
      const next = styleRetry;
      if (!next || styleRetryTimer !== undefined || !navigator.onLine) return;
      styleRetryTimer = setTimeout(() => {
        styleRetryTimer = undefined;
        if (!navigator.onLine) return;
        styleRetry = null;
        next.request.retries += 1;
        applyStyle(next.request);
      }, next.delay);
    }

    requestStyleRef.current = requestStyle;
    window.addEventListener("online", scheduleStyleRetry);

    const zoomIn = () => {
      userHasInteractedRef.current = true;
      map.zoomIn();
    };
    const zoomOut = () => {
      userHasInteractedRef.current = true;
      map.zoomOut();
    };
    function publishZoomControls() {
      if (!loadedRef.current) return;
      const canZoomIn = map.getZoom() < map.getMaxZoom() - 0.001;
      const canZoomOut = map.getZoom() > map.getMinZoom() + 0.001;
      const availability = `${canZoomIn}:${canZoomOut}`;
      if (availability === lastZoomAvailability) return;
      lastZoomAvailability = availability;
      onZoomControlsChangeRef.current?.({ zoomIn, zoomOut, canZoomIn, canZoomOut });
    }

    function handleMouseMove(event: MapMouseEvent) {
      const hover = onHoverRef.current;
      if (!hover) return;
      if (!loadedRef.current) return;
      const [feature] = map.queryRenderedFeatures(event.point, {
        layers: INTERACTIVE_LAYER_IDS,
      });
      const id =
        feature && typeof feature.properties?.id === "string" && feature.properties.id
          ? feature.properties.id
          : null;
      if (id === hoverIdRef.current) return;
      hoverIdRef.current = id;
      hover(id);
    }

    function handleMapClick(event: MapMouseEvent) {
      if (!loadedRef.current) return;
      userHasInteractedRef.current = true;
      const [feature] = map.queryRenderedFeatures(event.point, {
        layers: INTERACTIVE_LAYER_IDS,
      });

      if (!feature) {
        setSpider(null);
        onDeselectRef.current?.();
        return;
      }

      if (feature.layer.id === SPIDER_POINT_LAYER_ID) {
        selectFeature(feature);
        return;
      }

      if (typeof feature.properties?.cluster_id === "number") {
        void expandCluster(feature);
        return;
      }

      const key = feature.properties?.key;
      const count = Number(feature.properties?.count);
      if (typeof key === "string" && count > 1) {
        userHasInteractedRef.current = true;
        const pageCount = spiderPageCount(count);
        setSpider((current) => {
          if (current?.key !== key) return { key, page: 0 };
          const next = current.page + 1;
          return next >= pageCount ? null : { key, page: next };
        });
        return;
      }

      selectFeature(feature);
    }

    function selectFeature(feature: MapLibreGL.MapGeoJSONFeature) {
      const id = feature.properties?.id;
      if (typeof id === "string" && id) onSelectRef.current(id);
    }

    /**
     * Fits the camera to every resource under a cluster and, when the fit is
     * close enough or the cluster small enough, draws each of them as a pin.
     * The camera aims at the leaves: a rendered cluster's own point is
     * quantized to its tile.
     */
    async function expandCluster(feature: MapLibreGL.MapGeoJSONFeature) {
      userHasInteractedRef.current = true;
      const source = map.getSource(MARKET_SOURCE_ID) as GeoJSONSource | undefined;
      const clusterId = Number(feature.properties?.cluster_id);
      const pointCount = Number(feature.properties?.point_count);
      const markerCount = Number(feature.properties?.markerCount);
      if (!source || !(pointCount > 0)) return;

      let leaves: GeoJSON.Feature[];
      try {
        // The limit defaults to 10; every leaf is needed to frame them all.
        leaves = await source.getClusterLeaves(clusterId, pointCount, 0);
      } catch {
        return;
      }
      if (mapRef.current !== map) return;
      const bounds = new MapLibreGL.LngLatBounds();
      for (const leaf of leaves) {
        if (leaf.geometry.type === "Point") {
          bounds.extend(leaf.geometry.coordinates as [number, number]);
        }
      }
      if (bounds.isEmpty()) return;

      const fit = map.cameraForBounds(bounds, {
        padding: fitPadding(bottomInsetRef.current),
        maxZoom: MAP_MAX_ZOOM,
      });
      let zoom = fit?.zoom;
      let center = fit?.center ?? bounds.getCenter();
      if (zoom === undefined || zoom <= map.getZoom()) {
        // The leaves already span the view: fitting cannot zoom in, so go to
        // where the cluster first splits instead.
        try {
          zoom = await source.getClusterExpansionZoom(clusterId);
        } catch {
          return;
        }
        if (mapRef.current !== map) return;
        center = bounds.getCenter();
      }

      // Ending an animation in flight fires its zoomend, which must not undo
      // the options set for this one.
      map.stop();
      const explosion = clusterExplosion(zoom, markerCount);
      if (explosion) {
        explodedAtRef.current = explosion.explodedAt;
        source.setClusterOptions(explosion.options);
      }
      map.easeTo({ center, zoom });
    }

    function handleUserInteraction(event: { originalEvent?: unknown }) {
      if (event?.originalEvent) userHasInteractedRef.current = true;
    }

    function handleDragStart(event: { originalEvent?: unknown }) {
      handleUserInteraction(event);
      if (event?.originalEvent) onUserPanRef.current?.();
    }

    function handleZoomStart() {
      setSpider(null);
    }

    function handleZoomEnd() {
      const explodedAt = explodedAtRef.current;
      if (explodedAt !== null && map.getZoom() < explodedAt) restoreClustering(map, explodedAtRef);
      publishZoomControls();
    }

    function handleMoveEnd() {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (!map.isMoving()) reportViewport(map);
      }, VIEWPORT_SETTLE_MS);
    }

    function handleMoveStart() {
      clearTimeout(settleTimer);
    }

    function handleResize() {
      const nextMinZoom = marketMinimumZoom(map.getCanvas().clientWidth);
      if (map.getMinZoom() !== nextMinZoom) map.setMinZoom(nextMinZoom);
      publishZoomControls();
    }

    function restoreStyle() {
      if (map.getSource(MARKET_SOURCE_ID)) return;
      // A new style recreates the source with the normal cluster levels.
      explodedAtRef.current = null;
      addMarketLayers(
        map,
        locationsRef.current,
        stacksRef.current,
        selectedLocationIdRef.current,
        themeRef.current,
      );
      removeLabelEdgeListeners?.();
      removeLabelEdgeListeners = keepMarketLabelsInsideViewport(map, () => bottomInsetRef.current);
      loadedRef.current = true;
      setLoaded(true);
      setStyleRevision((current) => current + 1);
      publishZoomControls();
    }

    function handleLoad() {
      if (!loadedRef.current) handleStyleLoad();
    }

    function handleStyleLoad() {
      clearStyleRetry();
      pendingStyle = null;
      setRecoveringStyle(false);
      restoreStyle();
    }

    function handleError(event: MapErrorEvent) {
      const request = pendingStyle;
      // Propagated source/tile errors and other resource URLs aren't style failures.
      if (!request || "sourceId" in event || "tile" in event) return;
      const { error } = event;
      if ("name" in error && error.name === "AbortError") return;
      if (
        "url" in error &&
        error.url !== request.url &&
        error.url !== new URL(request.url, document.baseURI).href
      ) {
        return;
      }

      if (request.mode === "satellite") {
        fallBackToStandard();
        return;
      }

      if (styleRetry) return;
      const status = "status" in error ? error.status : undefined;
      const transient =
        status === undefined
          ? error instanceof TypeError // A connection can also drop during the success body.
          : status === 0 ||
            status === 408 ||
            status === 429 ||
            (typeof status === "number" && status >= 500 && status < 600);
      const delay = STYLE_RETRY_DELAYS_MS[request.retries];
      if (!transient || delay === undefined) {
        failStyle();
        return;
      }
      styleRetry = { request, delay: delay + Math.floor(Math.random() * STYLE_RETRY_JITTER_MS) };
      setRecoveringStyle(true);
      scheduleStyleRetry();
    }

    map.on("load", handleLoad);
    map.on("style.load", handleStyleLoad);
    map.on("error", handleError);
    map.on("mousemove", handleMouseMove);
    map.on("click", handleMapClick);
    map.on("dragstart", handleDragStart);
    map.on("zoomstart", handleUserInteraction);
    map.on("zoomstart", handleZoomStart);
    map.on("zoomend", handleZoomEnd);
    map.on("moveend", handleMoveEnd);
    map.on("movestart", handleMoveStart);
    map.on("resize", handleResize);

    // The constructor already measures the container and sets the camera.
    // Discovery can use those bounds while basemap tiles are still loading.
    const initialFrame = requestAnimationFrame(() => {
      const canvas = map.getCanvas();
      if (canvas.clientWidth > 0 && canvas.clientHeight > 0 && !map.isMoving()) {
        reportViewport(map);
      }
    });

    return () => {
      cancelAnimationFrame(initialFrame);
      clearTimeout(settleTimer);
      clearStyleRetry();
      window.removeEventListener("online", scheduleStyleRetry);
      requestStyleRef.current = null;
      removeLabelEdgeListeners?.();
      onZoomControlsChangeRef.current?.(null);
      map.off("load", handleLoad);
      map.off("style.load", handleStyleLoad);
      map.off("error", handleError);
      map.off("mousemove", handleMouseMove);
      map.off("click", handleMapClick);
      map.off("dragstart", handleDragStart);
      map.off("zoomstart", handleUserInteraction);
      map.off("zoomstart", handleZoomStart);
      map.off("zoomend", handleZoomEnd);
      map.off("moveend", handleMoveEnd);
      map.off("movestart", handleMoveStart);
      map.off("resize", handleResize);
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      appliedCameraRef.current = null;
      appliedFitKeyRef.current = null;
      appliedInsetRef.current = 0;
      explodedAtRef.current = null;
      userHasInteractedRef.current = false;
      loadedRef.current = false;
      lastReportedViewportRef.current = null;
      setLoaded(false);
    };
  }, [failure, reportViewport]);

  useEffect(() => {
    if (!loaded) {
      requestStyleRef.current?.(standardStyle, "standard");
      return;
    }
    if (mode === "satellite" && !satelliteStyle) {
      onSatelliteUnavailableRef.current?.();
    }
    requestStyleRef.current?.(mapStyle, mode === "satellite" && satelliteStyle ? mode : "standard");
  }, [loaded, mapStyle, mode, satelliteStyle, standardStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !map.getLayer(LABEL_LAYER_ID)) return;
    const source = map.getSource<GeoJSONSource>(REGION_SOURCE_ID);
    if (!assignedRegions?.length) {
      if (!source) return;
      map.removeLayer(REGION_OUTLINE_LAYER_ID);
      map.removeLayer(REGION_FILL_LAYER_ID);
      map.removeSource(REGION_SOURCE_ID);
      return;
    }
    const data = {
      type: "FeatureCollection" as const,
      features: assignedRegions.map(({ id, boundary }) => ({
        type: "Feature" as const,
        id,
        geometry: boundary,
        properties: {},
      })),
    };
    if (source) {
      source.setData(data);
      return;
    }
    map.addSource(REGION_SOURCE_ID, { type: "geojson", data });
    // Insert below all market layers and never add either layer to hit testing.
    map.addLayer(
      {
        id: REGION_FILL_LAYER_ID,
        type: "fill",
        source: REGION_SOURCE_ID,
        paint: { "fill-color": BRAND_THEME_COLOR[theme], "fill-opacity": 0.14 },
      },
      LABEL_LAYER_ID,
    );
    map.addLayer(
      {
        id: REGION_OUTLINE_LAYER_ID,
        type: "line",
        source: REGION_SOURCE_ID,
        paint: { "line-color": BRAND_THEME_COLOR[theme], "line-width": 2 },
      },
      LABEL_LAYER_ID,
    );
  }, [assignedRegions, loaded, styleRevision, theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const source = map.getSource(MARKET_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;
    // Every member, not only lone pins: a fanned stack draws its members' pins.
    addMarketMarkerImages(map, locationsRef.current);
    // New points cluster at the normal levels. In MapLibre 5.24 the data load
    // carries the current cluster options, so restoring first is enough.
    restoreClustering(map, explodedAtRef);
    source.setData(createStackCollection(stacks));
  }, [loaded, stacks, styleRevision]);

  useEffect(() => {
    if (spider && !stacksByKey.has(spider.key)) setSpider(null);
  }, [spider, stacksByKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const source = map.getSource(SPIDER_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) return;

    const stack = spider ? stacksByKey.get(spider.key) : undefined;
    if (!stack) {
      source.setData(emptyCollection<SpiderFeature>());
      return;
    }

    const page = spiderPageMembers(stack.members, spider?.page ?? 0);
    const anchor = map.project([stack.lng, stack.lat]);
    const offsets = spiderfyOffsets(page.length);
    const features: SpiderFeature[] = [];

    offsets.forEach((offset, index) => {
      const member = page[index];
      if (!member) return;
      const point = map.unproject([anchor.x + offset.dx, anchor.y + offset.dy]);
      const coordinates: [number, number] = [point.lng, point.lat];
      const properties = {
        id: member.id,
        name: member.name,
        labelAnchor: spiderLabelAnchor(offset),
        ...pinProperties(member),
      };
      features.push({
        type: "Feature",
        properties,
        geometry: { type: "LineString", coordinates: [[stack.lng, stack.lat], coordinates] },
      });
      features.push({
        type: "Feature",
        properties,
        geometry: { type: "Point", coordinates },
      });
    });

    source.setData({ type: "FeatureCollection", features });
  }, [loaded, spider, stacksByKey, styleRevision]);

  const spiderKey = spider?.key ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !spiderKey) return;
    const stack = stacksByKey.get(spiderKey);
    if (!stack) return;
    map.easeTo({ center: [stack.lng, stack.lat] });
  }, [loaded, spiderKey, stacksByKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    map.setFilter(SELECTED_LAYER_ID, selectedFilter(selectedLocationId));
    map.setFilter(SELECTED_LABEL_LAYER_ID, selectedFilter(selectedLocationId));
    map.setFilter(LABEL_LAYER_ID, labelFilter(selectedLocationId));
    map.setLayoutProperty(SPIDER_POINT_LAYER_ID, "icon-image", [
      "case",
      ["==", ["get", "id"], selectedLocationId ?? ""],
      pinImage(true),
      pinImage(false),
    ]);
  }, [loaded, selectedLocationId, styleRevision]);

  // Pads the camera by the sheet without moving the view: whatever sits at the
  // centre of the area left above the sheet becomes the camera's centre. Every
  // later move then frames that area.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || appliedInsetRef.current === bottomInset) return;
    appliedInsetRef.current = bottomInset;
    const { clientWidth, clientHeight } = map.getCanvas();
    const center = map.unproject([clientWidth / 2, (clientHeight - bottomInset) / 2]);
    map.easeTo({
      center: [center.lng, center.lat],
      padding: { top: 0, right: 0, bottom: bottomInset, left: 0 },
      duration: 0,
    });
  }, [bottomInset, loaded]);

  // A selected pin the sheet would cover is panned into the area above it, on
  // selection and whenever the sheet grows. A pin already in view stays put.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !selectedLocationId) return;
    const location = locationsRef.current.find((candidate) => candidate.id === selectedLocationId);
    if (!location) return;
    const tip = map.project([location.lng, location.lat]);
    if (tip.y <= map.getCanvas().clientHeight - bottomInset - REVEAL_MARGIN) return;
    map.easeTo({ center: [location.lng, location.lat] });
  }, [bottomInset, loaded, selectedLocationId]);

  useEffect(() => {
    appliedCameraRef.current = null;
  }, [cameraScope]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !camera) return;
    if (appliedCameraRef.current === camera) return;

    const applied = appliedCameraRef.current;
    if (camera.rank !== EXPLICIT_CAMERA_RANK) {
      if (userHasInteractedRef.current) return;
      if (applied && camera.rank >= applied.rank) return;

      if (fitBounds) {
        appliedCameraRef.current = camera;
        return;
      }
    }

    appliedCameraRef.current = camera;
    map.easeTo({ center: [camera.lng, camera.lat], zoom: camera.zoom });
  }, [camera, fitBounds, loaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;

    if (!fitBounds) {
      appliedFitKeyRef.current = null;
      return;
    }

    if (appliedFitKeyRef.current === fitBounds.key) return;

    appliedFitKeyRef.current = fitBounds.key;
    map.fitBounds(
      [
        [fitBounds.west, fitBounds.south],
        [fitBounds.east, fitBounds.north],
      ],
      {
        maxZoom: FILTER_FIT_MAX_ZOOM,
        padding: fitPadding(bottomInsetRef.current),
      },
    );
  }, [fitBounds, loaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;

    if (!userLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }

    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
      return;
    }
    userMarkerRef.current = new MapLibreGL.Marker({ element: createUserMarker(), anchor: "bottom" })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
  }, [loaded, userLocation]);

  if (failure) {
    return (
      <section
        aria-label="Market map"
        className={cn(
          "market-map-fallback relative flex items-center justify-center overflow-hidden bg-card px-6",
          className,
        )}
      >
        <div className="flex max-w-[18rem] flex-col items-center gap-3 text-center">
          <p className="text-muted-foreground text-sm">
            {failure === "error" ? (
              <Trans>The map could not be loaded.</Trans>
            ) : (
              <Trans>The map is not supported on this device.</Trans>
            )}
          </p>
          {failure === "error" ? (
            <Button variant="outline" tap onClick={() => setFailure(null)}>
              <Trans>Retry</Trans>
            </Button>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section ref={containerRef} aria-label="Market map" className={cn("bg-card", className)}>
      {recoveringStyle ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <div
            className="flex items-center gap-2 border border-border bg-card px-3 py-2 text-sm text-muted-foreground"
            role="status"
          >
            <Spinner />
            <Trans>Loading…</Trans>
          </div>
        </div>
      ) : null}
    </section>
  );
}
