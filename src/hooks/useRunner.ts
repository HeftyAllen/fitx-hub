import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAwake } from "@/hooks/useAwake";
import { bestVoice, lineFor, sayTime, type Cue } from "@/lib/run/coach";
import { metresBetween, type Place } from "@/lib/run/geo";
import { guideOf, stepAt } from "@/lib/run/guides";
import { clearDraft, loadVoice, locationSource, saveDraft, saveVoice, type LocationTrouble, type RunDraft, type RunPlan, type VoiceSettings } from "@/lib/run/live";
import { aheadOf, distanceAt, showDistance, unitMetres } from "@/lib/run/stats";
import { loadTrack } from "@/lib/run/store";
import { addFix, movingSeconds, newTracker, pause, resume, signalOf, speedNow, type Tracker } from "@/lib/run/tracker";
import type { UnitSystem } from "@/lib/units";

export type Stage = "ready" | "count" | "on";
/** Speaks over music without cutting itself off, except when something matters right now. */
export function speakLine(text: string, settings: Pick<VoiceSettings, "style" | "voice">, now = false) {
  if (!("speechSynthesis" in window) || !text) return; if (now) window.speechSynthesis.cancel();
  const said = new SpeechSynthesisUtterance(text), voice = bestVoice(window.speechSynthesis.getVoices(), settings.voice); if (voice) { said.voice = voice; said.lang = voice.lang; } else said.lang = "en-ZA";
  said.rate = settings.style === "hype" ? 1.08 : settings.style === "calm" ? .95 : 1; said.pitch = settings.style === "hype" ? 1.1 : 1; window.speechSynthesis.speak(said);
}

