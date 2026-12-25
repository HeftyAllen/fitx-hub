import type { UnitSystem } from "@/lib/units";
import { STEP, type Step } from "./guides";
import { showDistance, showPace, unitMetres } from "./stats";
import type { Sport } from "./tracker";

/** Three people to run with. They know the same things and say them differently. */
export type VoiceStyle = "calm" | "hype" | "facts";
export const VOICES: { id: VoiceStyle; name: string; about: string; sample: string }[] = [
  { id: "calm", name: "Steady", about: "Quiet and kind. Says little and means it", sample: "That's one kilometre. Six minutes ten. Shoulders loose, nice and easy." },
  { id: "hype", name: "Loud", about: "Your friend at the side of the road, shouting", sample: "One down! Six ten! You look good out here, keep it moving!" },
  { id: "facts", name: "Just numbers", about: "Distance, pace, done", sample: "One kilometre. Six ten." },
];

const spoken = (count: number) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][count] ?? String(count);
const unit = (units: UnitSystem, many = false) => units === "imperial" ? many ? "miles" : "mile" : many ? "kilometres" : "kilometre";
/** "6:05" read out as it should sound. */
export function sayPace(metresPerSecond: number, units: UnitSystem, sport: Sport) {
  if (sport === "ride") return `${showPace(metresPerSecond, units, sport)} ${unit(units, true)} an hour`;
  const each = Math.round(unitMetres(units) / metresPerSecond), minutes = Math.floor(each / 60), seconds = each % 60; return `${minutes} ${seconds === 0 ? "flat" : seconds < 10 ? `oh ${seconds}` : seconds}`;
}
export function sayTime(seconds: number) {
  const s = Math.round(seconds), hours = Math.floor(s / 3600), minutes = Math.floor(s % 3600 / 60), rest = s % 60, bit = (n: number, word: string) => n ? `${n} ${word}${n === 1 ? "" : "s"}` : "";
  return [bit(hours, "hour"), bit(minutes, "minute"), hours ? "" : bit(rest, "second")].filter(Boolean).join(" ") || "no time";
}
export const saySize = (step: Step, units: UnitSystem) => step.seconds ? step.seconds % 60 ? step.seconds < 60 ? `${step.seconds} seconds` : `${spoken(Math.floor(step.seconds / 60))} and a half minutes` : `${spoken(step.seconds / 60)} minute${step.seconds === 60 ? "" : "s"}` : step.metres! < 1000 ? `${step.metres} metres` : `${showDistance(step.metres!, units, step.metres! % unitMetres(units) ? 1 : 0)} ${unit(units, true)}`;

export type Cue =
  | { what: "start"; sport: Sport } | { what: "split"; count: number; speed: number; sport: Sport; quicker: boolean; quickest: boolean; seconds: number }
  | { what: "half"; left: string } | { what: "last"; left: string } | { what: "goal" } | { what: "pause" } | { what: "resume" } | { what: "waiting" } | { what: "moving" }
  | { what: "ghost"; ahead: number } | { what: "step"; step: Step; last: boolean } | { what: "soon"; next: Step | null } | { what: "guide-done" }
  | { what: "lost" } | { what: "found" } | { what: "finish"; metres: number; seconds: number };

const CALM = ["Shoulders loose, nice and easy.", "Breathe out all the way.", "Good rhythm. Stay with it.", "Light feet.", "Relax your hands.", "You're doing this well.", "Look up for a moment. Take it in.", "Nothing to chase. Just this one."];
const HYPE = ["You look good out here, keep it moving!", "Come on, that's how it's done!", "Lekker! Next one!", "Somebody's been training!", "Don't look back, nobody's catching you!", "This is your road!", "Legs, lungs, let's go!", "Eish, you're flying!"];

