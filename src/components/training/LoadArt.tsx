import { useEffect, useId, useRef, type ReactNode } from "react";
import { animate, AnimatePresence, motion, useAnimationControls, transform, useMotionValue, useTransform, type TargetAndTransition } from "framer-motion";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { gearFor, oneHanded, plateList, poseFor, sidePlates, type Gear } from "@/lib/equipment";
import { BodyArt } from "./BodyArt";
import type { UnitSystem } from "@/lib/units";

/* Everything is drawn on the same 320 x 120 board, so every kind sits at the same size and the same height. */
const MID = 60, SPRING = { type: "spring", stiffness: 260, damping: 19 } as const, SOFT = { type: "spring", stiffness: 170, damping: 13 } as const;
/** Colour, height and thickness of each plate seen from the side. Competition colours, shared by the nearest pound plate. */
const PLATE: Record<number, [string, number, number]> = { 25: ["#c8202b", 92, 12], 20: ["#1c57d6", 92, 11], 15: ["#f0b400", 80, 10], 10: ["#178a49", 68, 9], 5: ["#eef1f4", 50, 8], 2.5: ["#c8202b", 40, 6], 1.25: ["#8b96a3", 32, 5] };
const POUND: Record<number, number> = { 45: 20, 35: 15, 25: 10, 10: 5, 5: 2.5, 2.5: 1.25 };
const look = (plate: number, units: UnitSystem) => PLATE[units === "imperial" ? POUND[plate] : plate];
/** The same plate keeps the same key when others come and go, so only what changed moves. */
const keyed = (plates: number[]) => { const seen: Record<number, number> = {}; return plates.map(plate => ({ plate, key: `${plate}-${seen[plate] = (seen[plate] ?? 0) + 1}` })); };

interface Shape { weight: number; units: UnitSystem; still: boolean; id: string; beat: number }
const kilos = (weight: number, units: UnitSystem) => weight / (units === "imperial" ? 2.2046 : 1);
/** Something that keeps going by itself, or stands still for people who asked for less movement. */
const loop = (still: boolean, duration: number, ease: "linear" | "easeInOut" = "linear") => still ? { duration: 0 } : { duration, repeat: Infinity, ease };
const turn = (angle: number, x: number, y: number) => `rotate(${angle} ${x} ${y})`;

/** Plays its own movement once each time a set is logged. */
function Kick({ beat, still, frames, time = .95, children }: { beat: number; still: boolean; frames: TargetAndTransition; time?: number; children: ReactNode }) {
  const go = useAnimationControls(), last = useRef(beat), play = useRef(frames); play.current = frames;
  useEffect(() => { if (beat > last.current && !still) void go.start({ ...play.current, transition: { duration: time, ease: "easeInOut" } }); last.current = beat; }, [beat, go, still, time]);
  return <motion.g animate={go}>{children}</motion.g>;
}

/** Turns or moves around an exact point of the drawing: for ever, or once each time a set is logged. */
function Pivot({ frames, time, still, beat, ease = "easeInOut", children }: { frames: string[]; time: number; still: boolean; beat?: number; ease?: "linear" | "easeInOut"; children: ReactNode }) {
  const box = useRef<SVGGElement>(null), last = useRef(beat ?? 0), shape = frames.join("|"), once = beat !== undefined;
  useEffect(() => {
    const go = !still && (!once || beat! > last.current); last.current = beat ?? 0; const steps = shape.split("|"), rest = once ? steps[0] : steps[Math.floor(steps.length / 2) - (steps.length > 2 ? 0 : 1)] ?? steps[0];
    if (!go) { if (still) box.current?.setAttribute("transform", rest); return; }
    const at = steps.map((_, index) => index), mix = transform(at, steps), play = animate(0, at, { duration: time, ease, ...(once ? {} : { repeat: Infinity }), onUpdate: value => box.current?.setAttribute("transform", mix(value)) });
    return () => play.stop();
  }, [beat, ease, once, shape, still, time]);
  return <g ref={box} transform={frames[0]}>{children}</g>;
}

/** One loaded end of a bar. Plates slide on from the outside, each a beat after the last, and the clip snaps in behind them. */
function Sleeve({ x, way, plates, room, units, still, small = 1 }: { x: number; way: 1 | -1; plates: number[]; room: number; units: UnitSystem; still: boolean; small?: number }) {
  const tight = Math.min(1, room / Math.max(1, plates.reduce((sum, plate) => sum + look(plate, units)[2] + 1.5, 0))); let reach = 0;
  const placed = keyed(plates).map(item => { const [fill, tall, thick] = look(item.plate, units), at = reach; reach += (thick + 1.5) * tight; return { ...item, fill, tall: tall * small, thick: thick * tight, at }; });
  return <g transform={`translate(${x} ${MID}) scale(${way} 1)`}>
    <AnimatePresence initial={false}>{placed.map(({ key, fill, tall, thick, at }, index) => <motion.g key={key} initial={still ? false : { x: at + 74, opacity: 0, rotate: 16 }} animate={{ x: at, opacity: 1, rotate: 0 }} exit={{ x: at + 74, y: -8, opacity: 0, rotate: 18 }} transition={still ? { duration: 0 } : { ...SPRING, delay: index * .045 }}>
      <rect y={-tall / 2} width={thick} height={tall} rx={Math.min(3, thick / 2)} fill={fill} stroke="rgb(0 0 0 / .32)" strokeWidth=".8" />
      <rect y={-tall / 2 + 6} width={thick} height="1.4" fill="rgb(0 0 0 / .22)" /><rect y={tall / 2 - 7.4} width={thick} height="1.4" fill="rgb(0 0 0 / .22)" /><rect y={-9} width={thick} height="18" fill="rgb(0 0 0 / .16)" />
      <rect x={thick * .18} y={-tall / 2 + 3} width={Math.max(1, thick * .17)} height={tall - 6} rx="1" fill="#fff" opacity=".36" /></motion.g>)}</AnimatePresence>
    <motion.g initial={false} animate={{ x: reach + 1 }} transition={still ? { duration: 0 } : { ...SPRING, delay: plates.length * .045 }}><rect y="-9" width="7" height="18" rx="2.2" fill="#5d6875" /><motion.rect key={plates.join()} x="1.500" width="4" height="9" rx="2" fill="hsl(var(--primary))" initial={still ? false : { y: -26 }} animate={{ y: -16 }} transition={{ type: "spring", stiffness: 500, damping: 14, delay: .22 }} /></motion.g>
  </g>;
}

