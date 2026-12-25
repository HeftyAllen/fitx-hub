import { forwardRef } from "react";
import type { Sport } from "@/lib/run/tracker";
import { poseOf } from "./figure";

const Wheel = ({ part, x }: { part: string; x: number }) => <g data-part={part} transform={`translate(${x} -12)`}><circle r={11} className="figure-wheel" /><path d="M-11 0H11M0 -11V11" className="figure-spoke" /></g>;
/** A small person, drawn from the feet up. `strike` moves the limbs. */
const Figure = forwardRef<SVGGElement, { sport: Sport; ghost?: boolean; /** Caught in the middle of a step. */ mid?: boolean }>(function Figure({ sport, ghost = false, mid = false }, ref) {
  const pose = poseOf(sport, mid ? 1.15 : 0, mid ? 1 : 0);
  return <g ref={ref} className={`figure ${ghost ? "is-ghost" : ""}`}>
    <path data-part="backArm" d={pose.backArm} className="is-back" /><path data-part="backLeg" d={pose.backLeg} className="is-back" />
    {sport === "ride" && <><Wheel part="wheelA" x={-17} /><Wheel part="wheelB" x={19} /><path d="M-17 -12L-8 -33M-17 -12H0L15 -32M-8 -30H14M0 -12L-8 -30M19 -12L14 -36H20" className="figure-frame" /></>}
    {sport === "hike" && <rect data-part="pack" x={-9} y={-1} width={9} height={18} rx={4} className="figure-pack" transform={`translate(${pose.head[0] - 6} ${pose.head[1] + 11})`} />}
    <path data-part="body" d={pose.body} className="figure-body" /><path data-part="leg" d={pose.leg} /><circle data-part="head" cx={pose.head[0]} cy={pose.head[1]} r={5.8} /><path data-part="extra" d={pose.extra} className="figure-pole" /><path data-part="arm" d={pose.arm} />
  </g>;
});
export default Figure;
