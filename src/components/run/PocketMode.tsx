import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { showDistance, showTime, unitName } from "@/lib/run/stats";
import type { UnitSystem } from "@/lib/units";

/**
 * Keeps the screen on but black, so the phone can go in a pocket and keep following. Black pixels are off on most phones, so it
 * hardly uses battery. Nothing reacts to a touch except holding the middle, and the numbers wander so they never burn in.
 */
export default function PocketMode({ metres, seconds, units, paused, onOpen }: { metres: number; seconds: number; units: UnitSystem; paused: boolean; onOpen: () => void }) {
  const [held, setHeld] = useState(0), from = useRef(0), box = useRef<HTMLDivElement>(null), open = useRef(onOpen); open.current = onOpen;
  useEffect(() => { box.current?.focus(); const full = document.documentElement.requestFullscreen?.({ navigationUI: "hide" }); full?.catch(() => {}); return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }; }, []);
  useEffect(() => { if (!held) return; let frame = 0; const step = () => { const part = (performance.now() - from.current) / 1100; if (part >= 1) { navigator.vibrate?.(80); open.current(); return; } setHeld(Math.max(.01, part)); frame = requestAnimationFrame(step); }; frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame); }, [held > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const press = () => { from.current = performance.now(); setHeld(.01); }, release = () => setHeld(0), minute = Math.floor(seconds / 60), shift = { transform: `translate(${(minute * 37) % 50 - 25}px, ${(minute * 53) % 120 - 60}px)` };
  return <div ref={box} role="dialog" aria-modal="true" aria-label="Pocket mode" tabIndex={-1} className="pocket" onContextMenu={event => event.preventDefault()}>
    <div style={shift} className="pocket-numbers"><strong>{showDistance(metres, units)}</strong><span>{unitName(units)}</span><p>{showTime(seconds)}{paused ? ", paused" : ""}</p></div>
    <button type="button" className="pocket-lock" style={{ ["--held" as string]: held }} onPointerDown={press} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(); } }}><Lock size={22} /><span>Hold to open</span></button>
  </div>;
}