/** The ends sag as it gets heavier, and the whole bar whips when a plate lands or the lift starts. */
function Bar({ weight, units, still, id, gear, beat }: Shape & { gear: Gear }) {
  const load = sidePlates(gear, weight, units)?.plates ?? [], sag = still || gear === "trap" || gear === "ez" ? 0 : Math.min(7, Math.max(0, kilos(weight, units) - 60) / 20), steel = `url(#${id}-steel)`, inner = gear === "ez" ? 96 : 92, smith = gear === "smith";
  const bend = useMotionValue(sag), was = useRef({ sag, beat, count: load.length });
  useEffect(() => {
    const before = was.current; was.current = { sag, beat, count: load.length }; if (still) { bend.set(0); return; }
    const lifted = beat > before.beat, whip = Math.min(5, 1.4 + sag * .7);
    const play = lifted ? animate(bend, [before.sag, sag + whip, sag + whip * .4, sag - whip * .7, sag + whip * .5, sag], { duration: 1.15, ease: "easeInOut" }) : animate(bend, before.count === load.length ? sag : [bend.get(), sag + 2.6, sag - 1.4, sag], { duration: .7, delay: .1 });
    return () => play.stop();
  }, [beat, bend, load.length, sag, still]);
  const shaft = useTransform(bend, value => `M96 ${60 + value} Q160 ${60 - value * 1.3} 224 ${60 + value}`);
  return <>
    {smith && <g fill="#5d6875"><rect x="104" y="4" width="6" height="112" rx="3" /><rect x="210" y="4" width="6" height="112" rx="3" /><rect x="96" y="112" width="128" height="5" rx="2.500" />{[20, 38, 82, 100].flatMap(y => [104, 210].map(x => <path key={`${x}${y}`} d={`M${x + 6} ${y} h7`} stroke="#8b96a3" strokeWidth="3" strokeLinecap="round" />))}</g>}
    <Kick beat={beat} still={still} frames={gear === "ez" ? { y: [0, 5, -16, -14, 0] } : gear === "trap" ? { y: [0, 6, -10, -10, 0] } : { y: [0, 9, -15, -13, 0] }}>
      <motion.g style={{ y: bend }}>
        <rect x="8" y="55.5" width={inner} height="9" rx="3" fill={steel} /><rect x={312 - inner} y="55.5" width={inner} height="9" rx="3" fill={steel} />
        <rect x="94" y="50" width="6" height="20" rx="2.5" fill="#76828f" /><rect x="220" y="50" width="6" height="20" rx="2.5" fill="#76828f" />
        <Sleeve x={92} way={-1} plates={load} room={74} units={units} still={still} small={gear === "ez" ? .82 : 1} /><Sleeve x={228} way={1} plates={load} room={74} units={units} still={still} small={gear === "ez" ? .82 : 1} />
      </motion.g>
      {gear === "ez" ? <><path d="M98 60 L118 60 L132 50 L146 66 L160 54 L174 66 L188 50 L202 60 L222 60" fill="none" stroke={steel} strokeWidth="6.5" strokeLinejoin="round" strokeLinecap="round" /><path d="M134 52.500 L144 64 M176 64 L186 52.500" stroke="#39434d" strokeWidth="7.500" strokeDasharray="2.200 1.600" /></>
        : gear === "trap" ? <g fill="none" stroke={steel} strokeWidth="6.5" strokeLinejoin="round"><path d="M100 60 L126 24 H194 L220 60 L194 96 H126 Z" /><path d="M134 24 V96 M186 24 V96" stroke="#39434d" strokeWidth="8" strokeDasharray="0 26 20 26" /></g>
        : <><motion.path fill="none" stroke={steel} strokeWidth="6" d={shaft} /><path d="M116 60 H142 M178 60 H204" stroke="rgb(0 0 0 / .3)" strokeWidth="5" strokeDasharray="1 1.600" /></>}
      {smith && <g fill="#39434d"><rect x="99" y="51" width="16" height="18" rx="4" /><rect x="205" y="51" width="16" height="18" rx="4" /><circle cx="107" cy="60" r="3" fill="#c4ced8" /><circle cx="213" cy="60" r="3" fill="#c4ced8" /></g>}
    </Kick>
  </>;
}

