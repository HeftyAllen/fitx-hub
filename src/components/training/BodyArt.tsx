import { motion } from "framer-motion";
import { POSES, type Point, type Pose } from "@/lib/poses";

const line = (points: Point[]) => `M${points.map(point => point.join(" ")).join(" L")}`;
/** A small figure doing the movement. It passes through every step and back to the first. */
export function BodyArt({ pose, still, small = false }: { pose: Pose; still: boolean; small?: boolean }) {
  const { steps, time, floor, bar } = POSES[pose], [start] = steps, move = still ? { duration: 0 } : { duration: time, repeat: Infinity, ease: "easeInOut" as const };
  // A still picture shows the end of the movement, which says more than someone standing.
  const shown = still ? steps[1] : start, round = <T,>(read: (step: (typeof steps)[number]) => T) => still ? read(shown) : [...steps, start].map(read);
  return <g key={pose} fill="none" strokeLinecap="round" strokeLinejoin="round">
    {floor && !small && <path d={`M84 ${floor + 2} H236`} stroke="#5d6875" strokeWidth="4" opacity=".6" />}{bar && <path d={bar} stroke="#8b96a3" strokeWidth="6" />}
    {shown.limbs.map((limb, index) => ({ limb, index })).reverse().map(({ limb, index }) => <motion.path key={index} stroke={index ? "hsl(var(--primary) / .55)" : "hsl(var(--primary))"} strokeWidth={index ? 8 : 10} initial={{ d: line(limb) }} animate={{ d: round(step => line(step.limbs[index])) as string }} transition={move} />)}
    <motion.circle r="9.5" fill="hsl(var(--primary))" initial={{ cx: shown.head[0], cy: shown.head[1] }} animate={{ cx: round(step => step.head[0]) as number, cy: round(step => step.head[1]) as number }} transition={move} />
  </g>;
}
