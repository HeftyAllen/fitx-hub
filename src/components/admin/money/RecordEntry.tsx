import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { doc, serverTimestamp, setDoc, Timestamp } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useOnline } from "@/hooks/useOnline";
import { teamError } from "@/hooks/useRows";
import { localDay } from "@/lib/coach-day";
import { logActivity } from "@/lib/activity";
import { METHOD, money, paidUntil, planName, priceFor, readRand, shortDay, type EntryKind, type Method, type PaidPlan } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import Choice from "../Choice";
import type { Money } from "./useMoney";

const typed = (cents: number | null) => cents === null ? "" : cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100);
/** Writes one line in the money book, and gives the member the plan they paid for. */
export default function RecordEntry({ data, member = "", kind: first = "payment", onClose }: { data: Money; member?: string; kind?: EntryKind; onClose: () => void }) {
  const { user } = useAuth(), { config } = useFeatureAccess(), online = useOnline(), box = useId();
  const [entry] = useState(() => crypto.randomUUID()), [kind, setKind] = useState<EntryKind>(first), [who, setWho] = useState(member), [plan, setPlan] = useState<PaidPlan | "none">("plus"), [months, setMonths] = useState("1");
  const [amount, setAmount] = useState(() => typed(priceFor(config, "plus", 1))), [touched, setTouched] = useState(false), [day, setDay] = useState(localDay()), [method, setMethod] = useState<Method>("eft"), [note, setNote] = useState(""), [open, setOpen] = useState(true), [saving, setSaving] = useState(false), [saved, setSaved] = useState(false), [error, setError] = useState("");
  const person = data.members.find(item => item.uid === who), forPlan = kind === "payment" && plan !== "none" && !!who, until = person && forPlan ? paidUntil(person.access, plan as PaidPlan, Number(months)) : null;
  useEffect(() => { if (!touched) setAmount(kind === "payment" && plan !== "none" ? typed(priceFor(config, plan, Number(months))) : ""); }, [kind, plan, months, touched, config]);
  async function save() {
    const cents = readRand(amount);
    if (cents === null) { setError("Type the amount in rand, such as 99 or 99.50."); return; }
    if (kind === "payment" && plan !== "none" && !person) { setError("Choose who paid, or set the plan to None."); return; }
    if (kind === "cost" && !note.trim()) { setError("Say what the money was spent on."); return; }
    setSaving(true); setError("");
    try {
      // The entry keeps one id while this window is open, so trying again never records it twice.
      await money.add({ id: entry, kind, cents, day, uid: kind === "cost" ? undefined : who || undefined, plan: forPlan ? plan as PaidPlan : undefined, months: forPlan ? Number(months) : undefined, method, note: note.trim() });
      setSaved(true); void data.refresh();
    } catch (failure) { setSaving(false); setError(teamError(failure, "The entry could not be saved. Check your connection and try again.")); return; }
    if (forPlan && open && person && until) try {
      await setDoc(doc(db, "memberAccess", person.uid), { plan, features: person.access.features, expiresAt: Timestamp.fromDate(until), trialStartedAt: person.access.trialStartedAt ?? null, updatedAt: serverTimestamp(), updatedBy: user!.uid });
      void logActivity("admin.membership.update", { memberId: person.uid, plan });
    } catch { setSaving(false); setError(`The payment is saved, but ${person.name}'s plan could not be opened. Try again; the payment won't be recorded twice.`); return; }
    toast.success(kind === "cost" ? "Cost recorded" : kind === "refund" ? "Refund recorded" : until && open ? `Payment recorded. ${person!.name} has ${planName(config, plan as PaidPlan)} until ${shortDay(until)}.` : "Payment recorded");
    onClose();
  }
  return <Dialog open onOpenChange={next => !next && !saving && onClose()}><DialogContent className="workspace-shell max-h-[92vh] overflow-y-auto sm:max-w-lg" data-role="admin">
    <DialogHeader><DialogTitle>Record money</DialogTitle><DialogDescription>For money that moved outside the app: cash, EFT or a card machine.</DialogDescription></DialogHeader>
    <form id={box} className="space-y-5" onSubmit={event => { event.preventDefault(); void save(); }}>
      <Choice label="What happened" value={kind} disabled={saved} options={[["payment", "Someone paid"], ["refund", "I refunded"], ["cost", "I spent"]]} onChange={value => { setKind(value); setError(""); }} />
      {kind !== "cost" && <div className="space-y-2"><Label htmlFor={`${box}who`}>{kind === "payment" ? "Who paid" : "Who got it back"}</Label><select id={`${box}who`} className="admin-select" value={who} disabled={saved} onChange={event => setWho(event.target.value)}><option value="">{plan === "none" || kind === "refund" ? "Nobody in the app" : "Choose a member"}</option>{data.members.map(item => <option key={item.uid} value={item.uid}>{item.name}{item.email && item.email !== item.name ? ` (${item.email})` : ""}</option>)}</select></div>}
      {kind === "payment" && <><Choice label="For which plan" value={plan} disabled={saved} options={[["plus", config.membership.plusName], ["pro", config.membership.proName], ["none", "None"]]} onChange={value => setPlan(value)} />
        {plan !== "none" && <Choice label="How long it covers" value={months} disabled={saved} options={[["1", "1 month"], ["3", "3 months"], ["6", "6 months"], ["12", "1 year"]]} onChange={value => setMonths(value)} />}</>}
      <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor={`${box}amount`}>Amount</Label><div className="relative"><span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R</span><Input id={`${box}amount`} inputMode="decimal" autoComplete="off" className="pl-7" value={amount} disabled={saved} onChange={event => { setTouched(true); setAmount(event.target.value); }} /></div></div>
        <div className="space-y-2"><Label htmlFor={`${box}day`}>Day</Label><Input id={`${box}day`} type="date" value={day} max={localDay()} disabled={saved} onChange={event => setDay(event.target.value)} /></div></div>
      <Choice label="How" value={method} disabled={saved} options={(Object.keys(METHOD) as Method[]).map(id => [id, METHOD[id]] as const)} onChange={value => setMethod(value)} />
      <div className="space-y-2"><Label htmlFor={`${box}note`}>{kind === "cost" ? "What for" : "Note (optional)"}</Label><Input id={`${box}note`} maxLength={200} value={note} disabled={saved} placeholder={kind === "cost" ? "Hosting, equipment, adverts…" : "Payment reference"} onChange={event => setNote(event.target.value)} /></div>
      {forPlan && person && until && <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-secondary/40 p-4"><Label htmlFor={`${box}open`} className="text-sm leading-snug">Give {person.name} {planName(config, plan as PaidPlan)} until {shortDay(until)}</Label><Switch id={`${box}open`} checked={open} onCheckedChange={setOpen} /></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
    <DialogFooter><Button variant="outline" disabled={saving} onClick={onClose}>{saved ? "Close" : "Cancel"}</Button><Button type="submit" form={box} disabled={!online || saving}>{saving ? "Saving…" : saved ? "Try again" : "Save"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