/** Heads swell with the weight, as they do along the rack. Logging a set curls one and then the other. */
function Dumbbells({ weight, units, still, id, single, beat }: Shape & { single: boolean }) {
  const size = Math.min(1, Math.sqrt(Math.max(0, kilos(weight, units))) / Math.sqrt(50)), wide = 14 + size * 24, tall = 30 + size * 46, move = still ? { duration: 0 } : SOFT;
  const one = (y: number, scale: number, front: boolean) => <Pivot beat={beat} still={still} time={front ? .8 : 1.3} frames={front ? [turn(0, 104, y), turn(-24, 104, y), turn(0, 104, y)] : [turn(0, 216, y), turn(0, 216, y), turn(20, 216, y), turn(0, 216, y)]}><g transform={`translate(160 ${y}) scale(${scale})`} opacity={front ? 1 : .55}>
    <rect x="-36" y="-5" width="72" height="10" rx="4" fill={`url(#${id}-steel)`} /><path d="M-26 -5 Q0 -9 26 -5 V5 Q0 9 -26 5 Z" fill={`url(#${id}-steel)`} />{[-20, -10, 0, 10, 20].map(x => <path key={x} d={`M${x - 3} -5 L${x + 3} 5 M${x + 3} -5 L${x - 3} 5`} stroke="#4b5661" strokeWidth=".9" />)}
    {([-1, 1] as const).map(way => <g key={way} transform={`translate(${way * 32} 0) scale(${way} 1)`}><motion.rect initial={false} animate={{ width: wide, height: tall, y: -tall / 2, rx: 6 + size * 3 }} transition={move} fill={`url(#${id}-iron)`} stroke="rgb(255 255 255 / .16)" />
      <motion.path initial={false} animate={{ d: `M3 ${-tall / 4} H${wide - 2} M3 ${tall / 4} H${wide - 2}` }} transition={move} stroke="rgb(255 255 255 / .13)" strokeWidth="1.4" /><motion.rect x="4" initial={false} animate={{ height: tall - 14, y: -tall / 2 + 7, width: 3 }} transition={move} rx="1.5" fill="hsl(var(--primary))" /></g>)}</g></Pivot>;
  return single ? one(MID, 1.12, true) : <>{one(34, .72, false)}{one(76, .96, true)}</>;
}

const BELL: [number, string][] = [[8, "#e0568f"], [12, "#1c57d6"], [16, "#f0b400"], [20, "#7a3fc4"], [24, "#178a49"], [28, "#e8701a"], [999, "#c8202b"]];
/** Rocks when you change it, and swings right through when a set is done. */
function Kettlebell({ weight, units, still, beat }: Shape) {
  const kg = kilos(weight, units), size = Math.min(1.1, .62 + Math.sqrt(Math.max(0, kg)) * .068), colour = weight > 0 ? BELL.find(([most]) => kg <= most + 1)![1] : "#6b7682", ink = colour === "#f0b400" ? "#1b1400" : "#fff";
  return <><motion.ellipse cx="160" cy="115" ry="3.500" fill="rgb(0 0 0 / .26)" initial={false} animate={{ rx: 34 * size }} />
    <Pivot beat={beat} still={still} time={1.5} frames={[turn(0, 160, -50), turn(20, 160, -50), turn(-27, 160, -50), turn(13, 160, -50), turn(-6, 160, -50), turn(0, 160, -50)]}><motion.g key={still ? "still" : weight} style={{ transformOrigin: "160px 14px" }} initial={still ? false : { rotate: -13 }} animate={{ rotate: 0 }} transition={{ type: "spring", stiffness: 130, damping: 6 }}>
      <motion.g style={{ transformOrigin: "160px 112px" }} initial={false} animate={{ scale: size }} transition={still ? { duration: 0 } : SOFT}>
        <path d="M138 62 C128 30 138 12 160 12 C182 12 192 30 182 62" fill="none" stroke="#8b96a3" strokeWidth="11" strokeLinecap="round" /><path d="M147 15 Q160 9 173 15" fill="none" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" opacity=".5" /><path d="M160 42 C189 42 200 62 200 80 C200 96 191 108 180 112 H140 C129 108 120 96 120 80 C120 62 131 42 160 42 Z" fill={colour} stroke="rgb(0 0 0 / .25)" />
        <path d="M124 92 C128 104 134 109 140 112 H180 C188 108 194 101 197 92 C180 101 142 101 124 92 Z" fill="rgb(0 0 0 / .2)" /><path d="M133 66 C137 57 144 53 152 51" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".45" />{weight > 0 && <text x="160" y="88" textAnchor="middle" fontSize="25" fontWeight="800" fill={ink}>{weight}</text>}</motion.g></motion.g></Pivot></>;
}