/** Everything that happens while someone is out there: positions, clock, voice, and a copy kept safe on the phone. */
export function useRunner({ uid, plan, draft, units, quiet = false }: { uid: string; plan: RunPlan; draft: RunDraft | null; units: UnitSystem; /** No voice, whatever they chose, for someone whose plan doesn't have it. */ quiet?: boolean }) {
  const indoors = plan.sport === "treadmill", guide = guideOf(plan.guide), goal = plan.goal ?? null, each = unitMetres(units);
  const [stage, setStage] = useState<Stage>(draft ? "on" : "ready"), [count, setCount] = useState(3), [now, setNow] = useState(Date.now), [trouble, setTrouble] = useState<LocationTrouble | null>(null), [slept, setSlept] = useState(0), [full, setFull] = useState(false);
  const [chosen, setVoiceState] = useState(loadVoice), voice = quiet ? { ...chosen, on: false } : chosen, id = useRef(draft?.id ?? crypto.randomUUID()), tracker = useRef<Tracker>(draft?.tracker ?? newTracker(plan.sport, Date.now(), chosen.auto)), marks = useRef(draft?.marks ?? [{ t: 0, d: 0 }]);
  const voiceNow = useRef(voice); voiceNow.current = voice;
  const { data: ghost } = useQuery({ queryKey: ["run-track", uid, plan.ghost?.id], queryFn: () => loadTrack(uid, plan.ghost!.id), enabled: !!plan.ghost, staleTime: Infinity, retry: 1 });
  const setVoice = useCallback((change: Partial<VoiceSettings>) => setVoiceState(old => { const next = { ...old, ...change }; saveVoice(next); if (!next.on && "speechSynthesis" in window) window.speechSynthesis.cancel(); return next; }), []);
  const say = useCallback((cue: Cue, first = false) => { if (voiceNow.current.on) speakLine(lineFor(cue, voiceNow.current.style, units), voiceNow.current, first); }, [units]);
  // What was already said, so coming back to a half-finished run doesn't repeat it all.
  const [gone] = useState(() => { if (!draft || !goal) return 0; return "metres" in goal ? draft.tracker.distance / goal.metres : movingSeconds(draft.tracker, Date.now()) / goal.seconds; });
  const told = useRef({ split: Math.floor(tracker.current.distance / each), half: gone >= .5, last: gone >= .9, goal: gone >= 1, lost: false, soon: -1, guide: false, quickest: Infinity, splitAt: movingSeconds(tracker.current, Date.now()) });

  /** Looks at where things stand and says what is worth saying. */
  const notice = useCallback((time: number) => {
    const t = tracker.current, s = told.current, seconds = movingSeconds(t, time), metres = t.distance; if (t.phase === "paused") return;
    if (guide) {
      const place = stepAt(guide, marks.current, seconds, metres), next = guide.steps[place.index + 1];
      if (place.done && next) { marks.current = [...marks.current, { t: seconds, d: metres }]; say({ what: "step", step: next, last: !guide.steps.slice(place.index + 2).some(step => step.kind === next.kind) }, true); navigator.vibrate?.([140, 80, 140]); }
      else if (place.done && !s.guide) { s.guide = true; say({ what: "guide-done" }, true); navigator.vibrate?.([200, 100, 200, 100, 200]); }
      else if (!place.done && place.step.seconds && place.step.seconds >= 60 && place.left <= 10.5 && place.left > 6 && s.soon !== place.index) { s.soon = place.index; say({ what: "soon", next: next ?? null }); }
    }
    const splits = Math.floor(metres / each);
    if (splits > s.split) {
      const took = (seconds - s.splitAt) / (splits - s.split), quickest = took < s.quickest; if (splits === s.split + 1) { s.quickest = Math.min(s.quickest, took); say({ what: "split", count: splits, speed: each / took, sport: plan.sport, quicker: quickest, quickest: quickest && splits > 1, seconds }); }
      s.split = splits; s.splitAt = seconds; navigator.vibrate?.(120); const ahead = ghost ? aheadOf(ghost.points, metres, seconds) : null; if (ahead !== null) say({ what: "ghost", ahead });
    }
    if (goal) {
      const byDistance = "metres" in goal, size = byDistance ? goal.metres : goal.seconds, went = byDistance ? metres : seconds, left = size - went, unit = units === "imperial" ? "mile" : "kilometre";
      const words = (amount: number) => byDistance ? amount < 1000 && units === "metric" ? `${Math.round(amount / 100) * 100} metres` : `${showDistance(amount + 1, units, 1).replace(/\.0$/, "")} ${unit}${Math.abs(amount / each - 1) < .05 ? "" : "s"}` : sayTime(Math.round(amount / 30) * 30);
      const late = byDistance ? size > each * 2.5 ? each : 500 : size >= 1200 ? 300 : 60;
      if (left <= 0 && !s.goal) { s.goal = s.half = s.last = true; say({ what: "goal" }); navigator.vibrate?.([200, 100, 200, 100, 400]); }
      else if (left > 0 && left <= late && !s.last) { s.last = s.half = true; say({ what: "last", left: words(late) }); }
      else if (went >= size / 2 && !s.half) { s.half = true; say({ what: "half", left: words(size / 2) }); }
    }
    if (!indoors) { const silent = time - t.heardAt; if (silent > 45_000 && !s.lost && t.heardAt) { s.lost = true; say({ what: "lost" }); } else if (silent < 5000 && s.lost) { s.lost = false; say({ what: "found" }); } }
  }, [each, ghost, goal, guide, indoors, plan.sport, say, units]);

  const latest = useRef({ stage, notice }); latest.current = { stage, notice };
  useEffect(() => {
    if (indoors) return; const source = locationSource();
    return source.watch(fix => { setTrouble(null); addFix(tracker.current, fix); if (latest.current.stage === "on") latest.current.notice(Date.now()); setNow(Date.now()); }, setTrouble);
  }, [indoors]);
  useEffect(() => {
    let hidden = 0; const tick = () => { const time = Date.now(); if (latest.current.stage === "on") latest.current.notice(time); setNow(time); };
    const seen = () => { if (document.visibilityState === "hidden") { hidden = Date.now(); return; } if (hidden && latest.current.stage === "on" && !indoors && !locationSource().background && Date.now() - hidden > 25_000) setSlept(Math.round((Date.now() - hidden) / 1000)); hidden = 0; tick(); };
    const timer = setInterval(tick, 500); document.addEventListener("visibilitychange", seen); return () => { clearInterval(timer); document.removeEventListener("visibilitychange", seen); };
  }, [indoors]);

  const keep = useCallback(() => { try { saveDraft(uid, { id: id.current, plan, tracker: tracker.current, marks: marks.current, savedAt: Date.now() }); setFull(false); } catch { setFull(true); } }, [uid, plan]);
  useEffect(() => { if (stage !== "on") return; keep(); const timer = setInterval(keep, 4000); window.addEventListener("pagehide", keep); return () => { clearInterval(timer); window.removeEventListener("pagehide", keep); }; }, [stage, keep]);
  useAwake(stage !== "ready" ? tracker.current.phase !== "paused" : true);
  useEffect(() => () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);

  const start = () => { setStage("count"); setCount(3); if (voice.on) speakLine("Three.", voice, true); };
  useEffect(() => {
    if (stage !== "count") return;
    const timer = setTimeout(() => {
      if (count > 1) { setCount(count - 1); navigator.vibrate?.(40); if (voiceNow.current.on) speakLine(count === 3 ? "Two." : "One.", voiceNow.current, true); return; }
      const time = Date.now(), known = tracker.current; tracker.current = { ...newTracker(plan.sport, time, voiceNow.current.auto), here: known.here, accuracy: known.accuracy, heardAt: known.heardAt, blur: known.blur };
      told.current = { ...told.current, splitAt: 0 }; marks.current = [{ t: 0, d: 0 }]; setNow(time); setStage("on"); navigator.vibrate?.(200); if (guide) say({ what: "step", step: guide.steps[0], last: false }, true); else say({ what: "start", sport: plan.sport }, true);
    }, 900); return () => clearTimeout(timer);
  }, [stage, count, plan.sport, guide, say]);
  const hold = () => { pause(tracker.current, Date.now()); navigator.vibrate?.(60); say({ what: "pause" }, true); keep(); setNow(Date.now()); };
  const carryOn = () => { resume(tracker.current, Date.now()); navigator.vibrate?.(60); say({ what: "resume" }, true); keep(); setNow(Date.now()); };
  const drop = () => { clearDraft(uid); };

  const t = tracker.current, seconds = stage === "on" ? movingSeconds(t, now) : 0, ghostHere: Place | null = ghost?.points.length && stage === "on" ? (() => { const far = distanceAt(ghost.points, seconds), i = ghost.points.findIndex(point => point.d >= far); return ghost.points[i < 0 ? ghost.points.length - 1 : i]; })() : null;
  // Racing the same distance somewhere else is fine, but then last time's dot would float over streets you aren't on.
  const sameWay = !!ghost && !!t.here && ghost.points.some(point => metresBetween(point, t.here!) < 60);
  return {
    stage, count, voice, setVoice, say, trouble, full, slept, forgive: () => setSlept(0), tracker: t, id: id.current, guide, goal, seconds, metres: t.distance, speed: speedNow(t, now), average: seconds > 5 ? t.distance / seconds : null, signal: indoors ? "off" as const : signalOf(t, now),
    step: guide && stage === "on" ? stepAt(guide, marks.current, seconds, t.distance) : null, ahead: ghost && stage === "on" && t.distance > 100 ? aheadOf(ghost.points, t.distance, seconds) : null, ghostHere: sameWay ? ghostHere : null, guideDone: !!guide && told.current.guide,
    start, hold, carryOn, drop, now,
  };
}
export type Runner = ReturnType<typeof useRunner>;