/** What gets said, or nothing. Short, because it talks over someone's music. */
export function lineFor(cue: Cue, style: VoiceStyle, units: UnitSystem): string {
  const pick = (calm: string, hype: string, facts: string) => style === "calm" ? calm : style === "hype" ? hype : facts;
  switch (cue.what) {
    case "start": return pick(`Off you go. Start slower than you want to.`, `Let's go! Easy start, big finish!`, "Started.");
    case "split": {
      const pace = sayPace(cue.speed, units, cue.sport), n = cue.count, name = `${spoken(n)} ${unit(units, n !== 1)}`, up = n % 5 === 0 && n > 0 ? ` ${sayTime(cue.seconds)} so far.` : "";
      return pick(`That's ${name}. ${pace}.${up} ${cue.quickest && n > 2 ? "Your quickest one yet." : CALM[(n - 1) % CALM.length]}`, `${n === 1 ? "One down" : `${name[0].toUpperCase()}${name.slice(1)}`}! ${pace}!${up} ${cue.quickest && n > 2 ? "That's the fastest one today!" : HYPE[(n - 1) % HYPE.length]}`, `${name[0].toUpperCase()}${name.slice(1)}. ${pace}.${up}`);
    }
    case "half": return pick(`Halfway. ${cue.left} to go. Settle in.`, `Halfway! ${cue.left} left and you know the way!`, `Halfway. ${cue.left} left.`);
    case "last": return pick(`${cue.left} left. If there's something in the tank, use it now.`, `${cue.left} left! Empty the tank!`, `${cue.left} left.`);
    case "goal": return pick("That's what you came for. Well done. Stop here, or keep going.", "You did it! That's the goal! Take a bow, or take another one!", "Goal reached.");
    case "pause": return "Paused."; case "resume": return pick("And on we go.", "Back at it!", "Resumed.");
    // Waiting for a robot doesn't need a speech.
    case "waiting": return pick("", "", ""); case "moving": return "";
    case "ghost": { const gap = Math.abs(Math.round(cue.ahead)); if (gap < 3) return pick("Neck and neck with last time.", "Dead level! Who wants it more?", "Level."); const by = `${gap} second${gap === 1 ? "" : "s"}`; return cue.ahead > 0 ? pick(`You're ${by} ahead of last time.`, `${by} up on your old self! Drop them!`, `${by} ahead.`) : pick(`${by} behind last time. Plenty of road left.`, `${by} down! Go and get them!`, `${by} behind.`); }
    case "step": { const size = saySize(cue.step, units), label = STEP[cue.step.kind].label.toLowerCase();
      const calm = { warm: `We'll warm up for ${size}. No hurry.`, easy: `Easy now, ${size}. You should be able to talk.`, run: `Run for ${size}. Gently.`, fast: `Now quicker, for ${size}. Tall and light.`, walk: `Walk for ${size}. Let your breath come back.`, cool: `That was the last one. Cool down for ${size}.` }[cue.step.kind];
      const hype = { warm: `Warm up, ${size}. Wake those legs up!`, easy: `Bring it down, ${size}. You earned it!`, run: `And run! ${size}! You've got this!`, fast: `Go go go! ${size}! Everything you've got!`, walk: `Walk it off, ${size}. Hands on hips, looking cool!`, cool: `That's the work done! Cool down, ${size}!` }[cue.step.kind];
      return pick(calm, cue.last && cue.step.kind === "fast" ? `Last one! ${size}! Leave it all here!` : hype, `${label[0].toUpperCase()}${label.slice(1)}. ${size}.`); }
    case "soon": return cue.next ? `${STEP[cue.next.kind].label} in ten.` : pick("Ten more seconds.", "Ten seconds! Hold on!", "Ten seconds.");
    case "guide-done": return pick("That's the whole session. I'm still counting if you want to go on.", "Session done! What a shift! Still counting if you want more!", "Session complete.");
    case "lost": return pick("I've lost the signal. Keep going, I'll catch up.", "Lost you for a second! Keep running, I'll find you!", "No signal."); case "found": return pick("There you are.", "Found you!", "Signal back.");
    case "finish": { const far = `${showDistance(cue.metres, units, cue.metres < unitMetres(units) * 10 ? 2 : 1)} ${unit(units, true)}`, time = sayTime(cue.seconds); return pick(`Done. ${far} in ${time}. Walk a little before you sit down.`, `And that's it! ${far} in ${time}! Somebody get this person some water!`, `Finished. ${far}. ${time}.`); }
  }
}
/** Phones ship with many voices. A South African one is best, then any English one that isn't a novelty. */
export function bestVoice<T extends { lang: string; name: string; localService: boolean; default: boolean }>(voices: T[], wanted?: string): T | undefined {
  if (wanted) { const exact = voices.find(voice => voice.name === wanted); if (exact) return exact; }
  const rank = (voice: T) => { const lang = voice.lang.replace("_", "-").toLowerCase(); return (lang === "en-za" ? 0 : lang === "en-gb" ? 1 : lang === "en-au" ? 2 : 3) + (/natural|enhanced|premium|neural/i.test(voice.name) ? -.5 : 0) + (voice.localService ? 0 : .25) + (/albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy/i.test(voice.name) ? 9 : 0); };
  return voices.filter(voice => /^en/i.test(voice.lang)).sort((a, b) => rank(a) - rank(b))[0];
}