/** A number that shoots to 1 and comes back each time a set is logged. */
function usePull(beat: number, still: boolean, time = 1.1) {
  const pull = useMotionValue(0), last = useRef(beat);
  useEffect(() => { const go = beat > last.current && !still; last.current = beat; if (!go) return; const play = animate(pull, [0, 1, 1, 0], { duration: time, times: [0, .38, .5, 1], ease: "easeInOut" }); return () => play.stop(); }, [beat, pull, still, time]);
  return pull;
}
/** The pin drops to the weight, everything above it lifts, and a logged set pulls the handle right down. */
function Stack({ weight, units, still, id, beat }: Shape) {
  const base = units === "imperial" ? 10 : 5, rows = 12, each = [1, 2, 4, 8].map(n => n * base).find(n => weight <= n * rows) ?? Math.ceil(weight / rows), chosen = Math.min(rows, Math.ceil(weight / each - 1e-6)), lift = chosen ? 11 : 0, move = still ? { duration: 0 } : SOFT, top = 28;
  const pull = usePull(beat, still), up = useTransform(pull, value => value * -15), down = useTransform(pull, value => value * 30), cord = useTransform(pull, value => `M167 10 C214 10 236 20 244 ${46 + value * 30}`);
  const row = (at: number, on: boolean) => <motion.rect key={at} x="126" width="68" height="5" rx="1.3" initial={false} animate={{ y: top + 11 + at * 6.1 - (on ? lift : 0), fill: on ? "hsl(var(--primary))" : "#6b7682" }} transition={{ ...move, delay: still ? 0 : on ? (chosen - at) * .012 : 0 }} />;
  return <>
    <path d="M118 6 V114 M202 6 V114" stroke="#5d6875" strokeWidth="5" strokeLinecap="round" /><Pivot beat={beat} still={still} time={1.1} frames={[turn(0, 160, 10), turn(150, 160, 10), turn(0, 160, 10)]}><circle cx="160" cy="10" r="7" fill="none" stroke="#8b96a3" strokeWidth="3.5" /><path d="M160 4 V16" stroke="#8b96a3" strokeWidth="1.600" /></Pivot>
    <motion.path d={cord} fill="none" stroke="#8b96a3" strokeWidth="2.2" />
    <motion.g style={{ y: down }}><motion.g initial={false} animate={{ y: chosen ? -5 : 0 }} transition={move}><path d="M232 58 L244 46 L256 58 Z" fill="none" stroke="#8b96a3" strokeWidth="3" strokeLinejoin="round" /><rect x="225" y="57" width="38" height="7" rx="3.5" fill="hsl(var(--foreground) / .75)" /></motion.g></motion.g>
    {Array.from({ length: rows - chosen }, (_, i) => row(chosen + i, false))}
    <motion.g style={{ y: up }}><motion.path initial={false} animate={{ d: `M160 17 V${top + 11 - lift}` }} transition={move} stroke="#8b96a3" strokeWidth="2.2" />{Array.from({ length: chosen }, (_, i) => row(i, true))}
      <motion.g initial={false} animate={{ y: top + 13.5 + Math.max(0, chosen - 1) * 6.1 - lift, opacity: chosen ? 1 : 0 }} transition={move}><path d="M186 0 H206" stroke="#c9d1d9" strokeWidth="3" /><circle cx="209" r="5.5" fill="#f0b400" stroke="rgb(0 0 0 / .3)" /></motion.g></motion.g><rect x="112" y="112" width="96" height="5" rx="2.5" fill={`url(#${id}-steel)`} />
  </>;
}

/** Discs seen face on, sharing one peg. */
function Discs({ x, y, weight, units, still, scale = .36 }: { x: number; y: number; weight: number; units: UnitSystem; still: boolean; scale?: number }) {
  const plates = keyed(plateList(weight, units).plates.slice(0, 6));
  return <AnimatePresence initial={false}>{plates.map(({ key, plate }, index) => { const [fill, tall] = look(plate, units), r = tall * scale, at = x + index * 4 - plates.length * 2;
    return <motion.g key={key} initial={still ? false : { x: at + 60, y: y - 30, opacity: 0, rotate: 160 }} animate={{ x: at, y, opacity: 1, rotate: 0 }} exit={{ x: at + 60, y: y - 30, opacity: 0, rotate: 160 }} transition={still ? { duration: 0 } : { ...SPRING, delay: index * .04 }}><circle r={r} fill={fill} stroke="rgb(0 0 0 / .34)" /><circle r={r * .76} fill="none" stroke="rgb(0 0 0 / .2)" strokeWidth="2" /><path d={`M${-r * .55} 0 A${r * .55} ${r * .55} 0 0 1 0 ${-r * .55}`} fill="none" stroke="#fff" strokeWidth="2" opacity=".35" /><circle r={r * .2} fill="#c4ced8" stroke="rgb(0 0 0 / .35)" /></motion.g>; })}</AnimatePresence>;
}
/** A seat, a lever and plates on the arm. A logged set presses the arm up. */
function Machine({ weight, units, still, id, beat }: Shape) {
  return <><path d="M94 113 H226 M112 113 V22 M112 60 L96 113" fill="none" stroke="#5d6875" strokeWidth="6" strokeLinecap="round" /><rect x="118" y="42" width="10" height="46" rx="5" fill="hsl(var(--primary) / .75)" transform="rotate(-6 123 65)" /><rect x="120" y="88" width="42" height="9" rx="4.500" fill="hsl(var(--primary) / .75)" /><path d="M140 97 V113" stroke="#5d6875" strokeWidth="6" />
    <Pivot beat={beat} still={still} time={1.2} frames={[turn(0, 112, 26), turn(3, 112, 26), turn(-25, 112, 26), turn(-24, 112, 26), turn(0, 112, 26)]}><path d="M112 26 L212 58 M170 44.500 L160 72" fill="none" stroke={`url(#${id}-steel)`} strokeWidth="7" strokeLinecap="round" /><path d="M150 73 H174" stroke="hsl(var(--foreground) / .75)" strokeWidth="7" strokeLinecap="round" /><Discs x={204} y={56} weight={weight} units={units} still={still} /></Pivot>
    <circle cx="112" cy="26" r="7" fill="#8b96a3" /><circle cx="112" cy="26" r="2.500" fill="#1b2229" /></>;
}

