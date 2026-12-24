import { useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarClock, Check, CreditCard, Landmark, Lock, QrCode, Smartphone, Wallet, type LucideIcon } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import { useMyPayments } from "@/components/member/CardPayments";
import { waitsUntil } from "@/components/member/PlanStatus";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useOnline } from "@/hooks/useOnline";
import { logActivity } from "@/lib/activity";
import { allAvailableFeaturesFree, expiryMillis, planFeatures, trialDaysLeft } from "@/lib/feature-access";
import { addMonths, paidUntil, planName, planPrice, priceFor, rand, shortDay, type PaidPlan } from "@/lib/money";
import { fits, openPaystack, payments, renews, WAYS, type Opened, type Order, type Way } from "@/lib/payments";
import { parseMonthlyPrice } from "@/lib/plan-pricing";

type Choice = Way | "card";
const LOOK: Record<Choice, { name: string; hint: string; icon: LucideIcon }> = {
  card: { name: "Card", hint: "Visa, Mastercard or Amex", icon: CreditCard }, apple_pay: { name: WAYS.apple_pay, hint: "Confirm with Face ID or Touch ID", icon: Smartphone }, google_pay: { name: WAYS.google_pay, hint: "A card saved in your Google Wallet", icon: Wallet },
  capitec_pay: { name: WAYS.capitec_pay, hint: "Approve it in your Capitec app", icon: Smartphone }, eft: { name: WAYS.eft, hint: "Pay straight from your bank account", icon: Landmark }, qr: { name: WAYS.qr, hint: "Scan a code with SnapScan or your banking app", icon: QrCode },
};

