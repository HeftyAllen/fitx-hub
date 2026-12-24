import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play, Plus, Search, X } from "lucide-react";
import { getExercisesByBodyPart, getExercisesByEquipment, searchExercises } from "@/lib/api";
import { countOf } from "@/lib/units";
import { BODY_PARTS, EQUIPMENT, type CatalogExercise } from "@/lib/training";
import ExerciseGuide, { describeExercise } from "./ExerciseGuide";
import ExercisePicture from "./ExercisePicture";
import "./session.css";

type Looking = { by: "part" | "gear" | "name"; value: string };
const PAGE = 24;
export const catalogProblem = (error: unknown) => (error as { code?: string })?.code === "limit" ? "Today's exercise searches are used up. They start again tomorrow, and your own plans still work." : "Exercises couldn't load. Check your connection and try again.";

/** Finds exercises by muscle, equipment or name. `onAdd` picks one; `onStart` trains it straight away. */
export default function ExerciseBrowser({ onAdd, onStart, small = false }: { onAdd: (exercise: CatalogExercise) => void; onStart?: (exercise: CatalogExercise) => void; small?: boolean }) {
  const [looking, setLooking] = useState<Looking>({ by: "part", value: "chest" }), [text, setText] = useState(""), [open, setOpen] = useState<CatalogExercise | null>(null), [many, setMany] = useState(PAGE);
  const { data, isLoading, error, refetch } = useQuery<CatalogExercise[]>({ queryKey: ["exercises", looking.by, looking.value], staleTime: 3600_000, retry: false,
    queryFn: async () => { const list = await (looking.by === "part" ? getExercisesByBodyPart : looking.by === "gear" ? getExercisesByEquipment : searchExercises)(looking.value); return Array.isArray(list) ? list : []; } });
  const look = (next: Looking) => { setLooking(next); setMany(PAGE); if (next.by !== "name") setText(""); }, reset = () => look({ by: "part", value: "chest" });
  const list = data ?? [], where = looking.by === "name" ? `for “${looking.value}”` : `for ${[...BODY_PARTS, ...EQUIPMENT].find(([id]) => id === looking.value)?.[1].toLowerCase()}`;
  return <div className="exercise-browser">
    <form className="exercise-search" role="search" onSubmit={event => { event.preventDefault(); const value = text.trim().toLowerCase(); if (value) look({ by: "name", value }); }}>
      <Search size={18} aria-hidden="true" /><input aria-label="Search exercises" value={text} maxLength={60} enterKeyHint="search" onChange={event => setText(event.target.value)} placeholder="Squat, row, press" />
      {(text || looking.by === "name") && <button type="button" aria-label="Clear search" onClick={() => { setText(""); if (looking.by === "name") reset(); }}><X size={17} /></button>}<button type="submit" className="is-go">Search</button></form>
    <div className="exercise-chips" role="group" aria-label="Muscle">{BODY_PARTS.map(([id, label]) => <button key={id} type="button" aria-pressed={looking.by === "part" && looking.value === id} onClick={() => look({ by: "part", value: id })}>{label}</button>)}</div>
    <div className="exercise-chips" role="group" aria-label="Equipment">{EQUIPMENT.map(([id, label]) => <button key={id} type="button" aria-pressed={looking.by === "gear" && looking.value === id} onClick={() => look({ by: "gear", value: id })}>{label}</button>)}</div>
    <p className="exercise-count" role="status">{isLoading ? "Looking…" : error ? "" : `${countOf(list.length, "exercise")} ${where}`}</p>
    {error ? <div role="alert" className="member-card p-7 text-center text-sm"><p>{catalogProblem(error)}</p>{(error as { code?: string }).code !== "limit" && <button type="button" className="member-action mt-4" onClick={() => void refetch()}>Try again</button>}</div>
      : isLoading ? <div className={`exercise-grid ${small ? "is-small" : ""}`} aria-hidden="true">{Array.from({ length: small ? 4 : 8 }, (_, i) => <div key={i} className="exercise-card"><span className="exercise-picture is-loading animate-pulse" /></div>)}</div>
      : !list.length ? <p className="rounded-3xl bg-secondary/60 p-8 text-center text-sm text-muted-foreground">Nothing found {where}. Try a shorter word, or pick a muscle above.</p>
      : <ul className={`exercise-grid ${small ? "is-small" : ""}`}>{list.slice(0, many).map(exercise => <li key={exercise.id} className="exercise-card">
        <button type="button" className="exercise-open" onClick={() => setOpen(exercise)}><ExercisePicture name={exercise.name} url={exercise.gifUrl} decorative /><strong>{exercise.name}</strong><small>{describeExercise(exercise)}</small></button>
        <button type="button" className="exercise-add" aria-label={`Add ${exercise.name}`} onClick={() => onAdd(exercise)}><Plus size={20} strokeWidth={2.6} /></button></li>)}</ul>}
    {list.length > many && <button type="button" className="member-action secondary mx-auto mt-6 !flex" onClick={() => setMany(value => value + PAGE)}>Show more</button>}
    {open && <ExerciseGuide exercise={open} onClose={() => setOpen(null)}>{onStart && <button type="button" className="session-second flex-1" onClick={() => onStart(open)}><Play size={18} />Do it now</button>}<button type="button" className="session-primary" onClick={() => { onAdd(open); setOpen(null); }}><Plus size={19} />Add to plan</button></ExerciseGuide>}
  </div>;
}
