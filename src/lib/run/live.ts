import { decodeTrack, encodeTrack } from "./geo";
import type { Fix, Sport, Tracker } from "./tracker";

/** What someone set out to do. */
export interface RunPlan { sport: Sport; goal?: { metres: number } | { seconds: number } | null; guide?: string | null; ghost?: { id: string; name: string } | null }
export interface RunDraft { id: string; plan: RunPlan; tracker: Tracker; marks: { t: number; d: number }[]; savedAt: number }
const key = (uid: string) => `fitx-run-draft:${uid}`;
/** Written every few seconds, so a flat battery or a closed tab costs seconds and not the run. */
export function saveDraft(uid: string, { tracker, ...draft }: RunDraft) { const { points, ...rest } = tracker; localStorage.setItem(key(uid), JSON.stringify({ ...draft, tracker: rest, track: encodeTrack(points) })); }
export function loadDraft(uid: string): RunDraft | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key(uid)) || "null"); if (!raw || typeof raw.id !== "string" || !raw.plan?.sport || !Array.isArray(raw.tracker?.breaks) || !Number.isFinite(raw.tracker.banked) || !Array.isArray(raw.marks) || !raw.marks.length) return null;
    return { id: raw.id, plan: raw.plan, marks: raw.marks, savedAt: Number(raw.savedAt) || 0, tracker: { ...raw.tracker, points: decodeTrack(raw.track ?? "") } };
  } catch { return null; }
}
export function clearDraft(uid: string) { try { localStorage.removeItem(key(uid)); } catch { /* Nothing was kept then. */ } }

export type LocationTrouble = "denied" | "unavailable";
/**
 * Where positions come from. A browser only shares them while the screen is on, which is what pocket mode is for. An app shell
 * with a background source can put one on window.fitxLocation, and nothing else has to change.
 */
export interface LocationSource { watch: (onFix: (fix: Fix) => void, onTrouble: (trouble: LocationTrouble) => void) => () => void; background: boolean }
declare global { interface Window { fitxLocation?: LocationSource } }
const browser: LocationSource = {
  background: false,
  watch(onFix, onTrouble) {
    if (!("geolocation" in navigator)) { onTrouble("unavailable"); return () => {}; }
    const id = navigator.geolocation.watchPosition(({ coords, timestamp }) => onFix({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, altitude: coords.altitude, at: Math.abs(timestamp - Date.now()) < 60_000 ? timestamp : Date.now() }), error => { if (error.code === error.PERMISSION_DENIED) onTrouble("denied"); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 });
    return () => navigator.geolocation.clearWatch(id);
  },
};
export const locationSource = () => window.fitxLocation ?? browser;

export interface VoiceSettings { on: boolean; style: "calm" | "hype" | "facts"; voice?: string; auto: boolean }
const VOICE = "fitx-run-voice";
export const loadVoice = (): VoiceSettings => { try { const raw = JSON.parse(localStorage.getItem(VOICE) || "{}"); return { on: raw.on !== false, style: ["calm", "hype", "facts"].includes(raw.style) ? raw.style : "calm", ...(typeof raw.voice === "string" ? { voice: raw.voice } : {}), auto: raw.auto !== false }; } catch { return { on: true, style: "calm", auto: true }; } };
export const saveVoice = (settings: VoiceSettings) => { try { localStorage.setItem(VOICE, JSON.stringify(settings)); } catch { /* Only remembered where storage works. */ } };
