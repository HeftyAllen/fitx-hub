import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Play, Plus, Search, Timer, X } from "lucide-react";
import { getExercisesByBodyPart, getExercisesByEquipment, searchExercises } from "@/lib/api";
import { timingFor } from "@/lib/holds";
import { countOf } from "@/lib/units";
import { BODY_PARTS, EQUIPMENT, gearId, MORE_EQUIPMENT, type CatalogExercise } from "@/lib/training";
import ExerciseGuide, { describeExercise } from "./ExerciseGuide";
import ExercisePicture from "./ExercisePicture";
import "./session.css";

/** `part` is a muscle, "stretch", or "all" when only the equipment or the words matter. */
type Looking = { part: string; gear: string; name: string };
const PAGE = 24, FIRST = "chest", GEAR = [...EQUIPMENT, ...MORE_EQUIPMENT];
export const catalogProblem = (error: unknown) => (error as { code?: string })?.code === "limit" ? "Today's exercise searches are used up. They start again tomorrow, and your own plans still work." : "Exercises couldn't load. Check your connection and try again.";
const tidy = (name: string) => name.replace(/\s*\((fe)?male\)/g, "");

/** Finds exercises by name, muscle and equipment together. `onAdd` picks one; `onStart` trains it straight away. */
export default function ExerciseBrowser({ onAdd, onStart, small = false }: { onAdd: (exercise: CatalogExercise) => void; onStart?: (exercise: CatalogExercise) => void; small?: boolean }) {
  const [{ part, gear, name }, setLooking] = useState<Looking>({ part: FIRST, gear: "", name: "" }), [text, setText] = useState(""), [open, setOpen] = useState<CatalogExercise | null>(null), [many, setMany] = useState(PAGE), [picking, setPicking] = useState(false);
  const ask: [string, string] = name ? ["name", name] : part === "stretch" ? ["name", "stretch"] : part === "all" ? ["gear", gear] : ["part", part];
  const { data, isLoading, error, refetch } = useQuery<CatalogExercise[]>({ queryKey: ["exercises", ...ask], staleTime: 3600_000, retry: false,
    queryFn: async () => { const list = await (ask[0] === "part" ? getExercisesByBodyPart : ask[0] === "gear" ? getExercisesByEquipment : searchExercises)(ask[1]); return Array.isArray(list) ? list : []; } });
  const look = (change: Partial<Looking>) => {
    const next = { part, gear, name, ...change };
    // "All" needs something else to go on.
    if (next.part === "all" && !next.gear && !next.name) next.part = FIRST;
    if (!next.name) setText(""); setLooking(next); setMany(PAGE); setPicking(false);
  };
  const muscle = (data ?? []).filter(item => ask[0] === "part" || part === "all" || part === "stretch" || item.bodyPart === part), list = gear ? muscle.filter(item => gearId(item.equipment) === gear) : muscle;
  const kit = GEAR.map(([id, label]) => ({ id, label, count: muscle.filter(item => gearId(item.equipment) === id).length })).filter(item => item.count || item.id === gear), gearName = GEAR.find(([id]) => id === gear)?.[1];
  const parts: [string, string][] = [...(name || gear ? [["all", "All"] as [string, string]] : []), ...BODY_PARTS, ["stretch", "Stretches"]];
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = row.current, on = box?.querySelector<HTMLElement>("[aria-pressed=true]"); if (box && on) box.scrollTo?.({ left: on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2, behavior: "smooth" }); }, [part, name, gear]);

  return <div className="exercise-browser">
    <form className="exercise-search" role="search" onSubmit={event => { event.preventDefault(); const value = text.trim().toLowerCase(); if (value) { look({ name: value, part: "all" }); (document.activeElement as HTMLElement | null)?.blur?.(); } }}>
      <Search size={19} aria-hidden="true" /><input aria-label="Search exercises" value={text} maxLength={60} enterKeyHint="search" autoComplete="off" onChange={event => setText(event.target.value)} placeholder="Search by name, like squat" />
      {(text || name) && <button type="button" aria-label="Clear search" onClick={() => look({ name: "", ...(name ? { part: FIRST } : {}) })}><X size={18} /></button>}{text.trim() && text.trim().toLowerCase() !== name && <button type="submit" className="is-go">Search</button>}</form>
    <div ref={row} className="exercise-parts" role="group" aria-label="Muscle">{parts.map(([id, label]) => <button key={id} type="button" aria-pressed={part === id} onClick={() => look({ part: id, ...(id === "stretch" ? { name: "" } : {}) })}>{label}</button>)}</div>
    <div className="exercise-bar"><p className="exercise-count" role="status">{isLoading ? "Looking…" : error ? "" : `${countOf(list.length, "exercise")}${name ? ` for “${name}”` : ""}`}</p>
      {!error && <button type="button" className={`exercise-kit ${gear ? "is-set" : ""}`} aria-expanded={picking} onClick={() => setPicking(value => !value)}>{gearName ?? "Any equipment"}<ChevronDown size={17} aria-hidden="true" /></button>}</div>
    {picking && <div className="exercise-kits" role="group" aria-label="Equipment"><button type="button" aria-pressed={!gear} onClick={() => look({ gear: "" })}>{!gear && <Check size={15} strokeWidth={3} aria-hidden="true" />}Any equipment</button>
      {kit.map(({ id, label, count }) => <button key={id} type="button" aria-pressed={gear === id} aria-label={label} onClick={() => look({ gear: gear === id ? "" : id })}>{gear === id && <Check size={15} strokeWidth={3} aria-hidden="true" />}{label}<small aria-hidden="true">{count}</small></button>)}</div>}
    {error ? <div role="alert" className="member-card p-7 text-center text-sm"><p>{catalogProblem(error)}</p>{(error as { code?: string }).code !== "limit" && <button type="button" className="member-action mt-4" onClick={() => void refetch()}>Try again</button>}</div>
      : isLoading ? <div className={`exercise-grid ${small ? "is-small" : ""}`} aria-hidden="true">{Array.from({ length: small ? 4 : 8 }, (_, i) => <div key={i} className="exercise-card"><span className="exercise-picture is-loading animate-pulse" /></div>)}</div>
      : !list.length ? <div className="exercise-none"><p>{gear ? `Nothing here with ${gearName?.toLowerCase()}.` : name ? `Nothing found for “${name}”. Try a shorter word, or pick a muscle.` : "Nothing here yet. Pick another muscle."}</p>{gear && <div><button type="button" className="member-action secondary" onClick={() => look({ gear: "" })}>Use any equipment</button>{part !== "all" && <button type="button" className="member-action secondary" onClick={() => look({ part: "all" })}>All muscles</button>}</div>}</div>
      : <ul className={`exercise-grid ${small ? "is-small" : ""}`}>{list.slice(0, many).map(exercise => { const time = timingFor(exercise); return <li key={exercise.id} className="exercise-card">
        <button type="button" className="exercise-open" onClick={() => setOpen(exercise)}><ExercisePicture name={exercise.name} url={exercise.gifUrl} decorative /><strong>{tidy(exercise.name)}</strong><small>{describeExercise(exercise)}</small>{time && <small className="exercise-timed"><Timer size={14} aria-hidden="true" />{time.sides ? "Timer, left and right" : "Timer"}</small>}</button>
        <button type="button" className="exercise-add" aria-label={`Add ${exercise.name}`} onClick={() => onAdd(exercise)}><Plus size={20} strokeWidth={2.6} /></button></li>; })}</ul>}
    {list.length > many && <button type="button" className="member-action secondary mx-auto mt-6 !flex" onClick={() => setMany(value => value + PAGE)}>Show more</button>}
    {open && <ExerciseGuide exercise={open} onClose={() => setOpen(null)}>{onStart && <button type="button" className="session-second flex-1" onClick={() => onStart(open)}><Play size={18} />Do it now</button>}<button type="button" className="session-primary" onClick={() => { onAdd(open); setOpen(null); }}><Plus size={19} />Add to plan</button></ExerciseGuide>}
  </div>;
}
