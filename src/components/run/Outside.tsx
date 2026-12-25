import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import type { Sport } from "@/lib/run/tracker";
import Figure from "./Figure";
import { SPEED, STRIDE, strike } from "./figure";
import { FLOOR, heightAt, hourOf, ridge, SUMMITS, type Course } from "./scenery";

const STARS = [[.06, .3], [.14, .62], [.23, .16], [.31, .46], [.4, .1], [.47, .55], [.56, .24], [.64, .5], [.71, .12], [.79, .4], [.9, .58], [.96, .2]];
/** What stands on the hills. Only shapes, so it stays behind the plan. */
function Things({ sport, width, height, from, night, moving }: { sport: Sport; width: number; height: number; from: number; night: boolean; moving: boolean }) {
  const on = (layer: "far" | "mid", t: number) => heightAt(sport, layer, t * width, width, height, from), few = width < 560, take = <T,>(list: T[]) => few ? list.filter((_, i) => i % 2 === 0) : list;
  if (sport === "run") return <>{take([[.07, 21], [.13, 15], [.29, 18], [.44, 24], [.5, 16], [.66, 20], [.83, 26], [.89, 17], [.965, 21]]).map(([t, size]) => <g key={t} transform={`translate(${t * width} ${on("mid", t) + 3})`}><path d={`M0 0V${-size * 1.2}`} className="land-trunk" /><circle cy={-size * 1.55} r={size * .82} className="land-tree" /></g>)}</>;
  if (sport === "hike") return <><g className="land-snow">{SUMMITS.map(([at]) => { const x = at * width, y = on("far", at), w = width * .032, down = on("far", at + .032) - y; return <path key={at} d={`M${x - w} ${y + down}L${x} ${y}L${x + w} ${y + down}L${x + w * .45} ${y + down * .72}L${x + w * .1} ${y + down * 1.12}L${x - w * .4} ${y + down * .7}Z`} />; })}</g>
    {take([.05, .085, .12, .31, .345, .4, .56, .585, .62, .86, .89, .93]).map((t, i) => { const h = 26 + i * 7 % 15; return <path key={t} d={`M${t * width} ${on("mid", t) - h}l${h * .32} ${h + 5}h${-h * .64}Z`} className="land-tree" />; })}</>;
  if (sport === "walk") return <>{take([[.05, 44, 26], [.12, 36, 34], [.3, 46, 28], [.37, 34, 40], [.52, 48, 27], [.6, 38, 35], [.76, 46, 30], [.835, 34, 42], [.94, 46, 28]]).map(([t, w, h]) => { const x = t * width, y = on("mid", t) + 5; return <g key={t} transform={`translate(${x} ${y})`}><path d={`M${-w / 2} 0V${-h}L0 ${-h - w * .42}L${w / 2} ${-h}V0Z`} className="land-tree" /><path d={`M${-w * .28} ${-h * .72}h${w * .2}v${w * .22}h${-w * .2}ZM${w * .08} ${-h * .72}h${w * .2}v${w * .22}h${-w * .2}Z`} className={night ? "land-window is-lit" : "land-window"} /></g>; })}</>;
  if (sport === "ride") return <>{take([[.36, 46], [.52, 36], [.7, 50], [.88, 40]]).map(([t, h], i) => <g key={t} transform={`translate(${t * width} ${on("far", t) + 2})`}><path d={`M-1.6 0L-.8 ${-h}H.8L1.6 0Z`} className="land-post" /><g transform={`translate(0 ${-h})`}><g className={moving ? "land-blades" : ""} style={{ animationDuration: `${6 + i * 1.3}s` }}>{[20, 140, 260].map(turn => <path key={turn} d={`M0 0L${h * .035} ${-h * .12}L0 ${-h * .5}L${-h * .02} ${-h * .1}Z`} transform={`rotate(${turn})`} className="land-post" />)}</g></g></g>)}</>;
  const floor = height - FLOOR, w = Math.min(120, width * .15), gap = w * .18; return <g className="land-panes">{Array.from({ length: Math.ceil(width / (w + gap)) + 1 }, (_, i) => <rect key={i} x={i * (w + gap) - w * .4} y={floor - Math.min(150, height * .62)} width={w} height={Math.min(118, height * .48)} rx={5} />)}</g>;
}