/** FitX's own checkout: what they get, how they pay and whether it renews. Paystack's secure window opens on top for the card or bank details. */
export default function Checkout() {
  const { config, member, loading } = useFeatureAccess(), online = useOnline(), go = useNavigate(), [params, setParams] = useSearchParams(), { data: pay, isLoading } = useMyPayments();
  const [way, setWay] = useState<Choice>("card"), [renew, setRenew] = useState(true), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), opened = useRef<{ key: string; page: Opened } | null>(null);
  const plan = params.get("plan") as PaidPlan, months = params.get("yearly") ? 12 : 1, each = months === 12 ? "year" : "month", valid = plan === "plus" || plan === "pro";
  if (loading || isLoading) return <AppLayout><p role="status" className="p-7 text-sm text-muted-foreground">Opening checkout…</p></AppLayout>;
  const cents = valid && parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice)?.symbol === "R" ? priceFor(config, plan, months) : null;
  if (!pay?.open || !cents || allAvailableFeaturesFree(config) || waitsUntil(member, plan)) return <Navigate to="/membership" replace />;

  const name = planName(config, plan), sub = pay.sub && pay.sub.status !== "non-renewing" ? pay.sub : null, ends = expiryMillis(member.expiresAt), trial = trialDaysLeft(member), once = !(way === "card" || renews(way)) || !renew;
  const same = sub?.status === "active" && sub.plan === plan && sub.months === months, saved = months === 12 ? planPrice(config, plan)! * 12 - cents : 0;
  const note = same ? "" : sub?.status === "attention" ? "This replaces the payment that failed. You won't be charged for that one." : sub ? sub.plan === plan ? `Your ${sub.months === 12 ? "yearly" : "monthly"} payment stops. The time you've already paid for is added on.` : `${planName(config, sub.plan)} stops and ${name} starts today. Time left on ${planName(config, sub.plan)} isn't carried over.`
    : member.plan !== "free" && member.plan !== plan && ends && ends > Date.now() ? `${name} replaces the ${planName(config, member.plan)} plan you have until ${shortDay(ends)}.` : member.plan === "free" && trial ? `Your plan starts today. The ${trial} ${trial === 1 ? "day" : "days"} left on your free trial ${trial === 1 ? "isn't" : "aren't"} added on.` : "";
  const below = plan === "pro" ? "plus" : "free", has = new Set(planFeatures(config, below).map(feature => feature.id)), adds = planFeatures(config, plan).filter(feature => !has.has(feature.id));

  async function payNow() {
    const order: Order = { plan, months, once, way, cents: cents! }, key = JSON.stringify(order); setBusy(true); setProblem("");
    try {
      // Closing the window and trying again carries on with the same payment.
      const page = opened.current?.key === key ? opened.current.page : await payments.checkout(order); opened.current = { key, page }; void logActivity("payment.start", { plan: name });
      const result = await openPaystack(page);
      // A bank payment may have gone through even though they closed the window, so that gets checked.
      if (result === "paid" || !(way === "card" || renews(way))) { go(`/membership?paid=${page.reference}`); return; }
      setProblem("You closed the payment window. You weren't charged, and you can try again.");
    } catch (error) { opened.current = null; setProblem((error as Error).message); }
    setBusy(false);
  }

  return <AppLayout><div className="mx-auto max-w-5xl px-4 pb-10 md:px-7">
    <Link to="/membership" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground"><ArrowLeft size={16} />Plans</Link>
    <h1 className="mt-2 text-3xl font-semibold tracking-tight">Get {name}</h1>
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
      <section aria-label="Your order" data-plan={plan} className="member-plan-card member-card p-6 lg:order-2">
        <div role="radiogroup" aria-label="How long" className="grid grid-cols-2 rounded-full border border-border bg-background p-1">{([[1, "Monthly"], [12, "Yearly"]] as const).map(([value, label]) => <button key={value} role="radio" aria-checked={months === value} disabled={busy} onClick={() => setParams({ plan, ...(value === 12 ? { yearly: "1" } : {}) }, { replace: true })} className={`min-h-10 rounded-full text-sm font-semibold ${months === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>)}</div>
        <p className="mt-6 text-sm text-muted-foreground">You pay today</p><p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">{rand(cents)}</p>
        {saved > 0 && <p className="mt-2 text-sm font-semibold text-tone-mint">You save {rand(saved)} on a year</p>}
        <p className="mt-4 flex gap-2.5 border-t border-border pt-4 text-sm"><CalendarClock size={18} className="member-plan-accent mt-0.5 shrink-0" /><span>{once ? `Yours until ${shortDay(paidUntil(member, plan, months))}. Nothing renews.` : `Next payment ${shortDay(addMonths(new Date(), months))}, then every ${each}. Stop any time.`}</span></p>
        {adds.length > 0 && <div className="hidden lg:block"><p className="mt-5 text-xs font-semibold">Everything in {planName(config, below)}, plus</p><ul className="mt-3 space-y-2.5">{adds.map(feature => <li key={feature.id} className="flex gap-2 text-sm"><Check size={16} className="member-plan-accent mt-0.5 shrink-0" />{config.features[feature.id].label || feature.label}</li>)}</ul></div>}
      </section>
      {same ? <section className="member-card p-6"><p className="font-semibold">You already pay for {name} every {each}</p><p className="mt-1 text-sm text-muted-foreground">You can change your card or stop it on the plans page.</p><Link to="/membership" className="member-action mt-5">See my plan</Link></section> : <section aria-label="Payment" className="member-card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">How do you want to pay?</h2>
        <div role="radiogroup" aria-label="How do you want to pay?" className="mt-4 grid gap-2.5">{(["card", ...(Object.keys(WAYS) as Way[]).filter(item => pay.ways.includes(item) && fits(item))] as Choice[]).map(item => { const { name: label, hint, icon: Icon } = LOOK[item], on = way === item; return <button key={item} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => { setWay(item); setProblem(""); }} className={`flex min-h-16 items-center gap-4 rounded-2xl border p-3.5 text-left transition-colors ${on ? "border-primary bg-primary/10" : "border-border"}`}>
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${on ? "bg-primary text-primary-foreground" : "bg-secondary"}`}><Icon size={21} /></span><span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-sm text-muted-foreground">{hint}</span></span>
          <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{on && <Check size={14} strokeWidth={3} />}</span></button>; })}</div>
        <h2 className="mt-7 text-lg font-semibold">When your {each} is up</h2>
        {way === "card" || renews(way) ? <div role="radiogroup" aria-label={`When your ${each} is up`} className="mt-4 grid gap-2.5 sm:grid-cols-2">{([[true, `Renew every ${each}`, "Keeps going until you stop it"], [false, `Pay once for one ${each}`, "Ends by itself"]] as const).map(([value, label, hint]) => <button key={label} type="button" role="radio" aria-checked={renew === value} disabled={busy} onClick={() => setRenew(value)} className={`rounded-2xl border p-4 text-left transition-colors ${renew === value ? "border-primary bg-primary/10" : "border-border"}`}><span className="block font-semibold">{label}</span><span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span></button>)}</div>
          : <p className="mt-2 text-sm text-muted-foreground">{LOOK[way].name} can't renew by itself, so this pays for one {each}. We'll remind you before it ends.</p>}
        {note && <p className="mt-5 rounded-xl bg-tone-amber/10 p-3.5 text-sm">{note}</p>}{pay.test && <p className="mt-3 rounded-xl bg-tone-amber/10 p-3.5 text-sm">Test mode: use Paystack's test card. No real money moves.</p>}
        {problem && <p role="alert" className="mt-5 text-sm text-destructive">{problem}</p>}
        <button className="member-action large mt-6 w-full text-base" disabled={busy || !online} onClick={() => void payNow()}><Lock size={17} />{busy ? "Waiting for your payment…" : !online ? "Reconnect to pay" : `Pay ${rand(cents)}`}</button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Paystack handles the payment safely. We never see your card or bank details. <Link to="/terms" className="font-semibold underline">Terms</Link></p>
      </section>}
    </div>
  </div></AppLayout>;
}
