import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Crown, Heart, Zap } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useOnline } from "@/hooks/useOnline";
import { logActivity } from "@/lib/activity";
import { expiryMillis, trialDaysLeft, trialEndsAt, trialName, TRIAL_DAYS, type AccessConfig, type MemberAccess, type PlanId } from "@/lib/feature-access";
import { rand, shortDay } from "@/lib/money";
import { payments, type Subscription } from "@/lib/payments";
import RenewalDay from "./RenewalDay";

/** The plan to show someone as theirs. One they pay for or were given always comes before the free trial. */
export function planHeld(member: MemberAccess, sub: Subscription | null) {
  const ends = expiryMillis(member.expiresAt), open = member.plan !== "free" && (ends === null || ends > Date.now()), paid = sub ? sub.plan : open ? member.plan : null;
  return { plan: (paid ?? (trialDaysLeft(member) ? "pro" : "free")) as PlanId, trial: !paid && trialDaysLeft(member) > 0, ends: open ? ends : sub?.next ? Date.parse(sub.next) : null };
}

/** Moving down to Pro would throw away the Premium time someone has paid for, so it waits until that ends. Answers when that is, or null when they can buy now. */
export const waitsUntil = (member: MemberAccess, plan: PlanId) => { const ends = expiryMillis(member.expiresAt); return plan === "plus" && member.plan === "pro" && ends && ends > Date.now() ? ends : null; };

/** One card that answers "what do I have, until when, and what will I pay", with the buttons to change it. */
export default function PlanStatus({ config, member, sub, allFree, test, onWaiting }: { config: AccessConfig; member: MemberAccess; sub: Subscription | null; allFree: boolean; test: boolean; onWaiting: (reference: string) => void }) {
  const client = useQueryClient(), online = useOnline(), [asking, setAsking] = useState(false), [moving, setMoving] = useState(false), [busy, setBusy] = useState(false);
  const { plusName, proName } = config.membership, { plan: held, trial, ends } = planHeld(member, sub), trialPlan = trialName(config), plan = trial && !config.membership.sellPremium ? "plus" : held, days = trialDaysLeft(member), renewing = sub && sub.status !== "non-renewing" ? sub : null;
  const name = plan === "free" ? "Free" : plan === "plus" ? plusName : proName, Icon = plan === "free" ? Heart : plan === "plus" ? Zap : Crown, trialEnd = days ? shortDay(trialEndsAt(member)!) : "";
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); } };
  const stop = () => run(async () => { await payments.cancel(); void logActivity("payment.stop"); await client.invalidateQueries({ queryKey: ["my-payments"] }); toast.success("Your card won't be charged again"); });

  const text = allFree ? `Everything is unlocked until paid plans open. You then get ${TRIAL_DAYS} days of ${trialPlan} before moving to Free. Nothing is charged unless you choose a plan.`
    : renewing?.status === "attention" ? `Your last payment didn't go through. Pay again now to keep ${name}. You can use another card or another way to pay.`
    : renewing ? "Renews by itself. Stop any time and keep the time you've paid for."
    : trial ? `Your free trial. Everything is unlocked until ${trialEnd}, then you move to Free. You won't be charged.`
    : plan === "free" ? "Yours to keep. Everything you save stays on your account."
    : ends ? `${name} won't renew. You keep it until ${shortDay(ends)}, then you move to Free.` : "Open on your account, with no end date.";
  const facts: [string, string][] = allFree ? [] : renewing ? [["You pay", `${rand(renewing.cents)} every ${renewing.months === 12 ? "year" : "month"}`], ...(renewing.next ? [[renewing.status === "attention" ? "Trying again" : "Next payment", shortDay(renewing.next)] as [string, string]] : []), ...(renewing.card ? [["Paid with", renewing.card.charAt(0).toUpperCase() + renewing.card.slice(1)] as [string, string]] : [])]
    : trial ? [["Days left", `${days} of ${TRIAL_DAYS}`]] : ends ? [["Ends", shortDay(ends)]] : [];

  return <section aria-label="Your plan" data-plan={allFree ? "free" : plan} className="member-pass p-6 sm:p-7">
    <div className="flex flex-wrap items-start gap-x-8 gap-y-6">
      <div className="min-w-0 flex-1 basis-72"><div className="flex items-center gap-4"><span className="member-tone-icon"><Icon size={22} aria-hidden="true" /></span><div><p className="text-sm text-muted-foreground">Your plan</p><h2 className="text-2xl font-semibold tracking-tight">{allFree ? "Everything is free" : `${name}${trial ? " trial" : ""}`}{test && sub && <span className="ml-2 align-middle text-sm font-medium text-muted-foreground">Test</span>}</h2></div></div>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">{text}{!allFree && !trial && plan === "plus" && days > 0 && config.membership.sellPremium && ` Your ${trialPlan} trial stays open until ${trialEnd}.`}</p></div>
      {facts.length > 0 && <dl className="flex flex-wrap gap-x-9 gap-y-4">{facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}</dl>}
    </div>
    {trial && !allFree && <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true"><div className="member-pass-bar h-full rounded-full" style={{ width: `${days / TRIAL_DAYS * 100}%` }} /></div>}
    {renewing && <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-5">{renewing.status === "attention" && <Link to={`/membership/checkout?plan=${renewing.plan}${renewing.months === 12 ? "&yearly=1" : ""}`} className="member-action">Pay again</Link>}{renewing.status === "active" && <button className="member-action secondary" disabled={!online || busy} onClick={() => setMoving(true)}><CalendarClock size={16} aria-hidden="true" />Change renewal day</button>}<button className="member-action secondary" disabled={!online || busy} onClick={() => run(async () => { window.location.assign((await payments.card()).url); })}>Change card</button><button className="member-action secondary" disabled={!online || busy} onClick={() => setAsking(true)}>Stop renewing</button></div>}
    {moving && renewing && <RenewalDay sub={renewing} name={name} onClose={() => setMoving(false)} onWaiting={onWaiting} />}
    <AlertDialog open={asking} onOpenChange={setAsking}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Stop renewing {name}?</AlertDialogTitle><AlertDialogDescription>Your card won't be charged again. You keep {name} until the time you've paid for ends, then you move to Free. Everything you've saved stays.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep {name}</AlertDialogCancel><AlertDialogAction onClick={() => void stop()}>Stop renewing</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
