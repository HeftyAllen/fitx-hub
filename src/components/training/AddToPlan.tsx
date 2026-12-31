import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { countOf } from "@/lib/units";
import { createPlan, startingAmounts, toPlanExercise, updatePlan, type CatalogExercise, type WorkoutPlan } from "@/lib/training";
import CountBy from "./CountBy";
import NumberBox from "./NumberBox";

export default function AddToPlan({ exercise, plans, onFull, onClose }: { exercise: CatalogExercise; plans: WorkoutPlan[]; /** Set when there is no room for another plan. */ onFull?: () => void; onClose: () => void }) {
  const { user } = useAuth(), [how, setHow] = useState(() => startingAmounts(exercise)), [busy, setBusy] = useState(false);
  const add = async (plan?: WorkoutPlan) => {
    if (!user) return;
    const entry = toPlanExercise(exercise, how), fresh = "My workout"; setBusy(true);
    try {
      if (plan) await updatePlan(user.uid, plan.id, { exercises: [...plan.exercises ?? [], entry] }); else await createPlan(user.uid, { name: fresh, exercises: [entry], days: [] });
      toast.success(`Added to ${plan?.name ?? fresh}`); onClose();
    } catch { toast.error("That couldn't be added. Check your connection and try again."); setBusy(false); }
  };
  const set = (change: Partial<typeof how>) => setHow(value => ({ ...value, ...change }));
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92svh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader className="pr-8 text-left"><DialogTitle className="text-xl first-letter:uppercase">Add {exercise.name}</DialogTitle><DialogDescription>Set how much you want to do, then choose a plan.</DialogDescription></DialogHeader>
    <div className="space-y-3"><CountBy exercise={{ ...exercise, ...how }} onChange={set} /><div className="grid grid-cols-3 gap-3"><NumberBox label="Sets" value={how.sets} min={1} max={20} onChange={sets => set({ sets })} /><NumberBox label={how.timed ? "Seconds" : "Reps"} value={how.reps} min={1} max={how.timed ? 3600 : 500} onChange={reps => set({ reps })} /><NumberBox label="Rest (sec)" value={how.restSeconds} min={0} max={900} onChange={restSeconds => set({ restSeconds })} /></div></div>
    <ul className="-mx-2">{plans.map(plan => <li key={plan.id}><button type="button" disabled={busy} onClick={() => void add(plan)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left hover:bg-secondary disabled:opacity-50"><span className="min-w-0 flex-1"><strong className="block truncate text-[15px]">{plan.name}</strong><span className="text-sm text-muted-foreground">{countOf(plan.exercises?.length ?? 0, "exercise")}</span></span><ChevronRight size={18} className="text-muted-foreground" /></button></li>)}
      <li><button type="button" disabled={busy} onClick={() => onFull ? onFull() : void add()} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] font-semibold text-primary hover:bg-secondary disabled:opacity-50"><Plus size={19} />Start a new plan with it</button></li></ul>
  </DialogContent></Dialog>;
}
