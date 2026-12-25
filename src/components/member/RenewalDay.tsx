import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import { logActivity } from "@/lib/activity";
import { nth, rand, shortDay } from "@/lib/money";
import { payments, type Subscription } from "@/lib/payments";
import { countOf } from "@/lib/units";
import "./pay.css";

/** Picks the day a plan renews, and says exactly what is charged now and what comes after. */
export default function RenewalDay({ sub, name, onClose, onWaiting }: { sub: Subscription; name: string; onClose: () => void; onWaiting: (reference: string) => void }) {
  const { user } = useAuth(), client = useQueryClient(), online = useOnline(), [chosen, setChosen] = useState<number | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  // The prices come from the server, so what is shown is exactly what is charged.
  const { data, error, isFetching, refetch } = useQuery({ queryKey: ["renewal-days", user?.uid], queryFn: payments.days, staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: false });
  const pick = data?.choices.find(choice => choice.day === chosen && choice.days), yearly = sub.months === 12;
  const after = (day: number, date: string) => yearly ? `every year on ${new Date(date).toLocaleDateString("en-ZA", { day: "numeric", month: "long" })}` : `on the ${nth(day)} of every month`;
  const move = async () => {
    if (!pick) return; setBusy(true); setProblem("");
    try {
      const done = await payments.move(pick.day, pick.cents); void logActivity("payment.day");
      if (done.status === "open") { window.location.assign(done.url!); return; }
      await client.invalidateQueries({ queryKey: ["my-payments"] });
      if (done.status === "paid") toast.success(`Done. ${name} now renews ${after(pick.day, pick.date)}.`); else onWaiting(done.reference);
      onClose();
    } catch (failure) { setProblem((failure as Error).message); setBusy(false); if ((failure as { code?: string }).code === "price-changed") void refetch(); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl">
    <DialogHeader><DialogTitle className="text-2xl tracking-tight">When should {name} renew?</DialogTitle><DialogDescription>Line it up with payday. You only pay for the extra days until then.</DialogDescription></DialogHeader>
    {error ? <div role="alert" className="py-3 text-sm"><p>{(error as Error).message}</p>{!["day-soon", "moving", "none", "day-closed"].includes((error as { code?: string }).code ?? "") && <button className="member-action mt-4" onClick={() => void refetch()}>Try again</button>}</div>
      : !data ? <div role="status" aria-label="Loading the days" className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">{[1, 2, 3, 4, 5].map(key => <div key={key} className="h-[86px] animate-pulse rounded-2xl bg-secondary" />)}</div> : <>
      <div role="radiogroup" aria-label="Renewal day" className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">{data.choices.map(choice => { const now = !choice.days, on = chosen === null ? now : chosen === choice.day, joined = choice.day === data.joined;
        return <button key={choice.day} type="button" role="radio" aria-checked={on} aria-label={`${nth(choice.day)}${now ? ", your day now" : ""}${joined ? ", the day you joined" : ""}`} disabled={busy} className="pay-day" onClick={() => { setChosen(now ? null : choice.day); setProblem(""); }}><strong>{choice.day}<small>{nth(choice.day).replace(/\d+/, "")}</small></strong><span>{now ? "Now" : joined ? "Day you joined" : `+ ${rand(choice.cents)}`}</span></button>; })}</div>
      {pick ? <div className="rounded-2xl bg-secondary/60 p-5">
        <div className="pay-line" aria-hidden="true"><i /><i style={{ flexBasis: `${Math.max(8, Math.min(60, pick.days / 31 * 60))}%` }} /></div><p className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Paid until {shortDay(data.next)}</span><span>{shortDay(pick.date)}</span></p>
        <dl className="mt-5 space-y-3 text-[15px]"><div className="flex items-baseline justify-between gap-4"><dt>Today, for {countOf(pick.days, "extra day")}</dt><dd className="text-2xl font-bold tabular-nums">{rand(pick.cents)}</dd></div><div className="flex items-baseline justify-between gap-4 border-t border-border pt-3"><dt>From {shortDay(pick.date)}, {after(pick.day, pick.date)}</dt><dd className="font-semibold tabular-nums">{rand(sub.cents)}</dd></div></dl>
      </div> : <p className="text-sm text-muted-foreground">You renew {after(data.choices.find(choice => !choice.days)?.day ?? new Date(data.next).getDate(), data.next)}. Pick another day to see what it costs.</p>}
      {(chosen === 28 || (!pick && !data.choices.some(choice => choice.day === 28 && !choice.days))) && <p className="text-xs text-muted-foreground">The 28th is the latest, because February has no more than that every year.</p>}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <button type="button" className="member-action large min-h-14 w-full !text-base" disabled={!pick || busy || !online || isFetching} onClick={() => void move()}>{busy ? "Moving your renewal day…" : pick ? `Pay ${rand(pick.cents)} and move to the ${nth(pick.day)}` : "Choose a day"}</button>
      {pick && sub.card && <p className="text-center text-xs text-muted-foreground">Charged to your {sub.card.charAt(0).toUpperCase() + sub.card.slice(1)}.</p>}</>}
  </DialogContent></Dialog>;
}
