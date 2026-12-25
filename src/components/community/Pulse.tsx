import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Dumbbell, Megaphone } from "lucide-react";
import { toast } from "sonner";
import LoadArt from "@/components/training/LoadArt";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { social, socialError, weekGoal, type Trainee } from "@/lib/social";
import { countOf } from "@/lib/units";
import { Face } from "./Face";

/** What is going on right now. Asks again every 40 seconds, and only while the page is in view. */
export function usePulse(since?: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ["social", user?.uid, "pulse", since ?? ""], queryFn: () => social.pulse(since), enabled: !!user, refetchInterval: 40_000, staleTime: 20_000, retry: 1, placeholderData: last => last });
}

/** Someone who is training this minute, with one button to cheer them on. */
function CheerDialog({ person, onClose, onPerson }: { person: Trainee; onClose: () => void; onPerson: (uid: string) => void }) {
  const client = useQueryClient(), [sent, setSent] = useState(person.nudged), [busy, setBusy] = useState(false);
  const cheer = async () => { setBusy(true); try { await social.nudge(person.uid); setSent(true); void client.invalidateQueries({ queryKey: ["social"], predicate: query => query.queryKey[2] === "pulse" }); } catch (error) { toast.error(socialError(error)); } finally { setBusy(false); } };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 max-w-sm justify-items-center rounded-3xl text-center">
    <span className="live-ring is-big"><Face person={person} size={92} /></span><DialogTitle className="text-2xl tracking-tight">{person.me ? "You're training" : `${person.name} is training`}</DialogTitle><DialogDescription className="text-[15px]">{person.what}, {person.minutes < 1 ? "just started" : `${person.minutes} min in`}</DialogDescription>
    {!person.me && <button type="button" className="member-action large w-full" disabled={sent || busy} onClick={() => void cheer()}><Megaphone size={18} />{sent ? `${person.name} will hear it` : "Cheer them on"}</button>}
    <button type="button" className="min-h-11 text-sm font-semibold text-muted-foreground hover:text-foreground" onClick={() => { onClose(); onPerson(person.uid); }}>See profile</button>
  </DialogContent></Dialog>;
}

/** The whole community loads one bar together, and whoever is training or trained today is right there. */
export default function Pulse({ weekly, live, onPerson, onJoinIn }: { weekly: boolean; live: boolean; onPerson: (uid: string) => void; onJoinIn: () => void }) {
  const { data } = usePulse(), { motionEnabled } = useSessionMotion(), [open, setOpen] = useState<Trainee | null>(null), [beat, setBeat] = useState(0), was = useRef<number | null>(null), count = data?.week.workouts ?? 0;
  // Every workout that comes in while you watch lifts the bar.
  useEffect(() => { if (!data) return; if (was.current !== null && count > was.current) setBeat(value => value + 1); was.current = count; }, [count, data]);
  if (!data) return <div aria-hidden="true" className="pulse-card h-[252px] animate-pulse" />;
  const goal = weekGoal(data.week.before), share = Math.min(1, count / goal), busy = new Set(data.now.map(person => person.uid)), rested = data.today.filter(person => !busy.has(person.uid)), left = goal - count;
  return <section aria-label="Right now" className="pulse-card">
    <div className="pulse-top"><div className="min-w-0 flex-1"><p className="pulse-title">This week, together</p><p className="pulse-count"><motion.strong key={count} initial={motionEnabled ? { y: 12, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }}>{count}</motion.strong> of {goal} workouts</p>
      <p className="text-sm text-muted-foreground">{left > 0 ? data.week.mine ? `${countOf(data.week.mine, "of them is yours", "of them are yours")}. ${left} to go.` : `${left} to go. Yours could be next.` : "Goal smashed. Everything from here is extra."}</p></div>
      <LoadArt gear="barbell" weight={20 + Math.round(share * 88) * 2.5} units="metric" beat={beat} className="pulse-bar" /></div>
    <div className="pulse-line" role="progressbar" aria-label="Weekly goal" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, count)}><motion.i initial={false} animate={{ width: `${Math.max(2, share * 100)}%` }} transition={{ duration: motionEnabled ? .8 : 0, ease: [.2, .8, .2, 1] }} /></div>
    <ul aria-label="Training now and today" className="pulse-people">
      {data.now.map(person => <li key={person.uid}><button type="button" onClick={() => setOpen(person)} aria-label={`${person.me ? "You are" : `${person.name} is`} training now: ${person.what}`}><span className="live-ring"><Face person={person} size={54} /><b aria-hidden="true"><Dumbbell size={12} strokeWidth={3} /></b></span><span>{person.me ? "You" : person.name.split(" ")[0]}</span></button></li>)}
      {rested.map(person => <li key={person.uid}><button type="button" onClick={() => onPerson(person.uid)} aria-label={`${person.me ? "You" : person.name} trained today`}><span className="done-ring"><Face person={person} size={54} /></span><span>{person.me ? "You" : person.name.split(" ")[0]}</span></button></li>)}
      {!data.now.length && !rested.length && <li className="pulse-quiet">Nobody has trained yet today. Go first.</li>}
    </ul>
    <p className="pulse-foot">{data.now.length ? <span className="is-live">{data.now.length} training now</span> : null}{data.here > 1 && <span>{data.here} people here</span>}{(!weekly || !live) && <button type="button" onClick={onJoinIn}>{weekly ? "Show when I'm training" : "Count me in"}</button>}</p>
    {open && <CheerDialog person={open} onClose={() => setOpen(null)} onPerson={onPerson} />}
  </section>;
}
