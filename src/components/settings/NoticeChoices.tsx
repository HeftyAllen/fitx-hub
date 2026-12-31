import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { doc, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import type { Choices } from "@/lib/notices";

const CHOICES: [keyof Choices, string, string][] = [
  ["workoutReminders", "Workout days and records", "When a workout is planned for today, and when you beat your best."],
  ["community", "Community", "Cheers, comments and new followers."],
  ["weeklySummary", "Monday round-up", "What you did last week."],
];
/** What shows under the bell. Saved as soon as it's switched. */
export default function NoticeChoices() {
  const { user, userProfile } = useAuth(), now = (userProfile?.notifications ?? {}) as Choices;
  const save = (id: keyof Choices, on: boolean) => { if (user) void setDoc(doc(db, "users", user.uid, "profile", "data"), { notifications: { [id]: on } }, { merge: true }).catch(() => { toast.error("That couldn't be saved. Try again."); }); };
  return <ul className="divide-y divide-border">{CHOICES.map(([id, label, about]) => <li key={id} className="flex items-center justify-between gap-4 py-4"><label htmlFor={`notice-${id}`} className="min-w-0"><span className="block text-[15px] font-semibold">{label}</span><span className="mt-0.5 block text-sm text-muted-foreground">{about}</span></label><Switch id={`notice-${id}`} checked={now[id] !== false} onCheckedChange={on => save(id, on)} /></li>)}</ul>;
}