/**
 * The world outside, and the plan laid out on the ground in it. Whoever is going does it once in front of you, then waits.
 * It is decoration: everything it shows is also said in words above it.
 */
export default function Outside({ sport, course, play, children }: { sport: Sport; course: Course; /** Changes whenever the plan does. */ play: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), me = useRef<SVGGElement>(null), rival = useRef<SVGGElement>(null), trail = useRef<SVGPathElement>(null), belt = useRef<SVGPathElement>(null), { motionEnabled } = useSessionMotion(), [{ width, height }, setSize] = useState({ width: 0, height: 0 }), [again, setAgain] = useState(0);
  useLayoutEffect(() => { const el = box.current!; const read = () => setSize(old => old.width === el.clientWidth && old.height === el.clientHeight ? old : { width: el.clientWidth, height: el.clientHeight }); read(); const watch = new ResizeObserver(read); watch.observe(el); return () => watch.disconnect(); }, []);
  const hour = hourOf(new Date(Date.now()).getHours()), small = width < 560, from = small ? 122 : 174, to = Math.max(from + 60, width - (small ? 34 : 62)), indoors = sport === "treadmill", turn = course.open ? from + (to - from) * .86 : to, stand = indoors ? from + (width - from) * .5 : from + 16;
  const y = useMemo(() => (x: number) => heightAt(sport, "near", x, width, height, from), [sport, width, height, from]), along = (part: number) => from + (to - from) * part;
  const stretch = (a: number, b: number) => { const steps = Math.max(2, Math.ceil((b - a) / 7)); return Array.from({ length: steps + 1 }, (_, i) => { const x = a + (b - a) * i / steps; return `${i ? "L" : "M"}${x.toFixed(1)} ${y(x).toFixed(1)}`; }).join(""); };

  useEffect(() => {
    if (!width) return; const span = turn - stand, pace = SPEED[sport], cycle = STRIDE[sport] / (Math.PI * 2), rideFast = sport === "ride";
    const place = (group: SVGGElement | null, x: number, phase: number, effort: number, joy = 0, back = false, up = 0) => { if (!group) return; const tilt = rideFast ? Math.atan2(y(x + 16) - y(x - 16), 32) * 57.3 : 0; group.setAttribute("transform", `translate(${x.toFixed(1)} ${((indoors ? height - FLOOR - 15 : y(x) - 2) - up).toFixed(1)}) rotate(${tilt.toFixed(1)}) scale(${back ? -1 : 1} 1)`); strike(group, sport, phase, effort, joy); };
    const uncover = (part: number) => trail.current?.style.setProperty("stroke-dashoffset", String(1 - part));
    if (!motionEnabled) { place(me.current, indoors ? stand : stand + span * .42, 1.1, 1); place(rival.current, stand + span * .3, 2.2, 1); uncover(1); return; }
    let frame = 0, last = 0, gone = 0, other = 0, clock = 0, after = 0; place(me.current, stand, 0, 0); place(rival.current, stand - 12, 0, 0); uncover(0);
    const whole = indoors ? pace * 9 : course.open ? span * 2 : span;
    const tick = (now: number) => {
      const step = Math.min(.05, last ? (now - last) / 1000 : 0); last = now; clock += step;
      if (clock > .75) {
        const off = Math.min(1, (clock - .75) / .4), close = Math.min(1, (whole - gone) / 26); gone = Math.min(whole, gone + pace * step * Math.max(.12, off * Math.min(1, close + .25))); if (gone >= whole) after += step;
        const home = course.open && !indoors && gone > span, x = indoors ? stand : home ? turn - (gone - span) : stand + gone, effort = after ? Math.max(0, 1 - after / .25) : off, joy = !after || indoors || course.open || rideFast ? 0 : after < 1.5 ? Math.min(1, after / .2) : Math.max(0, 1 - (after - 1.5) / .3);
        place(me.current, x, gone / cycle, effort, joy, home && !after, joy && after < .9 ? Math.abs(Math.sin(after * 7)) * 9 : 0); uncover(indoors ? 1 : home ? 1 : Math.min(1, (stand + gone - from) / (turn - from)));
        belt.current?.style.setProperty("stroke-dashoffset", String(gone % 24)); if (course.rival) { other = Math.min(span - 30, other + pace * .9 * step * off); place(rival.current, stand - 12 + other, other / cycle + 2, other >= span - 30 ? 0 : off); }
      }
      if (after < 2 || (course.rival && other < span - 30)) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  // `play` stands for everything about the plan that should start it over.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, sport, width, height, motionEnabled, again]);

  const land = { duration: motionEnabled ? .7 : 0, ease: [.4, 0, .2, 1] as const }, sun = { dawn: [.84, .42, 27], day: [.86, .15, 19], dusk: [.8, .47, 32], night: [.86, .19, 16] }[hour];
  return <div ref={box} className="outside" data-hour={hour} onClick={() => setAgain(value => value + 1)}>
    {width > 0 && <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs><linearGradient id="go-pace" gradientUnits="userSpaceOnUse" x1={from} x2={turn} y1="0" y2="0"><stop className="pace-a" /><stop offset=".5" className="pace-b" /><stop offset="1" className="pace-c" /></linearGradient></defs>
      {!indoors && <>{hour === "night" && <g className="sky-stars">{STARS.map(([x, at], i) => <circle key={i} cx={x * width} cy={at * height * .6} r={i % 3 ? 1.1 : 1.8} />)}</g>}{hour === "night" ? <path d="M3 -16A16 16 0 1 0 16 5A13.500 13.500 0 0 1 3 -16Z" transform={`translate(${sun[0] * width} ${sun[1] * height})`} className="sky-sun" /> : <circle cx={sun[0] * width} cy={sun[1] * height} r={sun[2]} className="sky-sun" />}</>}
      {(["far", "mid"] as const).map(layer => <g key={layer}><motion.path initial={false} animate={{ d: `${ridge(sport, layer, width, height, from)}L${width} ${height}L0 ${height}Z` }} transition={land} className={`land-${layer}`} />{layer === (sport === "ride" ? "far" : "mid") && <AnimatePresence mode="wait"><motion.g key={sport} initial={motionEnabled ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: .12 } }} transition={{ delay: motionEnabled ? .45 : 0, duration: .35 }}><Things sport={sport} width={width} height={height} from={from} night={hour === "night" || hour === "dusk"} moving={motionEnabled} /></motion.g></AnimatePresence>}</g>)}
      <motion.path initial={false} animate={{ d: `${ridge(sport, "near", width, height, from)}L${width} ${height}L0 ${height}Z` }} transition={land} className="land-near" />
      <motion.g key={play} initial={motionEnabled ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: motionEnabled ? .5 : 0, duration: .3 }}>
        {indoors ? <g transform={`translate(${stand} ${height - FLOOR})`}><path d="M-52 -7H46" className="mill-deck" /><path ref={belt} d="M-48 -13H42" className="mill-belt" /><path d="M44 -8L56 -62H40" className="mill-arm" /></g> : <>
          <path d={stretch(from, turn)} className="course" />
          {course.blocks ? course.blocks.map((block, i) => <path key={i} d={stretch(along(block.from) + 2, Math.max(along(block.from) + 3, along(block.to) - 2))} data-tone={block.tone} className="course-block" />) : <path ref={trail} d={stretch(from, turn)} pathLength={1} className="course-done" />}
          {course.marks.map(mark => <g key={mark.at} transform={`translate(${along(mark.at)} ${y(along(mark.at))})`} className="course-mark"><path d="M0 -5V7" /><text y={24} textAnchor="middle">{mark.label}</text></g>)}
          {course.open ? <g transform={`translate(${turn + 13} ${y(turn)})`} className="course-turn"><path d="M-10 -1C6 -1 6 -17 -5 -17M-1 -21.5L-6 -17L-1 -12.5" /></g> : <g transform={`translate(${to} ${y(to)})`} className="course-flag"><path d="M0 3V-58" /><path d="M1 -57H27L20 -47.500L27 -38H1Z" className="is-cloth" /><text y={24} textAnchor={small ? "end" : "middle"} x={small ? 22 : 0}>{course.end}</text></g>}</>}
        {course.rival && !indoors && <Figure ref={rival} sport={sport} ghost />}<Figure key={sport} ref={me} sport={sport} />
      </motion.g>
    </svg>}
    {children}
  </div>;
}
