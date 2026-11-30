// @ts-nocheck -- reference copy from bkk-roadwork-xray-map (colours/widths only), not compiled into the app
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { Lang } from "./i18n";

/**
 * "Road atlas" style for BKK Roadwork X-Ray.
 * Calm neutral land, a cool road hierarchy (sage-teal expressways, slate-cased major roads) that
 * never competes with the red/orange/blue risk lines,
 * dashed district lines and a strong navy province edge; risk colours of the case overlays stay on top.
 * Built for the Protomaps basemap schema (v4, with v3 fallbacks where names differ).
 */

export const MAP_C = {
  bg: "#EEF0F2",
  earth: "#FCFBF8",
  water: "#B9DCF0",
  waterLine: "#9CCBE8",
  waterLabel: "#3F7398",
  park: "#DCEFD9",
  parkLine: "#C7E4C3",
  civic: "#F1EFF6",
  industrial: "#F4F1EC",
  building: "#EFEBE5",
  buildingLine: "#E0DAD1",
  road: "#FFFFFF",
  casing: "#DAD6CF",
  majorRoad: "#FFFFFF",
  majorCasing: "#BCC4CE",
  hwyRoad: "#D2E7E3",
  casingHwy: "#86B5AE",
  roadMinorCasing: "#E6E2DB",
  path: "#D5D1DA",
  rail: "#9C95AE",
  mask: "#E7EAEE",
  boundary: "#5B6B8C",
  boundaryGlow: "#C9D6EE",
  district: "#A8A3B8",
  districtLabel: "#6B6880",
  roadLabel: "#4F5563",
  halo: "#FCFBF8",
} as const;


export const FONT = {
  regular: ["Noto Sans Regular"],
  medium: ["Noto Sans Medium"],
};

export const GLYPHS = "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf";

export const PM = "protomaps";
/** wide invisible lines used for clicking roads */
export const ROAD_HIT = "road-hit";

export function nameExpr(lang: Lang): ExpressionSpecification {
  return lang === "th"
    ? ["coalesce", ["get", "name:th"], ["get", "name"], ["get", "pgf:name"], ["get", "name:en"], ""]
    : ["coalesce", ["get", "name:en"], ["get", "pgf:name:en"], ["get", "name"], ""];
}

export function districtNameExpr(lang: Lang): ExpressionSpecification {
  return lang === "th" ? ["get", "name_th"] : ["coalesce", ["get", "name_en"], ["get", "name_th"]];
}

const z = (stops: [number, number][]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.6], ["zoom"], ...stops.flat()] as unknown as ExpressionSpecification;

const kind = (...k: string[]): ExpressionSpecification => ["in", ["get", "kind"], ["literal", k]];
const detail = (...k: string[]): ExpressionSpecification => ["in", ["get", "kind_detail"], ["literal", k]];
const MEDIUM = ["secondary", "secondary_link", "tertiary", "tertiary_link"];
const notTunnel: ExpressionSpecification = ["!", ["to-boolean", ["get", "is_tunnel"]]];

/** road widths in px (fill), by class, as zoom stops */
type Stops = [number, number][];
const W: Record<string, Stops> = {
  highway: [[9, 1.1], [12, 2.6], [15, 7], [18, 22]],
  major: [[9, 0.6], [12, 1.9], [15, 5.5], [18, 18]],
  medium: [[11, 0.5], [13, 1.3], [15, 3.6], [18, 13]],
  minor: [[12, 0.4], [14, 1.1], [16, 3.4], [18, 9]],
  service: [[14, 0.4], [16, 1.6], [18, 5]],
  path: [[15, 0.5], [18, 1.8]],
};

// zoom must stay the top-level interpolate input, so casing gets its own widened stops
const casingW = (fill: Stops, extra: number) => z(fill.map(([zz, w]) => [zz, w + extra] as [number, number]));

