import { useEffect } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export interface Plate { kg: number; label: string }

/** Competition plate colours: 25 kg red, 20 kg blue, 15 kg yellow, 10 kg green. */
const LOOK: Record<number, { fill: string; ink: string; width: number; height: number }> = {
  25: { fill: "#c8202b", ink: "#fff", width: 54, height: 300 },
  20: { fill: "#1c57d6", ink: "#fff", width: 48, height: 300 },
  15: { fill: "#f0b400", ink: "#1b1400", width: 42, height: 284 },
  10: { fill: "#178a49", ink: "#fff", width: 36, height: 262 },
};
export const PLATE_FILL = Object.fromEntries(Object.entries(LOOK).map(([kg, look]) => [kg, look.fill])) as Record<number, string>;
export const BAR_KG = 20;
export const loadedWeight = (plates: Plate[], loaded: number) => plates.slice(0, loaded).reduce((total, plate) => total + plate.kg * 2, BAR_KG);

const MID = 160;
const FLEX = { type: "spring", stiffness: 120, damping: 9 } as const;

/** Distances from the middle of the bar. Phones get a shorter bar, so both loaded ends fit at a readable size. */
const FULL = { collar: 268, tip: 592, half: 600 };
const SHORT = { collar: 78, tip: 312, half: 320 };
type Bar = typeof FULL;

/** The shaft between the collars. It bows with the same angle the loaded ends droop by. */
function Shaft({ bar, bend }: { bar: Bar; bend: number }) {
  const reach = bar.collar + 14, drop = reach * Math.sin(bend * Math.PI / 180);
  const d = `M${bar.half - reach} ${MID + drop} Q${bar.half} ${MID - drop} ${bar.half + reach} ${MID + drop}`;
  return <>{([["#59636f", 14, 0], ["#aab5c2", 9, -1], ["#f4f7fb", 3, -3]] as const).map(([stroke, width, lift]) => (
    <motion.path key={stroke} fill="none" stroke={stroke} strokeWidth={width} transform={`translate(0 ${lift})`} initial={false} animate={{ d }} transition={FLEX} />
  ))}</>;
}

function Side({ bar, plates, loaded, moving, bend, right }: { bar: Bar; plates: Plate[]; loaded: number; moving: boolean; bend: number; right?: boolean }) {
  const collar = bar.half + bar.collar;
  let x = collar + 20;
  return (
    <motion.g style={{ originX: `${bar.half}px`, originY: `${MID}px`, transformBox: "view-box" }} initial={false} animate={{ rotate: right ? bend : -bend }} transition={FLEX}>
      <g transform={right ? undefined : `matrix(-1 0 0 1 ${bar.half * 2} 0)`}>
        <rect x={collar + 12} y={MID - 12} width={bar.tip - bar.collar - 12} height="24" rx="4" fill="url(#bar-steel)" />
        <rect x={collar} y={MID - 21} width="16" height="42" rx="4" fill="url(#bar-steel)" />
        {plates.map((plate, index) => {
          const { fill, ink, width, height } = LOOK[plate.kg];
          const left = x, middle = left + width / 2;
          x += width + 4;
          const on = index < loaded;
          return (
            <motion.g key={plate.kg} initial={false} animate={{ x: on ? 0 : 420, opacity: on ? 1 : 0 }}
              transition={moving ? { x: { type: "spring", stiffness: 105, damping: 19.5 }, opacity: { duration: .2 } } : { duration: 0 }}>
              <rect x={left} y={MID - height / 2} width={width} height={height} rx="9" fill={fill} />
              <rect x={left} y={MID - height / 2} width={width} height={height} rx="9" fill="url(#plate-round)" />
              <rect x={left} y={MID - height / 2} width={width} height={height} rx="9" fill="url(#plate-edge)" />
              <text transform={`translate(${middle} ${MID}) ${right ? "" : "scale(-1 1)"} rotate(-90)`} textAnchor="middle" dominantBaseline="central" fill={ink} className="landing-plate-text">{plate.label} {plate.kg}</text>
            </motion.g>
          );
        })}
      </g>
    </motion.g>
  );
}

export default function Barbell({ plates, loaded, moving, bend = 0, className }: { plates: Plate[]; loaded: number; moving: boolean; bend?: number; className?: string }) {
  const bar = useMediaQuery("(max-width: 767px)") ? SHORT : FULL;
  const knock = useAnimationControls();
  useEffect(() => {
    if (moving && loaded) void knock.start({ y: [0, 0, 9, -5, 0], transition: { duration: .75, times: [0, .42, .56, .78, 1] } });
  }, [knock, loaded, moving]);

  return (
    <svg viewBox={`0 0 ${bar.half * 2} 320`} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="bar-steel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8d99a8" /><stop offset=".3" stopColor="#f1f5fa" /><stop offset=".6" stopColor="#8b96a5" /><stop offset="1" stopColor="#3b434e" /></linearGradient>
        <linearGradient id="plate-round" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopOpacity=".5" /><stop offset=".22" stopColor="#fff" stopOpacity=".2" /><stop offset=".5" stopOpacity="0" /><stop offset="1" stopOpacity=".55" /></linearGradient>
        <linearGradient id="plate-edge" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopOpacity=".45" /><stop offset=".16" stopOpacity="0" /><stop offset=".84" stopOpacity="0" /><stop offset="1" stopOpacity=".45" /></linearGradient>
      </defs>
      {/* The whole bar takes the knock as each pair of plates lands. Switching bar length redraws it rather than morphing. */}
      <motion.g key={bar.half} animate={knock}>
        <Shaft bar={bar} bend={bend} />
        <Side bar={bar} plates={plates} loaded={loaded} moving={moving} bend={bend} />
        <Side bar={bar} plates={plates} loaded={loaded} moving={moving} bend={bend} right />
      </motion.g>
    </svg>
  );
}
