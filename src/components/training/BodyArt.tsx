import { motion } from "framer-motion";
import type { Pose } from "@/lib/equipment";

/** A head, and joints from shoulder to hand and foot. The second position has the same joints, so one turns smoothly into the other. */
type Point = [number, number];
interface Figure { head: Point; limbs: Point[][] }
interface Move { from: Figure; to: Figure; time: number; floor?: number; bar?: string }
const POSES: Record<Pose, Move> = {
  pushup: { time: 1.9, floor: 112, from: { head: [214, 49], limbs: [[[202, 61], [150, 82], [98, 106]], [[202, 61], [204, 84], [202, 108]]] }, to: { head: [217, 82], limbs: [[[204, 92], [150, 98], [98, 106]], [[204, 92], [180, 84], [202, 108]]] } },
  plank: { time: 2.8, floor: 112, from: { head: [215, 71], limbs: [[[203, 82], [150, 88], [98, 106]], [[203, 82], [203, 106], [224, 107]]] }, to: { head: [215, 69], limbs: [[[203, 80], [150, 84], [98, 106]], [[203, 80], [203, 106], [224, 107]]] } },
  squat: { time: 2, floor: 114, from: { head: [160, 17], limbs: [[[160, 33], [160, 66], [161, 88], [160, 110], [170, 110]], [[160, 38], [170, 53], [186, 52]]] }, to: { head: [173, 42], limbs: [[[167, 56], [144, 83], [179, 85], [162, 110], [172, 110]], [[166, 62], [184, 66], [204, 60]]] } },
  lunge: { time: 2.2, floor: 114, from: { head: [160, 17], limbs: [[[160, 32], [160, 66], [172, 88], [178, 110], [188, 110]], [[160, 66], [150, 88], [140, 109]], [[160, 38], [166, 54], [162, 68]]] }, to: { head: [162, 38], limbs: [[[161, 53], [160, 84], [192, 84], [190, 110], [200, 110]], [[160, 84], [148, 109], [114, 106]], [[161, 59], [168, 75], [164, 88]]] } },
  crunch: { time: 1.8, floor: 114, from: { head: [104, 98], limbs: [[[118, 104], [160, 107], [186, 78], [204, 109]], [[118, 104], [110, 90], [100, 90]]] }, to: { head: [128, 72], limbs: [[[134, 86], [160, 107], [186, 78], [204, 109]], [[134, 86], [120, 80], [124, 64]]] } },
  bridge: { time: 2.2, floor: 114, from: { head: [102, 102], limbs: [[[116, 106], [158, 107], [186, 80], [198, 109]], [[118, 107], [136, 110], [152, 110]]] }, to: { head: [102, 102], limbs: [[[116, 105], [160, 76], [192, 76], [198, 109]], [[118, 107], [136, 110], [152, 110]]] } },
  hang: { time: 2.2, bar: "M112 14 H208", from: { head: [160, 44], limbs: [[[160, 57], [160, 86], [158, 101], [156, 115]], [[160, 57], [148, 36], [146, 16]], [[160, 57], [172, 36], [174, 16]]] }, to: { head: [158, 44], limbs: [[[159, 57], [156, 86], [184, 78], [210, 74]], [[159, 57], [148, 36], [146, 16]], [[159, 57], [172, 36], [174, 16]]] } },
  pull: { time: 2.3, bar: "M112 34 H208", from: { head: [160, 58], limbs: [[[160, 71], [160, 95], [153, 106], [160, 116]], [[160, 71], [142, 55], [138, 36]], [[160, 71], [178, 55], [182, 36]]] }, to: { head: [160, 17], limbs: [[[160, 31], [160, 60], [152, 76], [161, 90]], [[160, 34], [138, 52], [138, 36]], [[160, 34], [182, 52], [182, 36]]] } },
  dip: { time: 2.1, bar: "M126 70 H196 M134 70 V114 M188 70 V114", from: { head: [163, 14], limbs: [[[160, 29], [156, 64], [148, 84], [134, 94]], [[160, 32], [164, 50], [162, 68]]] }, to: { head: [170, 36], limbs: [[[166, 51], [156, 84], [150, 101], [134, 108]], [[166, 54], [146, 50], [162, 68]]] } },
  jump: { time: .95, floor: 115, from: { head: [160, 22], limbs: [[[160, 36], [160, 68], [156, 90], [153, 111]], [[160, 68], [164, 90], [167, 111]], [[160, 42], [147, 56], [143, 71]], [[160, 42], [173, 56], [177, 71]]] }, to: { head: [160, 16], limbs: [[[160, 30], [160, 62], [143, 83], [127, 106]], [[160, 62], [177, 83], [193, 106]], [[160, 36], [139, 25], [128, 7]], [[160, 36], [181, 25], [192, 7]]] } },
  run: { time: .62, floor: 115, from: { head: [166, 20], limbs: [[[163, 34], [158, 65], [180, 76], [172, 98]], [[158, 65], [150, 88], [130, 101]], [[163, 40], [148, 52], [156, 66]], [[163, 40], [178, 50], [188, 38]]] }, to: { head: [166, 18], limbs: [[[163, 32], [158, 63], [152, 87], [132, 99]], [[158, 63], [181, 74], [173, 96]], [[163, 38], [177, 49], [187, 37]], [[163, 38], [148, 50], [155, 64]]] } },
  press: { time: 1.9, floor: 114, from: { head: [160, 29], limbs: [[[160, 44], [160, 74], [154, 93], [152, 110]], [[160, 74], [166, 93], [168, 110]], [[160, 48], [140, 56], [138, 38]], [[160, 48], [180, 56], [182, 38]], [[112, 37], [208, 37]]] }, to: { head: [160, 29], limbs: [[[160, 44], [160, 74], [154, 93], [152, 110]], [[160, 74], [166, 93], [168, 110]], [[160, 46], [142, 28], [140, 8]], [[160, 46], [178, 28], [180, 8]], [[112, 7], [208, 7]]] } },
  curl: { time: 1.6, floor: 114, from: { head: [156, 18], limbs: [[[156, 33], [156, 68], [156, 90], [154, 110], [166, 110]], [[157, 39], [157, 61], [170, 76]], [[163, 81], [180, 73]]] }, to: { head: [156, 18], limbs: [[[156, 33], [156, 68], [156, 90], [154, 110], [166, 110]], [[157, 39], [157, 61], [177, 47]], [[171, 38], [184, 54]]] } },
  calf: { time: 1.7, floor: 114, from: { head: [160, 21], limbs: [[[160, 36], [160, 68], [160, 90], [158, 110], [170, 110]], [[160, 42], [166, 56], [163, 70]]] }, to: { head: [161, 12], limbs: [[[161, 27], [161, 59], [161, 81], [159, 101], [170, 110]], [[161, 33], [167, 47], [164, 61]]] } },
};
const line = (points: Point[]) => `M${points.map(point => point.join(" ")).join(" L")}`;