/** Plates on a sled that rides up its rails when a set is done. */
function Sled({ weight, units, still, id, beat }: Shape) {
  let height = 0; const plates = keyed(plateList(weight, units).plates.slice(0, 9)).map(item => { const [fill, tall, thick] = look(item.plate, units), high = thick * .8; height += high + 1; return { ...item, fill, wide: tall * 1.12, high, y: 88 - height }; });
  return <g transform="rotate(-9 160 100)"><path d="M70 111 H250" stroke="#5d6875" strokeWidth="5" strokeLinecap="round" /><path d="M76 111 H246" stroke="#39434d" strokeWidth="2" strokeDasharray="3 7" />
    <Kick beat={beat} still={still} time={1.3} frames={{ x: [0, -7, 30, 28, 0] }}><path d="M92 101 H228" stroke={`url(#${id}-steel)`} strokeWidth="7" strokeLinecap="round" />{[106, 214].map(x => <circle key={x} cx={x} cy="106" r="5" fill="#39434d" stroke="#8b96a3" strokeWidth="1.500" />)}<path d="M218 98 V34 M218 34 H230" stroke="#76828f" strokeWidth="6" strokeLinecap="round" /><rect x="114" y="89" width="78" height="9" rx="3" fill="#39434d" /><rect x="149.500" y="22" width="7" height="68" rx="3" fill="#8b96a3" />
      <AnimatePresence initial={false}>{plates.map(({ key, fill, wide, high, y }, index) => <motion.rect key={key} x={153 - wide / 2} width={wide} height={high} rx="3" fill={fill} stroke="rgb(0 0 0 / .28)" strokeWidth=".8" initial={still ? false : { y: y - 60, opacity: 0 }} animate={{ y, opacity: 1 }} exit={{ y: y - 60, opacity: 0 }} transition={still ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 15, delay: index * .05 }} />)}</AnimatePresence></Kick></g>;
}

/** Slammed into the floor when a set is done, so it flattens and sends out a ring. */
function Ball({ weight, units, still, beat }: Shape) {
  const size = Math.min(1, .6 + kilos(weight, units) * .035);
  return <><motion.ellipse cx="160" cy="112" ry="4" fill="rgb(0 0 0 / .28)" initial={false} animate={{ rx: 38 * size }} />
    {!still && beat > 0 && <motion.ellipse key={beat} cx="160" cy="112" fill="none" stroke="hsl(var(--primary))" strokeWidth="2.500" initial={{ rx: 20, ry: 2, opacity: 0 }} animate={{ rx: [20, 34, 82], ry: [2, 3, 9], opacity: [0, .9, 0] }} transition={{ duration: .8, delay: .42, times: [0, .1, 1] }} />}
    <Pivot beat={beat} still={still} time={1.05} frames={["translate(0 0)", "translate(0 -34)", "translate(0 -36)", "translate(-22.400 24.200) scale(1.140 .780)", "translate(0 -9)", "translate(0 0)"]}><motion.g key={still ? "still" : weight} initial={still ? false : { y: -26 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 8 }}><motion.g style={{ transformOrigin: "160px 110px" }} initial={false} animate={{ scale: size }} transition={still ? { duration: 0 } : SOFT}>
      <circle cx="160" cy="62" r="48" fill="#39434d" stroke="rgb(255 255 255 / .18)" /><path d="M112 62 H208 M160 14 C132 38 132 86 160 110 M160 14 C188 38 188 86 160 110" fill="none" stroke="hsl(var(--primary))" strokeWidth="4" /><path d="M126 38 A42 42 0 0 1 150 21" fill="none" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" opacity=".3" />{weight > 0 && <><circle cx="160" cy="62" r="20" fill="hsl(var(--primary))" /><text x="160" y="69" textAnchor="middle" fontSize="20" fontWeight="800" fill="hsl(var(--primary-foreground))">{weight}</text></>}</motion.g></motion.g></Pivot></>;
}

/** Plates hung from a dip belt. They sway a little, and ride up with you when a set is done. */
function Hung({ weight, units, still, beat }: Shape) {
  const plates = keyed(plateList(weight, units).plates.slice(0, 5)), gap = Math.min(30, 110 / Math.max(1, plates.length));
  return <Kick beat={beat} still={still} time={1.2} frames={{ y: [0, 5, -15, -13, 0] }}><path d="M92 12 C120 26 200 26 228 12" fill="none" stroke="#39434d" strokeWidth="11" strokeLinecap="round" /><path d="M96 13.500 C122 26 198 26 224 13.500" fill="none" stroke="rgb(255 255 255 / .2)" strokeWidth="1.500" strokeDasharray="4 4" />
    <Pivot still={still} time={3.4} frames={[turn(-2.5, 160, 16), turn(2.5, 160, 16), turn(-2.5, 160, 16)]}><path d="M136 22 L160 48 L184 22" fill="none" stroke="#8b96a3" strokeWidth="3.500" strokeDasharray="5 3" />
      <AnimatePresence initial={false}>{plates.map(({ key, plate }, index) => { const [fill, tall] = look(plate, units), r = tall * .4, x = 160 + (index - (plates.length - 1) / 2) * gap;
        return <motion.g key={key} initial={still ? false : { x, y: 130, opacity: 0, rotate: -120 }} animate={{ x, y: 46 + r - 6, opacity: 1, rotate: 0 }} exit={{ x, y: 130, opacity: 0, rotate: 120 }} transition={still ? { duration: 0 } : SPRING}><circle r={r} fill={fill} stroke="rgb(0 0 0 / .32)" /><circle r={r * .74} fill="none" stroke="rgb(0 0 0 / .2)" strokeWidth="2" /><path d={`M${-r * .55} 0 A${r * .55} ${r * .55} 0 0 1 0 ${-r * .55}`} fill="none" stroke="#fff" strokeWidth="2" opacity=".35" /><circle r={r * .2} fill="hsl(var(--card))" stroke="rgb(0 0 0 / .35)" /></motion.g>; })}</AnimatePresence></Pivot></Kick>;
}

