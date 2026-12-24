import { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { gearFor, oneHanded, plateList, sidePlates, type Gear } from "@/lib/equipment";
import type { UnitSystem } from "@/lib/units";

/* Everything is drawn on the same 320 x 120 board, so every kind sits at the same size and the same height. */
const MID = 60, SPRING = { type: "spring", stiffness: 260, damping: 19 } as const, SOFT = { type: "spring", stiffness: 170, damping: 13 } as const;
/** Colour, height and thickness of each plate seen from the side. Competition colours, shared by the nearest pound plate. */
const PLATE: Record<number, [string, number, number]> = { 25: ["#c8202b", 92, 12], 20: ["#1c57d6", 92, 11], 15: ["#f0b400", 80, 10], 10: ["#178a49", 68, 9], 5: ["#eef1f4", 50, 8], 2.5: ["#c8202b", 40, 6], 1.25: ["#8b96a3", 32, 5] };
const POUND: Record<number, number> = { 45: 20, 35: 15, 25: 10, 10: 5, 5: 2.5, 2.5: 1.25 };
const look = (plate: number, units: UnitSystem) => PLATE[units === "imperial" ? POUND[plate] : plate];
/** The same plate keeps the same key when others come and go, so only what changed moves. */
const keyed = (plates: number[]) => { const seen: Record<number, number> = {}; return plates.map(plate => ({ plate, key: `${plate}-${seen[plate] = (seen[plate] ?? 0) + 1}` })); };

interface Shape { weight: number; units: UnitSystem; still: boolean; id: string }

/** One loaded end of a bar. Plates slide on from the outside and the clip follows them. */
function Sleeve({ x, way, plates, room, units, still, small = 1 }: { x: number; way: 1 | -1; plates: number[]; room: number; units: UnitSystem; still: boolean; small?: number }) {
  const tight = Math.min(1, room / Math.max(1, plates.reduce((sum, plate) => sum + look(plate, units)[2] + 1.5, 0))); let reach = 0;
  const placed = keyed(plates).map(item => { const [fill, tall, thick] = look(item.plate, units), at = reach; reach += (thick + 1.5) * tight; return { ...item, fill, tall: tall * small, thick: thick * tight, at }; });
  return <g transform={`translate(${x} ${MID}) scale(${way} 1)`}>
    <AnimatePresence initial={false}>{placed.map(({ key, fill, tall, thick, at }) => <motion.g key={key} initial={still ? false : { x: at + 60, opacity: 0 }} animate={{ x: at, opacity: 1 }} exit={{ x: at + 60, opacity: 0 }} transition={still ? { duration: 0 } : SPRING}>
      <rect y={-tall / 2} width={thick} height={tall} rx={Math.min(3, thick / 2)} fill={fill} stroke="rgb(0 0 0 / .28)" strokeWidth=".8" /><rect x={thick * .2} y={-tall / 2 + 4} width={Math.max(1, thick * .16)} height={tall - 8} rx="1" fill="#fff" opacity=".34" /></motion.g>)}</AnimatePresence>
    <motion.rect y="-8" width="6" height="16" rx="2" fill="#5d6875" initial={false} animate={{ x: reach + 1 }} transition={still ? { duration: 0 } : SPRING} />
  </g>;
}

function Bar({ weight, units, still, id, gear }: Shape & { gear: Gear }) {
  const load = sidePlates(gear, weight, units)?.plates ?? [], heavy = weight / (units === "imperial" ? 2.2 : 1), dip = still ? 0 : Math.min(6, Math.max(0, heavy - 70) / 22), steel = `url(#${id}-steel)`, inner = gear === "ez" ? 96 : 92;
  const grip = gear === "ez" ? "M98 60 L118 60 L132 50 L146 66 L160 54 L174 66 L188 50 L202 60 L222 60" : "";
  return <>
    {gear === "smith" && <g fill="#5d6875"><rect x="104" y="6" width="6" height="108" rx="3" /><rect x="210" y="6" width="6" height="108" rx="3" />{[22, 42, 78, 98].flatMap(y => [104, 210].map(x => <circle key={`${x}${y}`} cx={x + 3} cy={y} r="1.6" fill="#1b2229" />))}</g>}
    <rect x="8" y="55.5" width={inner} height="9" rx="3" fill={steel} /><rect x={312 - inner} y="55.5" width={inner} height="9" rx="3" fill={steel} />
    {gear === "ez" ? <path d={grip} fill="none" stroke={steel} strokeWidth="6.5" strokeLinejoin="round" strokeLinecap="round" />
      : gear === "trap" ? <g fill="none" stroke={steel} strokeWidth="6.5" strokeLinejoin="round"><path d="M100 60 L126 24 H194 L220 60 L194 96 H126 Z" /><path d="M134 24 V96 M186 24 V96" stroke="#39434d" strokeWidth="8" strokeDasharray="0 26 20 26" /></g>
      : <motion.path fill="none" stroke={steel} strokeWidth="6" initial={false} animate={{ d: `M96 60 Q160 ${60 - dip * 2} 224 60` }} transition={still ? { duration: 0 } : SOFT} />}
    {gear === "smith" && <g fill="#39434d"><rect x="99" y="52" width="16" height="16" rx="4" /><rect x="205" y="52" width="16" height="16" rx="4" /></g>}
    <rect x="94" y="50" width="6" height="20" rx="2.5" fill="#76828f" /><rect x="220" y="50" width="6" height="20" rx="2.5" fill="#76828f" />
    <Sleeve x={92} way={-1} plates={load} room={74} units={units} still={still} small={gear === "ez" ? .82 : 1} /><Sleeve x={228} way={1} plates={load} room={74} units={units} still={still} small={gear === "ez" ? .82 : 1} />
  </>;
}

/** Heads swell with the weight, as they do along the rack. */
function Dumbbells({ weight, units, still, id, single }: Shape & { single: boolean }) {
  const kg = weight / (units === "imperial" ? 2.2046 : 1), size = Math.min(1, Math.sqrt(Math.max(0, kg)) / Math.sqrt(50)), wide = 14 + size * 24, tall = 30 + size * 46, move = still ? { duration: 0 } : SOFT;
  const one = (y: number, scale: number, front: boolean) => <g transform={`translate(160 ${y}) scale(${scale})`} opacity={front ? 1 : .55}>
    <rect x="-36" y="-5" width="72" height="10" rx="4" fill={`url(#${id}-steel)`} />{[-20, -10, 0, 10, 20].map(x => <path key={x} d={`M${x - 3} -4 L${x + 3} 4`} stroke="#4b5661" strokeWidth="1.2" />)}
    {([-1, 1] as const).map(way => <g key={way} transform={`translate(${way * 32} 0) scale(${way} 1)`}><motion.rect initial={false} animate={{ width: wide, height: tall, y: -tall / 2, rx: 6 + size * 3 }} transition={move} fill={`url(#${id}-iron)`} stroke="rgb(255 255 255 / .16)" />
      <motion.rect x="4" initial={false} animate={{ height: tall - 14, y: -tall / 2 + 7, width: 3 }} transition={move} rx="1.5" fill="hsl(var(--primary))" /></g>)}</g>;
  return single ? one(MID, 1.12, true) : <>{one(34, .72, false)}{one(76, .96, true)}</>;
}

const BELL: [number, string][] = [[8, "#e0568f"], [12, "#1c57d6"], [16, "#f0b400"], [20, "#7a3fc4"], [24, "#178a49"], [28, "#e8701a"], [999, "#c8202b"]];
function Kettlebell({ weight, units, still }: Shape) {
  const kg = weight / (units === "imperial" ? 2.2046 : 1), size = Math.min(1.1, .62 + Math.sqrt(Math.max(0, kg)) * .068), colour = weight > 0 ? BELL.find(([most]) => kg <= most + 1)![1] : "#6b7682", ink = ["#f0b400"].includes(colour) ? "#1b1400" : "#fff";
  return <motion.g key={still ? "still" : weight} style={{ transformOrigin: "160px 14px" }} initial={still ? false : { rotate: -13 }} animate={{ rotate: 0 }} transition={{ type: "spring", stiffness: 130, damping: 6 }}>
    <motion.g style={{ transformOrigin: "160px 112px" }} initial={false} animate={{ scale: size }} transition={still ? { duration: 0 } : SOFT}>
      <path d="M138 62 C128 30 138 12 160 12 C182 12 192 30 182 62" fill="none" stroke="#8b96a3" strokeWidth="11" strokeLinecap="round" /><path d="M160 42 C189 42 200 62 200 80 C200 96 191 108 180 112 H140 C129 108 120 96 120 80 C120 62 131 42 160 42 Z" fill={colour} stroke="rgb(0 0 0 / .25)" />
      <path d="M133 66 C137 57 144 53 152 51" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".45" />{weight > 0 && <text x="160" y="90" textAnchor="middle" fontSize="25" fontWeight="800" fill={ink}>{weight}</text>}</motion.g></motion.g>;
}

/** The pin drops to the weight, and everything above it lifts. */
function Stack({ weight, units, still, id }: Shape) {
  const base = units === "imperial" ? 10 : 5, rows = 12, each = [1, 2, 4, 8].map(n => n * base).find(n => weight <= n * rows) ?? Math.ceil(weight / rows), chosen = Math.min(rows, Math.ceil(weight / each - 1e-6)), lift = chosen ? 11 : 0, move = still ? { duration: 0 } : SOFT, top = 28;
  return <>
    <path d="M118 6 V114 M202 6 V114" stroke="#5d6875" strokeWidth="5" strokeLinecap="round" /><circle cx="160" cy="10" r="7" fill="none" stroke="#8b96a3" strokeWidth="3.5" /><path d="M167 10 C214 10 236 20 244 46" fill="none" stroke="#8b96a3" strokeWidth="2.2" />
    <motion.g initial={false} animate={{ y: chosen ? -5 : 0 }} transition={move}><path d="M232 58 L244 46 L256 58 Z" fill="none" stroke="#8b96a3" strokeWidth="3" strokeLinejoin="round" /><rect x="225" y="57" width="38" height="7" rx="3.5" fill="hsl(var(--foreground) / .75)" /></motion.g>
    <motion.path initial={false} animate={{ d: `M160 17 V${top + 11 - lift}` }} transition={move} stroke="#8b96a3" strokeWidth="2.2" />
    {Array.from({ length: rows }, (_, row) => <motion.rect key={row} x="126" width="68" height="5" rx="1.3" initial={false} animate={{ y: top + 11 + row * 6.1 - (row < chosen ? lift : 0), fill: row < chosen ? "hsl(var(--primary))" : "#6b7682" }} transition={{ ...move, delay: still ? 0 : row < chosen ? (chosen - row) * .012 : 0 }} />)}
    <motion.g initial={false} animate={{ y: top + 13.5 + Math.max(0, chosen - 1) * 6.1 - lift, opacity: chosen ? 1 : 0 }} transition={move}><path d="M186 0 H206" stroke="#c9d1d9" strokeWidth="3" /><circle cx="209" r="5.5" fill="#f0b400" stroke="rgb(0 0 0 / .3)" /></motion.g><rect x="112" y="112" width="96" height="5" rx="2.5" fill={`url(#${id}-steel)`} />
  </>;
}

/** Plates dropped flat over the sled's post. */
function Sled({ weight, units, still, id }: Shape) {
  let height = 0; const plates = keyed(plateList(weight, units).plates.slice(0, 9)).map(item => { const [fill, tall, thick] = look(item.plate, units), high = thick * .8; height += high + 1; return { ...item, fill, wide: tall * 1.12, high, y: 88 - height }; });
  return <><path d="M84 104 H236 M96 104 L84 92 M224 104 L236 92" stroke={`url(#${id}-steel)`} strokeWidth="8" strokeLinecap="round" /><path d="M206 98 V28 M206 28 H218" stroke="#76828f" strokeWidth="6" strokeLinecap="round" /><rect x="114" y="89" width="78" height="9" rx="3" fill="#39434d" /><rect x="149.500" y="22" width="7" height="68" rx="3" fill="#8b96a3" />
    <AnimatePresence initial={false}>{plates.map(({ key, fill, wide, high, y }) => <motion.rect key={key} x={153 - wide / 2} width={wide} height={high} rx="3" fill={fill} stroke="rgb(0 0 0 / .28)" strokeWidth=".8" initial={still ? false : { y: y - 60, opacity: 0 }} animate={{ y, opacity: 1 }} exit={{ y: y - 60, opacity: 0 }} transition={still ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 17 }} />)}</AnimatePresence></>;
}

