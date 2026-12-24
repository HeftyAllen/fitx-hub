import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { doc, serverTimestamp, setDoc, Timestamp, usingPostgres } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { teamError } from "@/hooks/useRows";
import { logActivity } from "@/lib/activity";
import { localDay } from "@/lib/coach-day";
import { expiryMillis, FEATURES, trialDaysLeft, type FeatureId, type PlanId } from "@/lib/feature-access";
import { PaymentError, payments } from "@/lib/payments";
import { planName, rand, shortDay } from "@/lib/money";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import Choice from "../Choice";
import type { Money, Payer } from "./useMoney";

const DAY = 864e5;
type Filter = "all" | "paid" | "given" | "trial" | "ending" | "wants" | "free";
const FILTERS: [Filter, string, (item: Payer) => boolean][] = [
  ["all", "Everyone", () => true], ["paid", "Paying", item => item.at.standing === "paid"], ["given", "Given for free", item => item.at.standing === "given"], ["trial", "On trial", item => item.at.standing === "trial"],
  ["ending", "Ending soon", item => item.at.standing !== "free" && !!item.at.ends && item.at.ends < Date.now() + 7 * DAY], ["wants", "Asked to be told", item => !!item.wants && item.at.standing !== "paid"], ["free", "On Free", item => item.at.standing === "free"],
];