/** Thicker and longer with the pull. A logged set stretches it out and lets it snap back. */
function Band({ weight, units, still, beat }: Shape) {
  const kg = kilos(weight, units), reach = 58 + Math.min(1, kg / 45) * 50, thick = 7 + Math.min(1, kg / 45) * 9, move = still ? { duration: 0 } : { type: "spring", stiffness: 150, damping: 7 } as const, wide = (by: number) => `translate(${160 - 160 * by} ${60 - 60 * (2 - by)}) scale(${by} ${2 - by})`;
  return <Pivot beat={beat} still={still} time={1.25} frames={[wide(1), wide(1.32), wide(1.3), wide(.9), wide(1.05), wide(1)]}><motion.rect initial={false} animate={{ x: 160 - reach, width: reach * 2, y: 60 - 26 + (reach - 58) * .16, height: 52 - (reach - 58) * .32, strokeWidth: thick }} transition={move} rx="19" fill="none" stroke="hsl(var(--primary))" />
    <motion.path initial={false} animate={{ d: `M${174 - reach} ${35 + (reach - 58) * .16} H${146 + reach}` }} transition={move} stroke="#fff" strokeWidth="1.800" strokeLinecap="round" opacity=".4" />
    {([-1, 1] as const).map(way => <motion.g key={way} initial={false} animate={{ x: 160 + way * reach }} transition={move}><rect x="-6" y="34" width="12" height="52" rx="6" fill="#39434d" stroke="rgb(255 255 255 / .2)" />{[46, 54, 62, 70].map(y => <path key={y} d={`M-4 ${y} H4`} stroke="rgb(255 255 255 / .2)" />)}</motion.g>)}</Pivot>;
}

