import { forwardRef, useImperativeHandle, useMemo, useRef, type CSSProperties } from "react";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { APP_BASE } from "@/lib/app-paths";
import { bellHtml } from "@/opening/bell";

export type Mood = "idle" | "lean" | "busy";
export interface BellHandle { /** One movement, on top of whatever it is doing. */ play(move: "land" | "hop" | "flip" | "no"): void; rect(): DOMRect | null }
const MOVES: Record<"land" | "hop" | "flip" | "no", [Keyframe[], number]> = {
  land: [[{ transform: "translateY(-150%) rotate(-14deg)", easing: "cubic-bezier(.6,0,.9,.4)" }, { transform: "none", offset: .5, easing: "ease-out" }, { transform: "scale(1.17,.78)", offset: .6 }, { transform: "scale(.95,1.06)", offset: .76 }, { transform: "scale(1.02,.98)", offset: .9 }, { transform: "none" }], 680],
  hop: [[{ transform: "none" }, { transform: "scale(1.09,.88)", offset: .2 }, { transform: "translateY(-17%) scale(.97,1.03)", offset: .5 }, { transform: "scale(1.08,.9)", offset: .78 }, { transform: "none" }], 420],
  flip: [[{ transform: "none" }, { transform: "scale(1.1,.86)", offset: .16 }, { transform: "translateY(-34%) rotate(180deg)", offset: .47 }, { transform: "rotate(360deg)", offset: .74, easing: "ease-out" }, { transform: "rotate(360deg) scale(1.12,.86)", offset: .84 }, { transform: "rotate(360deg)" }], 680],
  no: [[0, -9, 9, -7, 6, -3, 0].map(x => ({ transform: `translateX(${x}px) rotate(${x * .7}deg)` })), 460],
};

/** The Kilojoy logo, alive. An uploaded logo takes its place and keeps still parts out of it. */
const LiveBell = forwardRef<BellHandle, { mood?: Mood; className?: string; style?: CSSProperties }>(function LiveBell({ mood = "idle", className = "", style }, ref) {
  const own = useBrand().logo, move = useRef<HTMLSpanElement>(null), html = useMemo(() => ({ __html: bellHtml(APP_BASE) }), []);
  useImperativeHandle(ref, () => ({
    play: name => { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; const [frames, duration] = MOVES[name]; move.current?.animate?.(frames, { duration }); },
    rect: () => move.current?.getBoundingClientRect() ?? null,
  }), []);
  return <span className={`kj-box kj-live ${className}`} data-mood={mood} style={style} aria-hidden="true"><span ref={move} className="kj-move"><span className="kj-tilt">{own ? <span className="kj-hop"><img src={own} alt="" className="object-contain" /></span> : <span dangerouslySetInnerHTML={html} />}</span></span></span>;
});
export default LiveBell;