function Ball({ weight, units, still }: Shape) {
  const kg = weight / (units === "imperial" ? 2.2046 : 1), size = Math.min(1, .6 + kg * .035);
  return <><motion.ellipse cx="160" cy="112" ry="4" fill="rgb(0 0 0 / .28)" initial={false} animate={{ rx: 38 * size }} /><motion.g key={still ? "still" : weight} initial={still ? false : { y: -26 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 8 }}><motion.g style={{ transformOrigin: "160px 110px" }} initial={false} animate={{ scale: size }} transition={still ? { duration: 0 } : SOFT}>
    <circle cx="160" cy="62" r="48" fill="#39434d" stroke="rgb(255 255 255 / .18)" /><path d="M112 62 H208 M160 14 C132 38 132 86 160 110 M160 14 C188 38 188 86 160 110" fill="none" stroke="hsl(var(--primary))" strokeWidth="4" />{weight > 0 && <><circle cx="160" cy="62" r="20" fill="hsl(var(--primary))" /><text x="160" y="69" textAnchor="middle" fontSize="20" fontWeight="800" fill="hsl(var(--primary-foreground))">{weight}</text></>}</motion.g></motion.g></>;
}

/** Plates seen face on, hung from a dip belt. */
function Hung({ weight, units, still }: Shape) {
  const plates = keyed(plateList(weight, units).plates.slice(0, 5)), gap = Math.min(30, 110 / Math.max(1, plates.length));
  return <><path d="M92 12 C120 26 200 26 228 12" fill="none" stroke="#39434d" strokeWidth="11" strokeLinecap="round" /><path d="M136 22 L160 48 L184 22" fill="none" stroke="#8b96a3" strokeWidth="3.500" strokeDasharray="5 3" />
    <AnimatePresence initial={false}>{plates.map(({ key, plate }, index) => { const [fill, tall] = look(plate, units), r = tall * .4, x = 160 + (index - (plates.length - 1) / 2) * gap;
      return <motion.g key={key} initial={still ? false : { x, y: 130, opacity: 0 }} animate={{ x, y: 46 + r - 6, opacity: 1 }} exit={{ x, y: 130, opacity: 0 }} transition={still ? { duration: 0 } : SPRING}><circle r={r} fill={fill} stroke="rgb(0 0 0 / .32)" /><circle r={r * .74} fill="none" stroke="rgb(0 0 0 / .2)" strokeWidth="2" /><circle r={r * .2} fill="hsl(var(--card))" stroke="rgb(0 0 0 / .35)" /></motion.g>; })}</AnimatePresence></>;
}

