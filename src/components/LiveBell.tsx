import { forwardRef, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { APP_BASE } from "@/lib/app-paths";
import { bellHtml } from "@/opening/bell";

export interface BellHandle { /** Draws the ribbon again. */ draw(): void; /** A small shake of the head. */ no(): void; rect(): DOMRect | null }

/** The Kilojoy logo in its moving parts. It draws its ribbon once when it appears, and the ribbon breathes while something is `busy`. An uploaded logo takes its place. */
const LiveBell = forwardRef<BellHandle, { busy?: boolean; draw?: boolean; className?: string; style?: CSSProperties }>(function LiveBell({ busy = false, draw = true, className = "", style }, ref) {
  const own = useBrand().logo, box = useRef<HTMLSpanElement>(null), [drawing, setDrawing] = useState(draw), html = useMemo(() => ({ __html: bellHtml(APP_BASE) }), []);
  // Once it has waited for something it simply rests; the stroke isn't for coming back from a wrong password.
  if (busy && drawing) setDrawing(false);
  useImperativeHandle(ref, () => ({
    draw: () => { setDrawing(true); for (const move of box.current?.getAnimations?.({ subtree: true }) ?? []) { move.currentTime = 0; move.play(); } },
    no: () => { if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) box.current?.animate?.([0, -5, 4, -2, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380, easing: "ease-out" }); },
    rect: () => box.current?.getBoundingClientRect() ?? null,
  }), []);
  return <span ref={box} className={`kj-box kj-live ${busy ? "kj-busy" : drawing ? "kj-draw" : ""} ${className}`} data-busy={busy || undefined} style={style} aria-hidden="true">{own ? <img src={own} alt="" className="object-contain" /> : <span dangerouslySetInnerHTML={html} />}</span>;
});
export default LiveBell;