/** A small figure doing the movement, for exercises where there is nothing to load. */
export function BodyArt({ pose, still, small = false }: { pose: Pose; still: boolean; small?: boolean }) {
  const { from, to, time, floor, bar } = POSES[pose], move = still ? { duration: 0 } : { duration: time, repeat: Infinity, ease: "easeInOut" as const };
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    {floor && !small && <path d={`M88 ${floor + 2} H232`} stroke="#5d6875" strokeWidth="4" opacity=".6" />}{bar && <path d={bar} stroke="#8b96a3" strokeWidth="6" />}
    {from.limbs.map((limb, index) => ({ limb, index })).reverse().map(({ limb, index }) => <motion.path key={index} stroke={index ? "hsl(var(--primary) / .55)" : "hsl(var(--primary))"} strokeWidth={index ? 8 : 10} initial={{ d: line(limb) }} animate={{ d: still ? line(limb) : [line(limb), line(to.limbs[index]), line(limb)] }} transition={move} />)}
    <motion.circle r="9.5" fill="hsl(var(--primary))" initial={{ cx: from.head[0], cy: from.head[1] }} animate={still ? { cx: from.head[0], cy: from.head[1] } : { cx: [from.head[0], to.head[0], from.head[0]], cy: [from.head[1], to.head[1], from.head[1]] }} transition={move} />
  </g>;
}