function Band({ weight, units, still }: Shape) {
  const kg = weight / (units === "imperial" ? 2.2046 : 1), reach = 58 + Math.min(1, kg / 45) * 62, thick = 7 + Math.min(1, kg / 45) * 9, move = still ? { duration: 0 } : { type: "spring", stiffness: 150, damping: 7 } as const;
  return <><motion.rect initial={false} animate={{ x: 160 - reach, width: reach * 2, y: 60 - 26 + (reach - 58) * .16, height: 52 - (reach - 58) * .32, strokeWidth: thick }} transition={move} rx="19" fill="none" stroke="hsl(var(--primary))" />
    {([-1, 1] as const).map(way => <motion.g key={way} initial={false} animate={{ x: 160 + way * reach }} transition={move}><rect x="-6" y="34" width="12" height="52" rx="6" fill="#39434d" stroke="rgb(255 255 255 / .2)" /></motion.g>)}</>;
}

/** The equipment itself, loaded with the weight on screen. It lifts once each time a set is logged. */
export default function LoadArt({ equipment, name, weight, units, beat = 0, className = "" }: { equipment?: string; name?: string; weight: number; units: UnitSystem; beat?: number; className?: string }) {
  const { motionEnabled } = useSessionMotion(), gear = gearFor({ equipment, name }), lift = useAnimationControls(), last = useRef(beat), shape: Shape = { weight, units, still: !motionEnabled, id: useId().replace(/:/g, "") };
  useEffect(() => { if (beat > last.current && motionEnabled) void lift.start({ y: [0, 5, -13, 0], transition: { duration: .75, times: [0, .18, .52, 1], ease: "easeInOut" } }); last.current = beat; }, [beat, lift, motionEnabled]);
  // Bars need the full width. Everything else is framed closer, so it isn't lost in the space.
  const [from, across] = gear === "stack" ? [100, 172] : ["dumbbell", "kettlebell", "sled", "ball", "plate"].includes(gear) ? [74, 172] : [0, 320];
  return <svg viewBox={`${from} 0 ${across} 120`} style={{ aspectRatio: `${across} / 120` }} className={`load-art ${className}`} data-gear={gear} aria-hidden="true">
    <defs><linearGradient id={`${shape.id}-steel`} x1="0" y1="0" x2="0" y2="120" gradientUnits="userSpaceOnUse" spreadMethod="reflect"><stop offset="0" stopColor="#8f9ba8" /><stop offset=".5" stopColor="#c4ced8" /><stop offset="1" stopColor="#7d8996" /></linearGradient><linearGradient id={`${shape.id}-iron`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#66727f" /><stop offset=".45" stopColor="#39434d" /><stop offset="1" stopColor="#262e36" /></linearGradient></defs>
    <motion.g animate={lift}>{gear === "dumbbell" ? <Dumbbells {...shape} single={oneHanded(name)} /> : gear === "kettlebell" ? <Kettlebell {...shape} /> : gear === "stack" ? <Stack {...shape} /> : gear === "sled" ? <Sled {...shape} /> : gear === "ball" ? <Ball {...shape} /> : gear === "band" ? <Band {...shape} /> : gear === "plate" ? <Hung {...shape} /> : <Bar {...shape} gear={gear} />}</motion.g>
  </svg>;
}
