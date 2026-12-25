import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Play, Plus, Search, Timer, X } from "lucide-react";
import { getExercisesByBodyPart, getExercisesByEquipment, searchExercises } from "@/lib/api";
import SuggestInput, { type Suggestion } from "@/components/member/SuggestInput";
import { exerciseNames, hasWords, OURS, partNamed, partOf, PARTS, searchFor, suggestExercises, tidy, workFirst } from "@/lib/exercise-finder";
import { timingFor } from "@/lib/holds";
import { wordsOf } from "@/lib/match";
import { countOf } from "@/lib/units";
import { EQUIPMENT, gearId, MORE_EQUIPMENT, type CatalogExercise } from "@/lib/training";
import ExerciseGuide, { describeExercise } from "./ExerciseGuide";
import ExercisePicture from "./ExercisePicture";
import { isDrawn } from "@/lib/extra-exercises";
import LoadArt from "./LoadArt";
import "./session.css";

/** `part` is a muscle, "stretch", or "all" when only the equipment or the words matter. `ask` is the one word the service is asked for, and `words` narrow it down. */
type Looking = { part: string; gear: string; name: string; ask: string; words: string[] };
const PAGE = 24, FIRST = "chest", GEAR = [...EQUIPMENT, ...MORE_EQUIPMENT], NO_WORDS = { name: "", ask: "", words: [] as string[] };
export const catalogProblem = (error: unknown) => (error as { code?: string })?.code === "limit" ? "Today's exercise searches are used up. They start again tomorrow, and your own plans still work." : "Exercises couldn't load. Check your connection and try again.";
/** Several lookups count as one answer, and one that fails doesn't take the rest with it. */
async function fetchAll([kind, values]: [string, string[]]): Promise<CatalogExercise[]> {
  const get = kind === "part" ? getExercisesByBodyPart : kind === "gear" ? getExercisesByEquipment : searchExercises, done = await Promise.allSettled(values.map(value => get(value)));
  const good = done.flatMap(result => result.status === "fulfilled" ? [Array.isArray(result.value) ? result.value : []] : []); if (!good.length) throw (done[0] as PromiseRejectedResult).reason;
  const seen = new Set<string>(); return good.flat().filter(item => !seen.has(item.id) && !!seen.add(item.id));
}