function PlanSheet({ item, onClose, onPay, refresh }: { item: Payer; onClose: () => void; onPay: () => void; refresh: () => void }) {
  const { user } = useAuth(), { canManageSystem } = useAdmin(), { config } = useFeatureAccess(), online = useOnline();
  const ends = expiryMillis(item.access.expiresAt), trial = trialDaysLeft(item.access);
  const [plan, setPlan] = useState<PlanId>(item.access.plan), [until, setUntil] = useState(ends ? localDay(new Date(ends)) : ""), [extras, setExtras] = useState<FeatureId[]>(item.access.features), [saving, setSaving] = useState(false), [ending, setEnding] = useState(false), [problem, setProblem] = useState("");
  const readOnly = !canManageSystem || !online || saving;
  async function write(value: { plan: PlanId; features: FeatureId[]; expiresAt: Date | null; keepTrial: boolean }, done: string) {
    setSaving(true); setProblem("");
    try {
      if (item.sub && value.plan === "free") await stopCard();
      await setDoc(doc(db, "memberAccess", item.uid), { plan: value.plan, features: value.features, expiresAt: value.expiresAt ? Timestamp.fromDate(value.expiresAt) : null, trialStartedAt: value.keepTrial ? item.access.trialStartedAt ?? null : null, updatedAt: serverTimestamp(), updatedBy: user!.uid });
      void logActivity(value.plan === "free" && !value.features.length ? "admin.membership.revoke" : "admin.membership.update", { memberId: item.uid, plan: value.plan }); toast.success(done); onClose();
    } catch (error) { setProblem(error instanceof PaymentError ? `${error.message} Their plan hasn't changed either.` : teamError(error, "The plan could not be saved, so nothing changed. Check your connection and try again.")); setSaving(false); }
  }
  const stopCard = async () => { await payments.cancel(item.uid); void logActivity("admin.payment.stop", { memberId: item.uid }); refresh(); };
  async function stopOnly() { setSaving(true); setProblem(""); try { await stopCard(); toast.success(`${item.name}'s card won't be charged again`); } catch (error) { setProblem((error as Error).message); } setSaving(false); }
  function save() {
    const date = until ? new Date(`${until}T23:59:59`) : null;
    if (date && !(date.getTime() > Date.now())) { setProblem("Choose a date that hasn't passed, or clear it for no end date."); return; }
    void write({ plan, features: extras, expiresAt: date, keepTrial: true }, `${item.name}'s plan is saved`);
  }
  return <Sheet open onOpenChange={next => !next && onClose()}><SheetContent className="workspace-shell w-full overflow-y-auto sm:max-w-md" data-role="admin">
    <SheetTitle className="truncate pr-8 text-xl">{item.name}</SheetTitle><SheetDescription className="truncate">{item.email || "No email address"}</SheetDescription>
    <div className="mt-6 space-y-6">
      <div className="rounded-xl bg-secondary/60 p-4 text-sm"><p className="font-semibold">{item.at.standing === "free" ? "On the Free plan" : `${planName(config, item.at.plan)}${item.at.standing === "trial" ? ` trial, ${trial} ${trial === 1 ? "day" : "days"} left` : item.at.ends ? ` until ${shortDay(item.at.ends)}` : " with no end date"}`}</p>
        <p className="mt-1 text-muted-foreground">{item.cover ? `Paying ${rand(item.cover.monthly)} a month, covered until ${shortDay(item.cover.until)}.` : item.at.standing === "given" ? "No payment covers this plan, so it doesn't count as income." : item.wants ? `Asked to be told when ${planName(config, item.wants)} opens.` : "No payment covers today."}</p></div>
      {item.sub && <div className="rounded-xl border border-border p-4 text-sm"><p className="font-semibold">{item.sub.status === "attention" ? "Their last card payment failed" : "Pays by card"}</p><p className="mt-1 text-muted-foreground">{rand(item.sub.cents)} every {item.sub.months === 12 ? "year" : "month"}{item.sub.card ? ` with ${item.sub.card}` : ""}.{item.sub.next ? ` Next payment ${shortDay(item.sub.next)}.` : ""}</p><Button size="sm" variant="outline" className="mt-3" disabled={readOnly} onClick={() => void stopOnly()}>Stop card payments</Button></div>}
      {usingPostgres && <Button className="w-full" onClick={onPay}>Record a payment</Button>}
      <div className="space-y-5 border-t border-border pt-5"><p className="text-sm text-muted-foreground">Or change the plan without a payment, for example for a friend or a prize.</p>
        <Choice<PlanId> label="Plan" value={plan} disabled={readOnly} options={[["free", "Free"], ["plus", config.membership.plusName], ["pro", config.membership.proName]]} onChange={setPlan} />
        <div className="space-y-2"><Label htmlFor="plan-until">Ends on (optional)</Label><Input id="plan-until" type="date" min={localDay()} value={until} disabled={readOnly} onChange={event => setUntil(event.target.value)} /></div>
        <fieldset disabled={readOnly}><legend className="text-sm font-medium">Extra features on top of the plan</legend><div className="mt-3 grid grid-cols-2 gap-2">{FEATURES.map(feature => <label key={feature.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={extras.includes(feature.id)} onChange={event => setExtras(old => event.target.checked ? [...old, feature.id] : old.filter(id => id !== feature.id))} />{feature.label}</label>)}</div></fieldset>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={readOnly} onClick={save}>{saving ? "Saving…" : "Save plan"}</Button>{(item.at.standing !== "free" || item.access.features.length > 0) && <Button variant="ghost" className="text-destructive" disabled={readOnly} onClick={() => setEnding(true)}>End access now</Button>}</div></div>
    </div>
    <AlertDialog open={ending} onOpenChange={setEnding}><AlertDialogContent className="workspace-shell"><AlertDialogHeader><AlertDialogTitle>Move {item.name} to Free today?</AlertDialogTitle><AlertDialogDescription>They lose their plan, any extra features and the rest of a trial straight away. What they've saved stays.{item.sub ? " Their card won't be charged again." : ""} This doesn't refund a payment.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep the plan</AlertDialogCancel><AlertDialogAction onClick={() => void write({ plan: "free", features: [], expiresAt: null, keepTrial: false }, `${item.name} is now on Free`)}>Move to Free</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </SheetContent></Sheet>;
}

export default function MemberPlans({ data, selected, onSelect, onPay }: { data: Money; selected: string; onSelect: (uid: string) => void; onPay: (uid: string) => void }) {
  const { config } = useFeatureAccess(), [filter, setFilter] = useState<Filter>("all"), [search, setSearch] = useState(""), [show, setShow] = useState(40);
  useEffect(() => setShow(40), [filter, search]);
  const list = useMemo(() => { const match = FILTERS.find(([id]) => id === filter)![2]; return data.members.filter(item => match(item) && `${item.name} ${item.email}`.toLowerCase().includes(search.trim().toLowerCase())); }, [data.members, filter, search]);
  const chosen = data.members.find(item => item.uid === selected), tone = { paid: "mint", given: "violet", trial: "amber", free: "blue" } as const, says = { paid: "Paying", given: "Given for free", trial: "Trial", free: "Free" } as const;
  if (data.error) return <p role="alert" className="workspace-card p-5 text-sm text-destructive">Members could not load. Check your connection.</p>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="relative w-full sm:w-72"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Find a member" placeholder="Search name or email" className="pl-9" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <div role="group" aria-label="Show" className="flex max-w-full gap-1 overflow-x-auto scrollbar-hide">{FILTERS.map(([id, label, match]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${filter === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{label} <span className="tabular-nums">{data.members.filter(match).length}</span></button>)}</div></div>
    <div className="workspace-card overflow-hidden">{data.loading ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading members…</p> : !list.length ? <p className="p-10 text-center text-sm text-muted-foreground">Nobody here yet.</p> : <ul className="divide-y divide-border">{list.slice(0, show).map(item => <li key={item.uid}><button onClick={() => onSelect(item.uid)} data-tone={tone[item.at.standing]} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-secondary/50 sm:grid-cols-[minmax(0,1.6fr)_1fr_1fr_110px] sm:px-5">
      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{item.email}</span></span>
      <span className="justify-self-end sm:justify-self-start"><span className="rounded-full bg-[hsl(var(--tone)/.13)] px-2.5 py-1 text-xs font-semibold text-[hsl(var(--tone))]">{says[item.at.standing]}</span></span>
      <span className="text-xs text-muted-foreground sm:text-sm">{item.at.standing === "free" ? item.wants ? `Wants ${planName(config, item.wants)}` : "" : `${planName(config, item.at.plan)}${item.at.ends ? ` until ${shortDay(item.at.ends)}` : ""}`}</span>
      <span className="justify-self-end text-sm font-semibold tabular-nums">{item.cover ? `${rand(item.cover.monthly)}/mo` : ""}</span></button></li>)}</ul>}
      {list.length > show && <button className="w-full border-t border-border p-3 text-sm font-semibold text-primary" onClick={() => setShow(show + 40)}>Show more</button>}</div>
    {chosen && <PlanSheet key={chosen.uid} item={chosen} onClose={() => onSelect("")} onPay={() => onPay(chosen.uid)} refresh={() => void data.refresh()} />}
  </div>;
}