function roadPair(
  id: string,
  filter: FilterSpecification,
  width: Stops,
  casing: string,
  minzoom: number,
  casingExtra = 1.6,
  casingMinzoom = minzoom,
  fill: string = MAP_C.road,
): LayerSpecification[] {
  return [
    {
      id: `${id}-casing`,
      type: "line",
      source: PM,
      "source-layer": "roads",
      minzoom: casingMinzoom,
      filter,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": casing,
        "line-width": casingW(width, casingExtra),
        "line-opacity": ["case", ["to-boolean", ["get", "is_tunnel"]], 0.45, 1],
      },
    },
    {
      id,
      type: "line",
      source: PM,
      "source-layer": "roads",
      minzoom,
      filter,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": fill,
        "line-width": z(width),
        "line-opacity": ["case", ["to-boolean", ["get", "is_tunnel"]], 0.6, 1],
      },
    },
  ];
}

function basemapLayers(lang: Lang): LayerSpecification[] {
  const src = { source: PM } as const;
  const minorF: FilterSpecification = ["all", kind("minor_road"), ["!=", ["get", "kind_detail"], "service"]];
  const serviceF: FilterSpecification = ["all", kind("minor_road", "other"), ["==", ["get", "kind_detail"], "service"]];
  // schema v4 folds secondary/tertiary into major_road; split them back out by kind_detail
  // (medium_road is kept for older builds)
  const mediumF: FilterSpecification = ["any", kind("medium_road"), ["all", kind("major_road"), detail(...MEDIUM)]];
  const majorF: FilterSpecification = ["all", kind("major_road"), ["!", detail(...MEDIUM)]];
  return [
    { id: "earth", type: "fill", ...src, "source-layer": "earth", paint: { "fill-color": MAP_C.earth } },
    {
      id: "landuse-park",
      type: "fill",
      ...src,
      "source-layer": "landuse",
      filter: kind("park", "garden", "golf_course", "grass", "forest", "wood", "nature_reserve", "cemetery", "national_park", "protected_area", "recreation_ground", "playground", "zoo", "farmland", "meadow", "village_green"),
      paint: { "fill-color": MAP_C.park, "fill-opacity": 0.85 },
    },
    {
      id: "landcover",
      type: "fill",
      ...src,
      "source-layer": "landcover",
      filter: kind("forest", "grassland", "scrub", "farmland"),
      paint: { "fill-color": MAP_C.park, "fill-opacity": 0.5 },
    },
    {
      id: "natural-green",
      type: "fill",
      ...src,
      "source-layer": "natural",
      filter: kind("wood", "forest", "grassland", "scrub", "wetland"),
      paint: { "fill-color": MAP_C.park, "fill-opacity": 0.6 },
    },
    {
      id: "landuse-civic",
      type: "fill",
      ...src,
      "source-layer": "landuse",
      minzoom: 12,
      filter: kind("hospital", "school", "university", "college", "military", "railway", "aerodrome", "pedestrian", "parking"),
      paint: { "fill-color": MAP_C.civic },
    },
    {
      id: "landuse-industrial",
      type: "fill",
      ...src,
      "source-layer": "landuse",
      minzoom: 12,
      filter: kind("industrial", "commercial", "retail", "port"),
      paint: { "fill-color": MAP_C.industrial },
    },
    {
      id: "water",
      type: "fill",
      ...src,
      "source-layer": "water",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": MAP_C.water },
    },
    {
      id: "water-river",
      type: "line",
      ...src,
      "source-layer": "water",
      filter: ["all", ["==", ["geometry-type"], "LineString"], kind("river")],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": MAP_C.water, "line-width": z([[9, 1.2], [13, 3], [16, 7], [18, 14]]) },
    },
    {
      id: "water-canal",
      type: "line",
      ...src,
      "source-layer": "water",
      minzoom: 10,
      filter: ["all", ["==", ["geometry-type"], "LineString"], kind("canal", "stream", "drain", "ditch")],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": MAP_C.waterLine,
        "line-width": z([[10, 0.6], [13, 1.4], [16, 3.2], [18, 6]]),
      },
    },
    {
      id: "buildings",
      type: "fill",
      ...src,
      "source-layer": "buildings",
      minzoom: 14.5,
      paint: {
        "fill-color": MAP_C.building,
        "fill-outline-color": MAP_C.buildingLine,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, 1],
      },
    },
    {
      id: "road-path",
      type: "line",
      ...src,
      "source-layer": "roads",
      minzoom: 15,
      filter: kind("path"),
      paint: { "line-color": MAP_C.path, "line-width": z(W.path), "line-dasharray": [2, 1.5] },
    },
    ...roadPair("road-service", serviceF, W.service, MAP_C.roadMinorCasing, 14, 1),
    ...roadPair("road-minor", minorF, W.minor, MAP_C.roadMinorCasing, 12, 1.2, 13),
    ...roadPair("road-medium", mediumF, W.medium, MAP_C.casing, 11, 1.6),
    ...roadPair("road-major", majorF, W.major, MAP_C.majorCasing, 9, 1.8, 9, MAP_C.majorRoad),
    ...roadPair("road-highway", ["all", kind("highway"), notTunnel], W.highway, MAP_C.casingHwy, 9, 2, 9, MAP_C.hwyRoad),
    {
      id: "rail",
      type: "line",
      ...src,
      "source-layer": "roads",
      minzoom: 11,
      filter: ["all", kind("rail"), ["!=", ["get", "kind_detail"], "subway"]],
      paint: {
        "line-color": MAP_C.rail,
        "line-width": z([[11, 0.6], [15, 1.2], [18, 2]]),
        "line-dasharray": [3, 2.5],
      },
    },
    {
      id: ROAD_HIT,
      type: "line",
      ...src,
      "source-layer": "roads",
      minzoom: 11,
      filter: kind("highway", "major_road", "medium_road", "minor_road", "path", "other"),
      paint: { "line-color": "#000000", "line-opacity": 0, "line-width": z([[11, 6], [15, 12], [18, 20]]) },
    },
    {
      id: "water-label",
      type: "symbol",
      ...src,
      "source-layer": "water",
      minzoom: 11,
      filter: ["all", ["==", ["geometry-type"], "LineString"], kind("river", "canal")],
      layout: {
        "symbol-placement": "line",
        "text-field": nameExpr(lang),
        "text-font": FONT.regular,
        "text-size": z([[11, 10], [16, 12.5]]),
        "symbol-spacing": 420,
        "text-letter-spacing": 0.04,
      },
      paint: { "text-color": MAP_C.waterLabel, "text-halo-color": MAP_C.water, "text-halo-width": 0 },
    },
    {
      id: "road-label",
      type: "symbol",
      ...src,
      "source-layer": "roads",
      minzoom: 12.5,
      filter: [
        "any",
        ["all", kind("highway", "major_road"), ["!", detail(...MEDIUM)]],
        ["all", ["any", kind("medium_road"), detail(...MEDIUM)], [">=", ["zoom"], 13.5]],
        ["all", kind("minor_road"), [">=", ["zoom"], 15.5]],
      ],
      layout: {
        "symbol-placement": "line",
        "text-field": nameExpr(lang),
        "text-font": FONT.regular,
        "text-size": z([[12.5, 10], [15, 11.5], [18, 13.5]]),
        "symbol-spacing": 320,
        "text-max-angle": 30,
        "text-padding": 2,
      },
      paint: { "text-color": MAP_C.roadLabel, "text-halo-color": "#FFFFFF", "text-halo-width": 1.6 },
    },
  ];
}

