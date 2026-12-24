import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { usingPostgres } from "@/lib/data/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import { logActivity } from "@/lib/activity";
import { rand, shortDay, type PaidPlan } from "@/lib/money";
import { payments, type Subscription } from "@/lib/payments";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const useMyPayments = () => { const { user } = useAuth(); return useQuery({ queryKey: ["my-payments", user?.uid], queryFn: payments.mine, enabled: usingPostgres && !!user, staleTime: 30_000 }); };

/** What Paystack said about the payment someone has just come back from. */
export function PaymentResult({ reference, onDone }: { reference: string; onDone: () => void }) {
  const client = useQueryClient(), asked = useRef("");
  const check = useMutation({ mutationFn: () => payments.confirm(reference), retry: 2, onSuccess: () => void client.invalidateQueries({ queryKey: ["my-payments"] }) });
  const { mutate } = check; useEffect(() => { if (asked.current !== reference) { asked.current = reference; mutate(); } }, [reference, mutate]);
  const state = check.isError ? "lost" : check.data?.status ?? "checking", again = <button className="member-action secondary" onClick={() => check.mutate()}>Check again</button>;
  return <section role="status" aria-label="Your payment" className="member-card flex flex-wrap items-center gap-4 p-5">
    <span className="member-tone-icon" data-tone={state === "paid" ? "mint" : state === "failed" ? "rose" : "amber"}>{state === "paid" ? <CheckCircle2 size={22} /> : state === "failed" ? <XCircle size={22} /> : <CreditCard size={22} />}</span>
    <div className="min-w-0 flex-1"><p className="font-semibold">{state === "paid" ? "Payment received. Your plan is open." : state === "failed" ? "That payment didn't go through" : state === "checking" ? "Checking your payment…" : state === "pending" ? "Paystack is still working on it" : "We couldn't check your payment"}</p>
      <p className="mt-1 text-sm text-muted-foreground">{state === "paid" ? "Everything on it is ready to use." : state === "failed" ? "You weren't charged. You can try again below." : state === "checking" ? "This takes a few seconds." : "If you paid, your plan opens by itself as soon as Paystack confirms it. Don't pay again."}</p></div>
    {(state === "pending" || state === "lost") && again}{(state === "paid" || state === "failed") && <button className="member-action secondary" onClick={onDone}>Done</button>}
  </section>;
}

/** The card payment someone already has, and how to change or stop it. */
export function MySubscription({ sub, name, test }: { sub: Subscription; name: string; test: boolean }) {
  const client = useQueryClient(), online = useOnline(), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), ending = sub.status === "non-renewing", when = sub.next ? shortDay(sub.next) : "";
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); } };
  const stop = () => run(async () => { await payments.cancel(); void logActivity("payment.stop"); await client.invalidateQueries({ queryKey: ["my-payments"] }); toast.success("Your card won't be charged again"); });
  return <section aria-label="Your card payment" className="member-card flex flex-wrap items-center gap-4 p-5">
    <span className="member-tone-icon" data-tone={sub.status === "attention" ? "rose" : ending ? "amber" : "mint"}><CreditCard size={22} /></span>
    <div className="min-w-0 flex-1 basis-60"><p className="font-semibold">{sub.status === "attention" ? "Your last payment didn't go through" : ending ? `${name} won't renew` : `${name}, ${rand(sub.cents)} every ${sub.months === 12 ? "year" : "month"}`}{test && " (test)"}</p>
      <p className="mt-1 text-sm text-muted-foreground">{sub.status === "attention" ? `Update your card to keep ${name}.${when ? ` Paystack tries again on ${when}.` : ""}` : ending ? `Your card won't be charged again. You keep ${name} until your paid time ends.` : `${when ? `Next payment ${when}` : "Renews by itself"}${sub.card ? `, ${sub.card}` : ""}.`}</p></div>
    {!ending && <div className="flex flex-wrap gap-2"><button className="member-action secondary" disabled={!online || busy} onClick={() => run(async () => { window.location.assign((await payments.card()).url); })}>Change card</button><button className="member-action secondary" disabled={!online || busy} onClick={() => setAsking(true)}>Stop renewing</button></div>}
    <AlertDialog open={asking} onOpenChange={setAsking}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Stop renewing {name}?</AlertDialogTitle><AlertDialogDescription>Your card won't be charged again. You keep {name} until the time you've paid for ends, then you move to Free. Everything you've saved stays.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep {name}</AlertDialogCancel><AlertDialogAction onClick={() => void stop()}>Stop renewing</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}

/** The last look before Paystack: what it costs, that it renews, and what it replaces. */
export function BuyPlan({ plan, months, name, cents, replaces, test, onClose }: { plan: PaidPlan; months: 1 | 12; name: string; cents: number; replaces: string; test: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), each = months === 12 ? "year" : "month";
  async function go() { setBusy(true); setError(""); try { const { url } = await payments.checkout(plan, months); void logActivity("payment.start", { plan: name }); window.location.assign(url); } catch (failure) { setError((failure as Error).message); setBusy(false); } }
  return <AlertDialog open onOpenChange={open => !open && !busy && onClose()}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{name} for {rand(cents)} a {each}</AlertDialogTitle><AlertDialogDescription>You pay {rand(cents)} today, then the same every {each} until you stop. You can stop at any time on this page and keep {name} until your paid time ends.</AlertDialogDescription></AlertDialogHeader>
    {replaces && <p className="rounded-xl bg-tone-amber/10 p-3 text-sm">{replaces}</p>}{test && <p className="rounded-xl bg-tone-amber/10 p-3 text-sm">Test mode: use Paystack's test card. No real money moves.</p>}
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck size={16} className="shrink-0" />You pay on Paystack's page. We never see your card number.</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={busy}>Not now</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); void go(); }}>{busy ? "Opening Paystack…" : "Continue to payment"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}
