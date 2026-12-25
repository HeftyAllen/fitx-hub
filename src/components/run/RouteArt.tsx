import { useId, useMemo } from "react";
import { motion } from "framer-motion";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { decodeLine, fitTo, type Place, type Point } from "@/lib/run/geo";
import { heat } from "@/lib/run/stats";
import "./run.css";

/** From a slow blue through green to a quick amber. The same three colours everywhere a pace is shown. */
export const heatColour = (part: number) => part < .5 ? `color-mix(in oklab, hsl(var(--run-slow)), hsl(var(--run-mid)) ${Math.round(part * 200)}%)` : `color-mix(in oklab, hsl(var(--run-mid)), hsl(var(--run-fast)) ${Math.round((part - .5) * 200)}%)`;
const path = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

/** A run without a route still went somewhere: round and round. Laps of a 400 m track, brighter with every one. */
function Laps({ metres, width, height }: { metres: number; width: number; height: number }) {
  const laps = Math.max(1, metres / 400), w = Math.min(width * .72, height * 1.35), h = w * .52, x = (width - w) / 2, y = (height - h) / 2, lanes = Math.min(4, Math.ceil(laps / 6)), shape = (inset: number) => `M${x + h / 2} ${y + inset}H${x + w - h / 2}A${h / 2 - inset} ${h / 2 - inset} 0 0 1 ${x + w - h / 2} ${y + h - inset}H${x + h / 2}A${h / 2 - inset} ${h / 2 - inset} 0 0 1 ${x + h / 2} ${y + inset}Z`;
  return <>{Array.from({ length: 4 }, (_, i) => <path key={i} d={shape(i * h * .085)} className={i < lanes ? "route-line" : "route-ghost"} style={i < lanes ? { stroke: heatColour(.25 + i * .22) } : undefined} />)}</>;
}

/** The line someone ran, drawn as a drawing: no streets, no place names, north at the top. */
export default function RouteArt({ line, points, metres = 0, width = 200, height = 200, draw = false, label, className = "" }: { line?: string | Place[]; /** The full run, to colour it by speed. */ points?: Point[]; metres?: number; width?: number; height?: number; draw?: boolean; label?: string; className?: string }) {
  const id = useId(), { motionEnabled } = useSessionMotion(), places = useMemo(() => points?.length ? points : typeof line === "string" ? decodeLine(line) : line ?? [], [line, points]);
  const drawn = useMemo(() => fitTo(places, width, height, Math.min(width, height) * .13), [places, width, height]), pieces = useMemo(() => points?.length ? heat(points) : [], [points]), moving = draw && motionEnabled, thick = Math.max(2.4, Math.min(width, height) * .021);
  const whole = path(drawn), start = drawn[0], end = drawn.at(-1);
  return <svg viewBox={`0 0 ${width} ${height}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={`route-art ${className}`} style={{ ["--thick" as string]: thick }}>
    {drawn.length < 2 ? <Laps metres={metres} width={width} height={height} /> : <>
      <path d={whole} className="route-glow" />
      {/* Coloured pieces are uncovered by one long stroke, so the line grows like it did under someone's feet. */}
      <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}><motion.path d={whole} fill="none" stroke="#fff" strokeWidth={thick * 1.7} strokeLinecap="round" strokeLinejoin="round" initial={moving ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: moving ? 2.4 : 0, ease: [.35, .1, .25, 1] }} /></mask>
      <g mask={`url(#${id}-m)`}>{pieces.length ? pieces.map((piece, i) => <path key={i} d={path(drawn.slice(piece.from, piece.to + 1))} className="route-line" style={{ stroke: heatColour(piece.heat) }} />) : <path d={whole} className="route-line" />}</g>
      <circle cx={start[0]} cy={start[1]} r={thick * 1.05} className="route-start" />
      <motion.circle cx={end![0]} cy={end![1]} r={thick * 1.7} className="route-end" initial={moving ? { scale: 0 } : false} animate={{ scale: 1 }} transition={{ delay: moving ? 2.1 : 0, type: "spring", stiffness: 300, damping: 14 }} />
    </>}
  </svg>;
}

/** Every way out of the door someone has ever taken, all leaving from the same spot. */
export function AllRoutes({ lines }: { lines: string[] }) {
  const paths = useMemo(() => {
    const flat = lines.map(text => decodeLine(text)).filter(line => line.length > 1).slice(0, 40).map(line => { const wide = Math.cos(line[0].lat * Math.PI / 180); return line.map(point => [(point.lng - line[0].lng) * wide, line[0].lat - point.lat] as [number, number]); });
    const reach = flat.map(line => Math.max(...line.map(([x, y]) => Math.hypot(x, y)))).sort((a, b) => a - b), scale = 330 / (reach[Math.floor(reach.length * .7)] || 1); return flat.map(line => path(line.map(([x, y]) => [x * scale, y * scale])));
  }, [lines]);
  return <svg aria-hidden="true" viewBox="-400 -300 800 600" preserveAspectRatio="xMidYMid slice" className="all-routes">{paths.map((d, i) => <path key={i} d={d} style={{ opacity: Math.max(.16, .75 - i * .06) }} />)}</svg>;
}
