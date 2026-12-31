import type { StyleSpecification } from "maplibre-gl";

/** Kilojoy's own map: quiet streets, no shops, no icons, so the run is the only thing that shines. Tiles from OpenFreeMap, data from OpenStreetMap. */
export function mapStyle(dark: boolean): StyleSpecification {
  const c = dark ? { land: "#151d1a", green: "#1a2c23", water: "#122a33", build: "#1b2421", minor: "#27322e", mid: "#313f39", main: "#3d4e47", path: "#33473f", rail: "#26302c", text: "#8fa39b", halo: "#151d1a", place: "#b9c8c1" }
    : { land: "#f4f7f5", green: "#dcecdf", water: "#c5dfe8", build: "#e9eeeb", minor: "#ffffff", mid: "#ffffff", main: "#ffffff", path: "#c9d8d0", rail: "#d6deda", text: "#6d7f77", halo: "#f4f7f5", place: "#3d4d46" };
  const from = { source: "world" } as const, grow = (base: [number, number][]) => ["interpolate", ["exponential", 1.5], ["zoom"], ...base.flat()] as never, road = (...kinds: string[]) => ["all", ["==", ["geometry-type"], "LineString"], ["match", ["get", "class"], kinds, true, false]] as never, round = { "line-cap": "round", "line-join": "round" } as const;
  return {
    version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { world: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "cover", type: "fill", ...from, "source-layer": "landcover", filter: ["match", ["get", "class"], ["wood", "grass"], true, false], paint: { "fill-color": c.green, "fill-opacity": dark ? .8 : .7 } },
      { id: "use", type: "fill", ...from, "source-layer": "landuse", filter: ["match", ["get", "class"], ["cemetery", "pitch", "stadium", "track", "playground"], true, false], paint: { "fill-color": c.green, "fill-opacity": .7 } },
      { id: "park", type: "fill", ...from, "source-layer": "park", paint: { "fill-color": c.green } },
      { id: "water", type: "fill", ...from, "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "river", type: "line", ...from, "source-layer": "waterway", paint: { "line-color": c.water, "line-width": grow([[10, .6], [16, 3.5]]) } },
      { id: "build", type: "fill", ...from, "source-layer": "building", minzoom: 14, paint: { "fill-color": c.build, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1] } },
      { id: "path", type: "line", ...from, "source-layer": "transportation", minzoom: 13, filter: road("path", "track"), layout: round, paint: { "line-color": c.path, "line-width": grow([[13, .5], [18, 3]]), "line-dasharray": [1.5, 1.6] } },
      { id: "minor", type: "line", ...from, "source-layer": "transportation", minzoom: 12, filter: road("minor", "service"), layout: round, paint: { "line-color": c.minor, "line-width": grow([[12, .4], [15, 4], [18, 16]]) } },
      { id: "mid", type: "line", ...from, "source-layer": "transportation", filter: road("tertiary", "secondary"), layout: round, paint: { "line-color": c.mid, "line-width": grow([[9, .4], [14, 4], [18, 21]]) } },
      { id: "main", type: "line", ...from, "source-layer": "transportation", filter: road("primary", "trunk", "motorway"), layout: round, paint: { "line-color": c.main, "line-width": grow([[6, .5], [13, 4], [18, 27]]) } },
      { id: "rail", type: "line", ...from, "source-layer": "transportation", minzoom: 13, filter: road("rail"), paint: { "line-color": c.rail, "line-width": 1.2, "line-dasharray": [4, 3] } },
      { id: "road-names", type: "symbol", ...from, "source-layer": "transportation_name", minzoom: 14, layout: { "symbol-placement": "line", "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11.5 }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1.4 } },
      { id: "water-names", type: "symbol", ...from, "source-layer": "water_name", layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12 }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1 } },
      { id: "places", type: "symbol", ...from, "source-layer": "place", filter: ["match", ["get", "class"], ["city", "town", "village", "suburb", "neighbourhood"], true, false], layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11, 15, 15], "text-max-width": 7 }, paint: { "text-color": c.place, "text-halo-color": c.halo, "text-halo-width": 1.6 } },
    ],
  };
}
