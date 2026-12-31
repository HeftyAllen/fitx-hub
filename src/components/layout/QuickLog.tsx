import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Droplets, Dumbbell, Footprints, Minus, Plus, Scale, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { doc, onSnapshot, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import type { FeatureId } from "@/lib/feature-access";
import { localDay } from "@/lib/member-metrics";
import { loadWorkoutDraft } from "@/lib/offline/drafts";

const GLASSES = 8;

/** The things people come back to do many times a day, from whatever page they are on. */
export default function QuickLog() {
  const { user } = useAuth(), { getAccess } = useFeatureAccess(), [open, setOpen] = useState(false), [glasses, setGlasses] = useState<number | null>(null), uid = user?.uid;
  const can = (id: FeatureId) => { const access = getAccess(id); return access.state === "allowed" && !access.loading && !access.error; }, food = can("nutrition"), day = localDay(new Date());
  // Only listens while the list is open, so it costs nothing the rest of the time.
  useEffect(() => { if (!open || !uid || !food) return; setGlasses(null); return onSnapshot(doc(db, "users", uid, "foodLogs", day), snap => setGlasses(Number(snap.data()?.water) || 0), () => setGlasses(null)); }, [open, uid, food, day]);
  const drink = (count: number) => { if (!uid) return; setGlasses(count); void setDoc(doc(db, "users", uid, "foodLogs", day), { date: day, water: count }, { merge: true }).catch(() => { toast.error("That glass couldn't be saved. Check your connection and try again."); }); };
  const resume = open && uid ? loadWorkoutDraft(uid) : null;
  const rows: { id: FeatureId; label: string; detail: string; to: string; icon: LucideIcon; tone: string }[] = [
    resume ? { id: "training", label: "Carry on your workout", detail: resume.plan.name, to: "/workout-session", icon: Dumbbell, tone: "blue" } : { id: "training", label: "Workout", detail: "Pick a plan and start", to: "/workout-planner", icon: Dumbbell, tone: "blue" },
    { id: "running", label: "Run or walk", detail: "Track it on the map", to: "/run", icon: Footprints, tone: "amber" },
    { id: "nutrition", label: "Food", detail: "Add it to today's diary", to: "/nutrition?add=1", icon: UtensilsCrossed, tone: "mint" },
    { id: "progress", label: "Weight", detail: "Add today's number", to: "/progress?log=weight", icon: Scale, tone: "violet" },
  ];
  const shown = rows.filter(row => can(row.id));
  if (!shown.length) return null;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" className="quick-log"><Plus size={19} strokeWidth={2.6} aria-hidden="true" />Log</button></PopoverTrigger>
    <PopoverContent align="start" sideOffset={12} collisionPadding={12} aria-label="What do you want to log?" className="member-shell quick-log-list !min-h-0">
      {shown.map(row => <Link key={row.label} to={row.to} data-tone={row.tone} onClick={() => setOpen(false)} className="quick-log-row"><span className="member-tone-icon"><row.icon size={19} aria-hidden="true" /></span><span className="min-w-0 flex-1"><strong>{row.label}</strong><small>{row.detail}</small></span><ChevronRight size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" /></Link>)}
      {food && <div data-tone="cyan" className="quick-log-row"><span className="member-tone-icon"><Droplets size={19} aria-hidden="true" /></span><span className="min-w-0 flex-1"><strong>Water</strong><small aria-live="polite">{glasses === null ? "Checking today…" : `${glasses} of ${GLASSES} glasses today`}</small></span>
        <button type="button" aria-label="Take away a glass of water" disabled={!glasses} onClick={() => drink(glasses! - 1)}><Minus size={17} /></button><button type="button" className="is-add" aria-label="Add a glass of water" disabled={glasses === null || glasses >= GLASSES} onClick={() => drink(glasses! + 1)}><Plus size={18} /></button></div>}
    </PopoverContent></Popover>;
}