export interface StyleInput {
  lang: Lang;
  tilesUrl: string | null;
}

/** case overlay ids, kept here so the map component and the style agree */
export const CASE_SRC = "cases";
export const CASE_LINE = "case-line";
export const CASE_CASING = "case-casing";
export const PICK_SRC = "road-pick";

export function buildStyle({ lang, tilesUrl }: StyleInput): StyleSpecification {
  const empty = { type: "FeatureCollection" as const, features: [] };
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      ...(tilesUrl
        ? {
            [PM]: {
              type: "vector" as const,
              url: `pmtiles://${tilesUrl}`,
              attribution: "© OpenStreetMap contributors · Protomaps",
            },
          }
        : {}),
      mask: { type: "geojson", data: empty },
      boundary: { type: "geojson", data: empty },
      districts: { type: "geojson", data: empty },
      "district-labels": { type: "geojson", data: empty },
      [PICK_SRC]: { type: "geojson", data: empty },
      [CASE_SRC]: { type: "geojson", data: empty },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": tilesUrl ? MAP_C.bg : MAP_C.earth } },
      ...(tilesUrl ? basemapLayers(lang) : []),
      // everything outside Bangkok sits behind a veil
      { id: "mask", type: "fill", source: "mask", paint: { "fill-color": MAP_C.mask, "fill-opacity": 0.9 } },
      {
        id: "district-line",
        type: "line",
        source: "districts",
        minzoom: 9.5,
        layout: { "line-join": "round" },
        paint: {
          "line-color": MAP_C.district,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9.5, 0.8, 13, 1.2, 16, 1.6],
          "line-dasharray": [3, 2],
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 9.5, 0.9, 15, 0.6],
        },
      },
      {
        id: "boundary-glow",
        type: "line",
        source: "boundary",
        layout: { "line-join": "round" },
        paint: {
          "line-color": MAP_C.boundaryGlow,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 7, 13, 14, 16, 22],
          "line-blur": ["interpolate", ["linear"], ["zoom"], 9, 4, 16, 10],
          "line-opacity": 0.8,
        },
      },
      {
        id: "boundary-halo",
        type: "line",
        source: "boundary",
        layout: { "line-join": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 16, 6] },
      },
      {
        id: "boundary",
        type: "line",
        source: "boundary",
        layout: { "line-join": "round" },
        paint: { "line-color": MAP_C.boundary, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.6, 16, 2.8] },
      },
      {
        id: "road-pick-casing",
        type: "line",
        source: PICK_SRC,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": z([[11, 7], [15, 12], [18, 26]]) },
      },
      {
        id: "road-pick",
        type: "line",
        source: PICK_SRC,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#111827", "line-width": z([[11, 3], [15, 6], [18, 16]]), "line-opacity": 0.9 },
      },
      {
        id: CASE_CASING,
        type: "line",
        source: CASE_SRC,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": ["+", ["get", "w"], 4],
          "line-opacity": ["*", ["get", "o"], 0.9],
        },
      },
      {
        id: CASE_LINE,
        type: "line",
        source: CASE_SRC,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "c"],
          "line-width": ["get", "w"],
          "line-opacity": ["get", "o"],
        },
      },
      {
        id: "district-label",
        type: "symbol",
        source: "district-labels",
        minzoom: 9.5,
        maxzoom: 15.5,
        layout: {
          "text-field": districtNameExpr(lang),
          "text-font": FONT.medium,
          "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 13, 13.5],
          "text-letter-spacing": 0.02,
          "text-padding": 4,
        },
        paint: {
          "text-color": MAP_C.districtLabel,
          "text-halo-color": MAP_C.halo,
          "text-halo-width": 1.4,
          "text-opacity": ["interpolate", ["linear"], ["zoom"], 14.5, 1, 15.5, 0],
        },
      },
    ],
  };
}

/** Bangkok, roughly — fallback until bkk-boundary.geojson loads */
export const BKK_BOUNDS: [[number, number], [number, number]] = [
  [100.327, 13.493],
  [100.939, 13.955],
];
export const MAX_BOUNDS: [[number, number], [number, number]] = [
  [100.3, 13.45],
  [100.96, 13.97],
];