/* ------------------------------------------------ things without a weight. These keep moving by themselves. */
const wave = (phase: number, y: number) => { let line = `M66 ${y}`; for (let i = 1; i <= 24; i++) line += ` L${66 + i * 7.4} ${(y + Math.sin(i * .62 - phase) * Math.min(19, i * 1.500)).toFixed(1)}`; return line; };
function Ropes({ still }: Shape) {
  const steps = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(step => step * Math.PI / 4);
  return <><rect x="54" y="30" width="13" height="66" rx="5" fill="#5d6875" />{[44, 80].map((y, side) => <g key={y}><motion.path fill="none" stroke={side ? "hsl(var(--primary))" : "#8b96a3"} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" initial={{ d: wave(side * Math.PI, y) }} animate={{ d: still ? wave(side * Math.PI, y) : steps.map(step => wave(step + side * Math.PI, y)) }} transition={loop(still, .95)} /></g>)}</>;
}
function Skip({ still }: Shape) {
  const rope = (y: number) => `M112 70 C84 ${y} 236 ${y} 208 70`, tour = { duration: .85, times: [0, .5, 1] };
  return <><motion.path fill="none" stroke="hsl(var(--primary))" strokeWidth="4.500" strokeLinecap="round" initial={{ d: rope(-22) }} animate={{ d: still ? rope(-22) : [rope(134), rope(-26), rope(134)] }} transition={still ? { duration: 0 } : { ...tour, repeat: Infinity, ease: "easeInOut" }} />
    {([-1, 1] as const).map(way => <rect key={way} x={way < 0 ? 96 : 206} y="64" width="18" height="10" rx="5" fill="#39434d" stroke="rgb(255 255 255 / .2)" />)}
    <motion.g initial={false} animate={{ y: still ? 0 : [-15, 0, 0, -15] }} transition={still ? { duration: 0 } : { duration: .85, times: [0, .24, .76, 1], repeat: Infinity, ease: "easeInOut" }}>{[140, 164].map(x => <g key={x}><path d={`M${x} 104 V95 q0 -4 4 -4 h4 l3 5 6 3 q4 1 4 5 Z`} fill="hsl(var(--foreground) / .85)" /><path d={`M${x} 105 H${x + 21}`} stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" /></g>)}</motion.g><path d="M112 113 H208" stroke="#5d6875" strokeWidth="4" strokeLinecap="round" opacity=".6" /></>;
}
const Tread = () => <><circle cx="160" cy="62" r="40" fill="none" stroke="#2b333b" strokeWidth="22" /><circle cx="160" cy="62" r="49" fill="none" stroke="#4b5661" strokeWidth="5" strokeDasharray="6 5" /><circle cx="160" cy="62" r="30" fill="none" stroke="#5d6875" strokeWidth="2" /><path d="M128 40 A40 40 0 0 1 152 23" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".22" /></>;
function Tyre({ still, beat }: Shape) {
  return <><path d="M84 115 H236" stroke="#5d6875" strokeWidth="4" strokeLinecap="round" opacity=".6" /><Pivot beat={beat} still={still} time={1.5} frames={["translate(0 0) rotate(0 160 62)", "translate(34 0) rotate(40 160 62)", "translate(-30 0) rotate(-34 160 62)", "translate(0 0) rotate(0 160 62)"]}><Tread /></Pivot></>;
}
function Hammer({ still, id, beat }: Shape) {
  const swing = [turn(-8, 226, 104), turn(38, 226, 104), turn(-24, 226, 104), turn(-14, 226, 104), turn(-8, 226, 104)];
  return <><g transform="translate(22 61) scale(.5)"><Tread /></g><Pivot beat={beat} still={still} time={1.1} frames={swing}><path d="M226 104 L128 44" stroke="#b98a55" strokeWidth="7" strokeLinecap="round" /><g transform="rotate(31 128 44)"><rect x="112" y="22" width="26" height="44" rx="5" fill={`url(#${id}-iron)`} stroke="rgb(255 255 255 / .2)" /><path d="M116 28 H134" stroke="hsl(var(--primary))" strokeWidth="3" /></g></Pivot></>;
}
/** Rolls out and back, turning exactly as far as it travels. */
function Wheel({ still, id }: Shape) {
  const far = 44, round = far / 34 * 180 / Math.PI, at = (way: number) => `translate(${far * way} 0) rotate(${round * way} 160 72)`;
  return <><path d="M88 110 H232" stroke="#5d6875" strokeWidth="4" strokeLinecap="round" opacity=".6" /><Pivot still={still} time={3.2} frames={[at(-1), at(1), at(-1)]}><circle cx="160" cy="72" r="34" fill={`url(#${id}-iron)`} stroke="hsl(var(--primary))" strokeWidth="6" />{[0, 60, 120].map(angle => <path key={angle} d="M160 48 V96" stroke="rgb(255 255 255 / .22)" strokeWidth="5" strokeLinecap="round" transform={turn(angle, 160, 72)} />)}</Pivot>
    <Pivot still={still} time={3.2} frames={[`translate(${-far} 0)`, `translate(${far} 0)`, `translate(${-far} 0)`]}><rect x="146" y="65" width="28" height="14" rx="7" fill="#c4ced8" stroke="rgb(0 0 0 / .3)" /></Pivot></>;
}
function Foam({ still }: Shape) {
  const far = 38, at = (way: number) => `translate(${far * way} 0) rotate(${far / 38 * 57.3 * way} 160 70)`;
  return <><path d="M92 112 H228" stroke="#5d6875" strokeWidth="4" strokeLinecap="round" opacity=".6" /><Pivot still={still} time={3.6} frames={[at(-1), at(1), at(-1)]}><circle cx="160" cy="70" r="38" fill="hsl(var(--primary))" /><circle cx="160" cy="70" r="38" fill="none" stroke="rgb(0 0 0 / .3)" strokeWidth="7" strokeDasharray="13 7" /><circle cx="160" cy="70" r="15" fill="hsl(var(--card))" stroke="rgb(0 0 0 / .3)" strokeWidth="2" /></Pivot></>;
}
function GymBall({ still }: Shape) {
  const at = (y: number, flat: number) => `translate(${160 - 160 * (1 + flat)} ${112 - 112 * (1 - flat) + y}) scale(${1 + flat} ${1 - flat})`;
  return <><motion.ellipse cx="160" cy="113" ry="3.500" fill="rgb(0 0 0 / .28)" initial={false} animate={{ rx: still ? 34 : [38, 22, 38] }} transition={loop(still, 1.25, "easeInOut")} /><Pivot still={still} time={1.25} frames={still ? [at(0, 0)] : [at(0, .1), at(-17, -.03), at(0, .1)]}><circle cx="160" cy="69" r="43" fill="hsl(var(--primary) / .85)" /><path d="M120 54 Q160 70 200 54 M117 70 Q160 88 203 70 M123 88 Q160 104 197 88" fill="none" stroke="rgb(0 0 0 / .18)" strokeWidth="3" /><path d="M134 42 Q144 32 158 31" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".5" /></Pivot></>;
}
/** Wheels, belts and steps that never stop. */
function Cardio({ still, id, kind }: Shape & { kind: "bike" | "treadmill" | "stairs" | "elliptical" }) {
  const steel = `url(#${id}-steel)`, spin = (x: number, y: number) => [turn(0, x, y), turn(360, x, y)];
  if (kind === "bike") return <><path d="M92 113 H228" stroke="#5d6875" strokeWidth="5" strokeLinecap="round" /><Pivot still={still} time={.9} ease="linear" frames={spin(200, 78)}><circle cx="200" cy="78" r="27" fill={`url(#${id}-iron)`} stroke="hsl(var(--primary))" strokeWidth="5" />{[0, 60, 120].map(angle => <path key={angle} d="M200 56 V100" stroke="rgb(255 255 255 / .28)" strokeWidth="2.500" transform={turn(angle, 200, 78)} />)}</Pivot>
    <path d="M146 84 L132 40 M146 84 L200 78 M146 84 L196 40 L190 22 M146 84 L132 112 M200 105 V112" fill="none" stroke={steel} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><path d="M116 37 H146" stroke="hsl(var(--foreground) / .8)" strokeWidth="9" strokeLinecap="round" /><path d="M176 20 H200" stroke="hsl(var(--foreground) / .8)" strokeWidth="6" strokeLinecap="round" />
    <Pivot still={still} time={1.3} ease="linear" frames={spin(146, 84)}><path d="M146 84 V100 M146 84 V68" stroke="#c4ced8" strokeWidth="5" strokeLinecap="round" /><path d="M138 101 H154 M138 67 H154" stroke="hsl(var(--primary))" strokeWidth="5" strokeLinecap="round" /></Pivot></>;
  if (kind === "treadmill") return <><path d="M206 92 L222 22 M206 24 H228" stroke={steel} strokeWidth="7" strokeLinecap="round" /><g transform="rotate(-7 150 100)"><rect x="80" y="92" width="136" height="16" rx="8" fill="#2b333b" stroke="#5d6875" strokeWidth="3" /><motion.path d="M90 100 H208" stroke="hsl(var(--primary))" strokeWidth="4" strokeDasharray="12 10" initial={{ strokeDashoffset: 0 }} animate={{ strokeDashoffset: still ? 0 : 22 }} transition={loop(still, .5)} /></g><g transform="translate(-4 -8)"><BodyArt pose="run" still={still} small /></g></>;
  if (kind === "stairs") return <><path d="M214 112 V26 H232" fill="none" stroke={steel} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><clipPath id={`${id}-steps`}><rect x="84" y="16" width="126" height="98" /></clipPath><g clipPath={`url(#${id}-steps)`}><motion.g initial={{ x: 0, y: 0 }} animate={still ? { x: 0, y: 0 } : { x: -26, y: 20 }} transition={loop(still, 1.1)}>{[0, 1, 2, 3, 4, 5, 6].map(step => <g key={step}><rect x={84 + step * 26} y={106 - step * 20} width="28" height="9" rx="2.500" fill="hsl(var(--primary))" /><rect x={86 + step * 26} y={115 - step * 20} width="24" height="140" fill="#39434d" /></g>)}</motion.g></g></>;
  const oval = (start: number) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(step => { const angle = start + step * Math.PI / 4; return [Math.cos(angle) * 22, Math.sin(angle) * 9] as const; });
  return <><path d="M88 114 H232 M206 108 L214 26" stroke="#5d6875" strokeWidth="6" strokeLinecap="round" /><circle cx="204" cy="88" r="22" fill={`url(#${id}-iron)`} stroke="hsl(var(--primary))" strokeWidth="4" />{[0, Math.PI].map((start, side) => { const path = oval(start), xs = path.map(point => point[0]), ys = path.map(point => point[1]);
    return <motion.g key={side} opacity={side ? 1 : .55} initial={{ x: xs[0], y: ys[0] }} animate={still ? { x: xs[0], y: ys[0] } : { x: xs, y: ys }} transition={loop(still, 1.500)}><path d="M126 92 L204 88" stroke={steel} strokeWidth="6" strokeLinecap="round" /><path d="M118 88 H146" stroke="hsl(var(--foreground) / .8)" strokeWidth="8" strokeLinecap="round" /></motion.g>; })}{[-1, 1].map(way => <motion.path key={way} fill="none" stroke={steel} strokeWidth="6" strokeLinecap="round" opacity={way > 0 ? 1 : .55} initial={{ d: "M190 100 L176 24" }} animate={{ d: still ? "M190 100 L176 24" : [`M190 100 L${176 + way * 16} 24`, `M190 100 L${176 - way * 16} 24`, `M190 100 L${176 + way * 16} 24`] }} transition={loop(still, 1.500, "easeInOut")} />)}</>;
}

/** Bars need the full width. Everything else is framed closer, so it isn't lost in the space. */
const FRAME: Partial<Record<Gear, [number, number]>> = { stack: [100, 172], barbell: [0, 320], ez: [0, 320], trap: [0, 320], smith: [0, 320], band: [40, 240], ropes: [48, 204] };
/** The equipment itself, loaded with the weight on screen. Each kind moves in its own way when a set is logged. */
export default function LoadArt({ equipment, name, weight, units, gear: given, beat = 0, className = "" }: { equipment?: string; name?: string; weight: number; units: UnitSystem; gear?: Gear; beat?: number; className?: string }) {
  const { motionEnabled } = useSessionMotion(), gear = given ?? gearFor({ equipment, name }), shape: Shape = { weight, units, still: !motionEnabled, id: useId().replace(/:/g, ""), beat };
  const [from, across] = FRAME[gear] ?? [74, 172];
  const draw = () => {
    switch (gear) {
      case "dumbbell": return <Dumbbells {...shape} single={oneHanded(name)} />; case "kettlebell": return <Kettlebell {...shape} />; case "stack": return <Stack {...shape} />; case "machine": return <Machine {...shape} />;
      case "sled": return <Sled {...shape} />; case "ball": return <Ball {...shape} />; case "band": return <Band {...shape} />; case "plate": return <Hung {...shape} />;
      case "ropes": return <Ropes {...shape} />; case "skip": return <Skip {...shape} />; case "tyre": return <Tyre {...shape} />; case "hammer": return <Hammer {...shape} />; case "wheel": return <Wheel {...shape} />; case "foam": return <Foam {...shape} />; case "gymball": return <GymBall {...shape} />;
      case "bike": case "treadmill": case "stairs": case "elliptical": return <Cardio {...shape} kind={gear} />; case "body": return <BodyArt pose={poseFor(name)} still={shape.still} />;
      default: return <Bar {...shape} gear={gear} />;
    }
  };
  return <svg viewBox={`${from} 0 ${across} 120`} style={{ aspectRatio: `${across} / 120` }} className={`load-art ${className}`} data-gear={gear} aria-hidden="true">
    <defs><linearGradient id={`${shape.id}-steel`} x1="0" y1="0" x2="0" y2="120" gradientUnits="userSpaceOnUse" spreadMethod="reflect"><stop offset="0" stopColor="#8f9ba8" /><stop offset=".5" stopColor="#c4ced8" /><stop offset="1" stopColor="#7d8996" /></linearGradient><linearGradient id={`${shape.id}-iron`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#66727f" /><stop offset=".45" stopColor="#39434d" /><stop offset="1" stopColor="#262e36" /></linearGradient></defs>
    {draw()}
  </svg>;
}
