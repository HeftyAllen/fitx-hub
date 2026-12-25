import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isDrawn } from "@/lib/extra-exercises";
import LoadArt from "./LoadArt";
import ExercisePicture, { useExerciseInfo, type ExerciseInfo } from "./ExercisePicture";

export const describeExercise = (exercise: ExerciseInfo) => [exercise.target || exercise.bodyPart, exercise.equipment].filter(Boolean).join(", ");
export function Steps({ steps }: { steps: string[] }) {
  return <ol className="exercise-steps">{steps.map((step, index) => <li key={index}><span aria-hidden="true">{index + 1}</span><p>{step}</p></li>)}</ol>;
}
/** How to do one exercise. Saved plans don't carry the steps, so they are looked up when this opens. */
export default function ExerciseGuide({ exercise, onClose, children }: { exercise: ExerciseInfo & { name: string; photo?: string }; onClose: () => void; children?: ReactNode }) {
  const { data, isFetching } = useExerciseInfo(exercise.photo ?? exercise.name, !exercise.instructions?.length || (!exercise.gifUrl && !!exercise.photo));
  const steps = exercise.instructions?.length ? exercise.instructions : data?.instructions ?? [], also = exercise.secondaryMuscles?.length ? exercise.secondaryMuscles : data?.secondaryMuscles ?? [];
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 flex max-h-[92svh] max-w-lg flex-col gap-0 overflow-hidden rounded-3xl p-0">
    <div className="overflow-y-auto p-5 sm:p-6">
      <DialogHeader className="pr-8 text-left"><DialogTitle className="text-xl font-bold first-letter:uppercase">{exercise.name}</DialogTitle><DialogDescription className="first-letter:uppercase">{describeExercise({ ...data, ...exercise }) || "How to do it"}</DialogDescription></DialogHeader>
      {(exercise.gifUrl || data?.gifUrl) && <ExercisePicture name={exercise.name} url={exercise.gifUrl || data?.gifUrl} className="mt-5 aspect-square w-full rounded-2xl" />}
      {!exercise.gifUrl && !data?.gifUrl && !isFetching && <div className="exercise-drawn"><LoadArt gear={isDrawn(exercise.name) ? "body" : undefined} equipment={exercise.equipment} name={exercise.name} target={exercise.target} bodyPart={exercise.bodyPart} weight={0} units="metric" /></div>}
      <div className="mt-6">{steps.length ? <Steps steps={steps} /> : isFetching ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" />Getting the steps…</p>
        : <p className="text-sm text-muted-foreground">There are no steps saved for this one. If you're unsure of the form, ask your coach before adding weight.</p>}</div>
      {also.length > 0 && <p className="mt-5 text-sm text-muted-foreground">Also works your {also.join(", ")}.</p>}
    </div>
    {children && <div className="flex gap-2 border-t border-border p-4">{children}</div>}
  </DialogContent></Dialog>;
}
