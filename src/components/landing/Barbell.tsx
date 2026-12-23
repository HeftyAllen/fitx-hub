import { useEffect } from "react";
import { motion, useAnimationControls } from "framer-motion";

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

/** The shaft between the collars. It bows with the same angle the loaded ends droop by. */
function Shaft({ bend }: { bend: number }) {
  const drop = 282 * Math.sin(bend * Math.PI / 180);
  const d = `M318 ${MID + drop} Q600 ${MID - drop} 882 ${MID + drop}`;
  return <>{([["#59636f", 14, 0], ["#aab5c2", 9, -1], ["#f4f7fb", 3, -3]] as const).map(([stroke, width, lift]) => (
    <motion.path key={stroke} fill="none" stroke={stroke} strokeWidth={width} transform={`translate(0 ${lift})`} initial={false} animate={{ d }} transition={FLEX} />
  ))}</>;
}

function Side({ plates, loaded, moving, bend, right }: { plates: Plate[]; loaded: number; moving: boolean; bend: number; right?: boolean }) {
  let x = 888;
  return (
    <motion.g style={{ originX: "600px", originY: `${MID}px`, transformBox: "view-box" }} initial={false} animate={{ rotate: right ? bend : -bend }} transition={FLEX}>
      <g transform={right ? undefined : "matrix(-1 0 0 1 1200 0)"}>
        <rect x="880" y={MID - 12} width="312" height="24" rx="4" fill="url(#bar-steel)" />
        <rect x="868" y={MID - 21} width="16" height="42" rx="4" fill="url(#bar-steel)" />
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
  const knock = useAnimationControls();
  useEffect(() => {
    if (moving && loaded) void knock.start({ y: [0, 0, 9, -5, 0], transition: { duration: .75, times: [0, .42, .56, .78, 1] } });
  }, [knock, loaded, moving]);

  return (
    <svg viewBox="0 0 1200 320" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="bar-steel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8d99a8" /><stop offset=".3" stopColor="#f1f5fa" /><stop offset=".6" stopColor="#8b96a5" /><stop offset="1" stopColor="#3b434e" /></linearGradient>
        <linearGradient id="plate-round" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopOpacity=".5" /><stop offset=".22" stopColor="#fff" stopOpacity=".2" /><stop offset=".5" stopOpacity="0" /><stop offset="1" stopOpacity=".55" /></linearGradient>
        <linearGradient id="plate-edge" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopOpacity=".45" /><stop offset=".16" stopOpacity="0" /><stop offset=".84" stopOpacity="0" /><stop offset="1" stopOpacity=".45" /></linearGradient>
      </defs>
      {/* The whole bar takes the knock as each pair of plates lands. */}
      <motion.g animate={knock}>
        <Shaft bend={bend} />
        <Side plates={plates} loaded={loaded} moving={moving} bend={bend} />
        <Side plates={plates} loaded={loaded} moving={moving} bend={bend} right />
      </motion.g>
    </svg>
  );
}