/** Finds exercises by name, muscle and equipment together. `onAdd` picks one; `onStart` trains it straight away. */
export default function ExerciseBrowser({ onAdd, onStart, small = false }: { onAdd: (exercise: CatalogExercise) => void; onStart?: (exercise: CatalogExercise) => void; small?: boolean }) {
  const [{ part, gear, name, ask: asked, words }, setLooking] = useState<Looking>({ part: FIRST, gear: "", ...NO_WORDS }), [text, setText] = useState(""), [open, setOpen] = useState<CatalogExercise | null>(null), [many, setMany] = useState(PAGE), [picking, setPicking] = useState(false);
  const muscle = partOf(part), ask: [string, string[]] = name ? ["name", [asked]] : muscle ? muscle.ask : ["gear", [gear]];
  const { data, isLoading, error, refetch } = useQuery<CatalogExercise[]>({ queryKey: ["exercises", ...ask], staleTime: 3600_000, retry: false, queryFn: () => fetchAll(ask) });
  const { data: names } = useQuery({ queryKey: ["exercise-names"], queryFn: exerciseNames, staleTime: Infinity, gcTime: Infinity, retry: 1 });
  const look = (change: Partial<Looking>, typing = false) => {
    const next = { part, gear, name, ask: asked, words, ...change };
    // "All" needs something else to go on.
    if (next.part === "all" && !next.gear && !next.name) next.part = FIRST;
    if (!next.name && !typing) setText(""); setLooking(next); setMany(PAGE); setPicking(false);
  };
  /** A muscle's name opens that muscle. Anything else is looked for by name, in whichever muscle it is. */
  const search = (value: string, typing: boolean) => {
    const typed = value.trim().toLowerCase(), group = partNamed(typed), found = names && searchFor(typed, names);
    if (group) look({ part: group.id, ...NO_WORDS }, true);
    else if (found) look({ part: "all", name: found.words.join(" "), ...found }, typing);
    else if (!typing) look({ part: "all", name: typed, ask: typed, words: [] });
  };
  const latest = useRef(search); latest.current = search;
  // Looks by itself once the typing stops, and only when the names on the device say there is something to find.
  useEffect(() => { if (text.trim().length < 3 || text.trim().toLowerCase() === name) return; const wait = setTimeout(() => latest.current(text, true), 450); return () => clearTimeout(wait); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (value: string) => { setText(tidy(value)); look({ part: "all", name: value, ...((names && searchFor(value, names)) || { ask: value, words: wordsOf(value) }) }); };
  const options: Suggestion[] = text.trim() ? [...[partNamed(text)].flatMap(group => group ? [{ id: group.id, label: group.label, note: "Every exercise for it", pick: () => { setText(group.label); look({ part: group.id, ...NO_WORDS }, true); } }] : []),
    ...suggestExercises(text, names).map(row => ({ id: row.name, label: tidy(row.name), note: [row.target, row.gear].join(", "), pick: () => choose(row.name) }))] : [];

  const ours = OURS.filter(item => name ? words.length > 0 && hasWords(item.name, words) : muscle ? muscle.id !== "stretch" && muscle.fits(item) : true), inPart = workFirst([...(error ? [] : ours), ...(data ?? [])].filter(item => (!muscle || (muscle.whole && !name) || muscle.fits(item)) && (!name || !words.length || hasWords(item.name, words)))), list = gear ? inPart.filter(item => gearId(item.equipment) === gear) : inPart;
  const kit = GEAR.map(([id, label]) => ({ id, label, count: inPart.filter(item => gearId(item.equipment) === id).length })).filter(item => item.count || item.id === gear), gearName = GEAR.find(([id]) => id === gear)?.[1];
  const parts: [string, string][] = [...(name || gear ? [["all", "All"] as [string, string]] : []), ...PARTS.map(({ id, label }): [string, string] => [id, label])];
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = row.current, on = box?.querySelector<HTMLElement>("[aria-pressed=true]"); if (box && on) box.scrollTo?.({ left: on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2, behavior: "smooth" }); }, [part, name, gear]);

  return <div className="exercise-browser">
    <form className="exercise-search" role="search" onSubmit={event => { event.preventDefault(); if (text.trim()) { search(text, false); (document.activeElement as HTMLElement | null)?.blur?.(); } }}>
      <Search size={19} aria-hidden="true" /><SuggestInput label="Search exercises" value={text} maxLength={60} enterKeyHint="search" onChange={setText} options={options} placeholder="Search by name or muscle" />
      {(text || name) && <button type="button" aria-label="Clear search" onClick={() => { setText(""); look({ ...NO_WORDS, ...(name ? { part: FIRST } : {}) }); }}><X size={18} /></button>}</form>
    <div ref={row} className="exercise-parts" role="group" aria-label="Muscle">{parts.map(([id, label]) => <button key={id} type="button" aria-pressed={part === id} onClick={() => look({ part: id, ...(partOf(id)?.ask[0] === "name" ? NO_WORDS : {}) })}>{label}</button>)}</div>
    <div className="exercise-bar"><p className="exercise-count" role="status">{isLoading ? "Looking…" : error ? "" : `${countOf(list.length, "exercise")}${name ? ` for “${name}”` : ""}`}</p>
      {!error && <button type="button" className={`exercise-kit ${gear ? "is-set" : ""}`} aria-expanded={picking} onClick={() => setPicking(value => !value)}>{gearName ?? "Any equipment"}<ChevronDown size={17} aria-hidden="true" /></button>}</div>
    {picking && <div className="exercise-kits" role="group" aria-label="Equipment"><button type="button" aria-pressed={!gear} onClick={() => look({ gear: "" })}>{!gear && <Check size={15} strokeWidth={3} aria-hidden="true" />}Any equipment</button>
      {kit.map(({ id, label, count }) => <button key={id} type="button" aria-pressed={gear === id} aria-label={label} onClick={() => look({ gear: gear === id ? "" : id })}>{gear === id && <Check size={15} strokeWidth={3} aria-hidden="true" />}{label}<small aria-hidden="true">{count}</small></button>)}</div>}
    {error ? <div role="alert" className="member-card p-7 text-center text-sm"><p>{catalogProblem(error)}</p>{(error as { code?: string }).code !== "limit" && <button type="button" className="member-action mt-4" onClick={() => void refetch()}>Try again</button>}</div>
      : isLoading ? <div className={`exercise-grid ${small ? "is-small" : ""}`} aria-hidden="true">{Array.from({ length: small ? 4 : 8 }, (_, i) => <div key={i} className="exercise-card"><span className="exercise-picture is-loading animate-pulse" /></div>)}</div>
      : !list.length ? <div className="exercise-none"><p>{gear ? `Nothing here with ${gearName?.toLowerCase()}.` : name ? `Nothing found for “${name}”. Try a shorter word, or pick a muscle.` : "Nothing here yet. Pick another muscle."}</p>{gear && <div><button type="button" className="member-action secondary" onClick={() => look({ gear: "" })}>Use any equipment</button>{part !== "all" && <button type="button" className="member-action secondary" onClick={() => look({ part: "all" })}>All muscles</button>}</div>}</div>
      : <ul className={`exercise-grid ${small ? "is-small" : ""}`}>{list.slice(0, many).map(exercise => { const time = timingFor(exercise); return <li key={exercise.id} className="exercise-card">
        <button type="button" className="exercise-open" onClick={() => setOpen(exercise)}><ExercisePicture name={exercise.name} url={exercise.gifUrl} decorative fallback={<LoadArt gear={isDrawn(exercise.name) ? "body" : undefined} equipment={exercise.equipment} name={exercise.name} target={exercise.target} bodyPart={exercise.bodyPart} weight={0} units="metric" />} /><strong>{tidy(exercise.name)}</strong><small>{describeExercise(exercise)}</small>{time && <small className="exercise-timed"><Timer size={14} aria-hidden="true" />{time.sides ? "Timer, left and right" : "Timer"}</small>}</button>
        <button type="button" className="exercise-add" aria-label={`Add ${exercise.name}`} onClick={() => onAdd(exercise)}><Plus size={20} strokeWidth={2.6} /></button></li>; })}</ul>}
    {list.length > many && <button type="button" className="member-action secondary mx-auto mt-6 !flex" onClick={() => setMany(value => value + PAGE)}>Show more</button>}
    {open && <ExerciseGuide exercise={open} onClose={() => setOpen(null)}>{onStart && <button type="button" className="session-second flex-1" onClick={() => onStart(open)}><Play size={18} />Do it now</button>}<button type="button" className="session-primary" onClick={() => { onAdd(open); setOpen(null); }}><Plus size={19} />Add to plan</button></ExerciseGuide>}
  </div>;
}
