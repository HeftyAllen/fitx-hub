import { useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibre, Marker } from "maplibre-gl";
import { Crosshair } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import type { Place, Point } from "@/lib/run/geo";
import { heat } from "@/lib/run/stats";
import RouteArt from "./RouteArt";
import { mapStyle } from "./map-style";
import "./run.css";

const at = ({ lat, lng }: Place): [number, number] => [lng, lat];
/** The three pace colours as plain numbers, because the map draws on a canvas that doesn't know CSS. */
function shades() {
  const css = getComputedStyle(document.querySelector(".member-shell") ?? document.documentElement), read = (name: string) => `hsl(${css.getPropertyValue(name).trim().replace(/\s+/g, ", ")})`; return [read("--run-slow"), read("--run-mid"), read("--run-fast")];
}
interface Props { points: Point[]; breaks?: number[]; /** Colour the line by speed. */ paint?: boolean; here?: Place | null; ghost?: Place | null; follow?: boolean; label: string; className?: string; ends?: boolean }

/** The run on real streets. Without a signal the streets stay away and the line is still there. Without a map at all it becomes a drawing. */
export default function RunMap({ points, breaks = [], paint = false, here, ghost, follow = false, label, className = "", ends = true }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapLibre | null>(null), pins = useRef<Record<string, Marker>>({}), lib = useRef<typeof import("maplibre-gl") | null>(null), { theme } = useTheme(), dark = theme === "dark";
  const [ready, setReady] = useState(0), [failed, setFailed] = useState(false), [loose, setLoose] = useState(false), first = useRef(true), moved = useRef(false);
  const shapes = useMemo(() => {
    const cuts = new Set(breaks), pieces = paint ? heat(points) : [], list = pieces.length ? pieces : points.length > 1 ? [{ from: 0, to: points.length - 1, heat: .5 }] : [];
    return { type: "FeatureCollection" as const, features: list.flatMap(piece => { const runs: [number, number][][] = [[]]; for (let i = piece.from; i <= piece.to; i++) { if (cuts.has(i) && i > piece.from) runs.push([]); runs.at(-1)!.push(at(points[i])); } return runs.filter(run => run.length > 1).map(coordinates => ({ type: "Feature" as const, properties: { heat: piece.heat }, geometry: { type: "LineString" as const, coordinates } })); }) };
    // The live line is the same array growing, so its length is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, points.length, breaks, paint]);
  const latest = useRef(shapes); latest.current = shapes;

  useEffect(() => {
    let gone = false, made: MapLibre | undefined, watch: ResizeObserver | undefined;
    void Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]).then(([module]) => {
      const gl = (module as unknown as { default?: typeof module }).default ?? module; if (gone || !box.current) return; lib.current = gl;
      const start = here ?? points.at(-1);
      try { made = new gl.Map({ container: box.current, style: mapStyle(dark), center: start ? at(start) : [24.7, -29], zoom: start ? 15.4 : 4.2, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, cooperativeGestures: false, fadeDuration: 150 }); } catch { setFailed(true); return; }
      made.touchZoomRotate.disableRotation(); map.current = made;
      // The map measures its box when it's made, which can be before the page has settled. Measure again whenever the box changes, and frame the route again unless someone moved it.
      const fits = () => { const el = box.current, canvas = made?.getCanvas(); if (!el || !canvas || !el.clientHeight || (Math.abs(canvas.clientHeight - el.clientHeight) < 2 && Math.abs(canvas.clientWidth - el.clientWidth) < 2)) return; made!.resize(); if (!moved.current) { first.current = true; setReady(value => value && value + 1); } };
      watch = new ResizeObserver(fits); watch.observe(box.current); fits();
      const lay = () => {
        if (!made || made.getSource("run")) return; const [slow, mid, fast] = shades(), under = made.getLayer("road-names") ? "road-names" : undefined, round = { "line-cap": "round", "line-join": "round" } as const;
        made.addSource("run", { type: "geojson", data: latest.current });
        made.addLayer({ id: "run-edge", type: "line", source: "run", layout: round, paint: { "line-color": dark ? "#0a0f0d" : "#ffffff", "line-width": 9, "line-opacity": .85 } }, under);
        made.addLayer({ id: "run-line", type: "line", source: "run", layout: round, paint: { "line-color": ["interpolate", ["linear"], ["get", "heat"], 0, slow, .5, mid, 1, fast], "line-width": 5 } }, under); setReady(value => value + 1);
      };
      made.on("styledata", lay); made.on("dragstart", () => { moved.current = true; setLoose(true); }); made.on("zoomstart", event => { if (event.originalEvent) moved.current = true; }); made.on("error", () => { /* Streets that can't load are simply left out. */ });
    }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; watch?.disconnect(); made?.remove(); moved.current = false; map.current = null; pins.current = {}; first.current = true; };
    // A map is made once per look. What it shows is updated below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    const now = map.current, gl = lib.current; if (!now || !gl || !ready) return; (now.getSource("run") as GeoJSONSource | undefined)?.setData(shapes);
    const pin = (name: string, place: Place | null | undefined) => { const old = pins.current[name]; if (!place) { old?.remove(); delete pins.current[name]; return; } if (old) { old.setLngLat(at(place)); return; } const dot = document.createElement("span"); dot.className = `map-pin is-${name}`; pins.current[name] = new gl.Marker({ element: dot }).setLngLat(at(place)).addTo(now); for (const name of ["role", "tabindex", "aria-label"]) dot.removeAttribute(name); dot.setAttribute("aria-hidden", "true"); };
    pin("start", ends ? points[0] : null); pin("end", ends && !follow && points.length > 1 ? points.at(-1) : null); pin("ghost", ghost); pin("here", follow ? here ?? points.at(-1) : null);
    if (follow) { const to = here ?? points.at(-1); if (to && !loose) { if (first.current) now.jumpTo({ center: at(to), zoom: 15.6 }); else now.easeTo({ center: at(to), duration: 900 }); first.current = false; } }
    else if (points.length > 1 && first.current) { const bounds = points.reduce((sum, point) => sum.extend(at(point)), new gl.LngLatBounds(at(points[0]), at(points[0]))); now.fitBounds(bounds, { padding: 44, duration: 0, maxZoom: 16.5 }); first.current = false; }
  }, [ready, shapes, here, ghost, follow, loose, points, ends]);

  if (failed) return <div className={`run-map is-drawing ${className}`}><RouteArt points={points} width={400} height={300} label={label} /></div>;
  return <div className={`run-map ${className}`} role="group" aria-label={label}><div ref={box} className="run-map-canvas" />{follow && loose && <button type="button" className="run-map-back" onClick={() => setLoose(false)}><Crosshair size={18} />Follow me</button>}</div>;
}
