import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, CalendarClock, Check, CreditCard, Crown, Landmark, Lock, QrCode, Smartphone, Wallet, Zap, type LucideIcon } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import { useMyPayments } from "@/components/member/CardPayments";
import { PayHere, type Waiting } from "@/components/member/PayHere";
import { waitsUntil } from "@/components/member/PlanStatus";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useOnline } from "@/hooks/useOnline";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { logActivity } from "@/lib/activity";
import { allAvailableFeaturesFree, expiryMillis, planFeatures, trialDaysLeft } from "@/lib/feature-access";
import { memberGreetingName } from "@/lib/member-identity";
import { addMonths, paidUntil, planName, planPrice, priceFor, rand, shortDay, type PaidPlan } from "@/lib/money";
import { cellphone, fits, openPaystack, payments, renews, WAYS, type Opened, type Order, type Way } from "@/lib/payments";
import { offerWords, WasPrice } from "@/components/member/YearPrice";
import { parseMonthlyPrice, yearOffer } from "@/lib/plan-pricing";
import "@/components/member/pay.css";

type Choice = Way | "card";
const LOOK: Record<Choice, { name: string; hint: string; icon: LucideIcon; tone: string }> = {
  card: { name: "Card", hint: "Visa, Mastercard or Amex", icon: CreditCard, tone: "violet" }, apple_pay: { name: WAYS.apple_pay, hint: "Confirm with Face ID or Touch ID", icon: Smartphone, tone: "rose" }, google_pay: { name: WAYS.google_pay, hint: "A card saved in your Google Wallet", icon: Wallet, tone: "mint" },
  capitec_pay: { name: WAYS.capitec_pay, hint: "Approve it in your Capitec app", icon: Smartphone, tone: "blue" }, eft: { name: WAYS.eft, hint: "Pay straight from your bank account", icon: Landmark, tone: "amber" }, qr: { name: WAYS.qr, hint: "Scan a code with SnapScan or your banking app", icon: QrCode, tone: "violet" },
};

/** Kilojoy's own checkout: what they get, how they pay and whether it renews. Paystack's secure window opens on top for card details and Instant EFT.
 * Capitec Pay and Scan to Pay finish on our own screen. */
export default function Checkout() {
  const { config, member, loading } = useFeatureAccess(), online = useOnline(), go = useNavigate(), [params, setParams] = useSearchParams(), { data: pay, isLoading } = useMyPayments();
  const [way, setWay] = useState<Choice>("card"), [renew, setRenew] = useState(true), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), opened = useRef<{ key: string; page: Opened } | null>(null), asked = useRef<{ key: string; request: Waiting } | null>(null), number = useRef<HTMLInputElement>(null), { user, userProfile } = useAuth(), { motionEnabled } = useSessionMotion(), [phone, setPhone] = useState(""), [waiting, setWaiting] = useState<Waiting | null>(null);
  // Pressing Back on Paystack's page can bring this one back exactly as it was left, still waiting.
  useEffect(() => { const back = (event: PageTransitionEvent) => { if (event.persisted) setBusy(false); }; window.addEventListener("pageshow", back); return () => window.removeEventListener("pageshow", back); }, []);
  const plan = params.get("plan") as PaidPlan, months = params.get("yearly") ? 12 : 1, each = months === 12 ? "year" : "month", valid = plan === "plus" || plan === "pro";
  if (loading || isLoading) return <AppLayout><p role="status" className="p-7 text-sm text-muted-foreground">Opening checkout…</p></AppLayout>;
  const cents = valid && parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice)?.symbol === "R" ? priceFor(config, plan, months) : null;
  if (!pay?.open || !cents || allAvailableFeaturesFree(config) || waitsUntil(member, plan) || (plan === "pro" && !config.membership.sellPremium && pay.sub?.plan !== "pro")) return <Navigate to="/membership" replace />;

  const name = planName(config, plan), sub = pay.sub && pay.sub.status !== "non-renewing" ? pay.sub : null, ends = expiryMillis(member.expiresAt), trial = trialDaysLeft(member), once = !(way === "card" || renews(way)) || !renew;
  const same = sub?.status === "active" && sub.plan === plan && sub.months === months, saved = months === 12 ? planPrice(config, plan)! * 12 - cents : 0, offer = months === 12 ? yearOffer(config.membership) : null, usual = planPrice(config, plan)! * config.membership.yearMonths;
  const note = same ? "" : sub?.status === "attention" ? "This replaces the payment that failed. You won't be charged for that one." : sub ? sub.plan === plan ? `Your ${sub.months === 12 ? "yearly" : "monthly"} payment stops. The time you've already paid for is added on.` : `${planName(config, sub.plan)} stops and ${name} starts today. Time left on ${planName(config, sub.plan)} isn't carried over.`
    : member.plan !== "free" && member.plan !== plan && ends && ends > Date.now() ? `${name} replaces the ${planName(config, member.plan)} plan you have until ${shortDay(ends)}.` : member.plan === "free" && trial ? `Your plan starts today. The ${trial} ${trial === 1 ? "day" : "days"} left on your free trial ${trial === 1 ? "isn't" : "aren't"} added on.` : "";
  const holder = memberGreetingName(userProfile, user?.displayName), PlanIcon = plan === "pro" ? Crown : Zap, slide = { duration: motionEnabled ? .28 : 0, ease: [.3, .8, .3, 1] as const };
  const below = plan === "pro" ? "plus" : "free", has = new Set(planFeatures(config, below).map(feature => feature.id)), adds = planFeatures(config, plan).filter(feature => !has.has(feature.id));

  async function payNow() {
    const cell = way === "capitec_pay" ? cellphone(phone) : null; if (way === "capitec_pay" && !cell) { setProblem("Enter a South African cellphone number, like 082 123 4567."); number.current?.focus(); return; }
    const order: Order = { plan, months, once, way, cents: cents!, ...(cell ? { phone: cell } : {}) }, key = JSON.stringify(order); setBusy(true); setProblem("");
    try {
      // Going back and choosing the same thing again picks up the request that's still open.
      if (asked.current?.key === key && asked.current.request.until > Date.now()) { setWaiting(asked.current.request); return; }
      // Closing the window and trying again carries on with the same payment.
      const page = opened.current?.key === key ? opened.current.page : await payments.checkout(order); if ("url" in page) opened.current = { key, page }; void logActivity("payment.start", { plan: name });
      if (!("url" in page)) { const started = Date.now(), request = { ...page, way: way as Waiting["way"], cents: cents!, phone: cell ?? undefined, started, until: started + (page.seconds ?? 15 * 60) * 1000 }; asked.current = { key, request }; setWaiting(request); return; }
      const result = await openPaystack(page);
      // A bank payment may have gone through even though they closed the window, so that gets checked.
      if (result === "paid" || !(way === "card" || renews(way))) { go(`/membership?paid=${page.reference}`); return; }
      setProblem("You closed the payment window. You weren't charged, and you can try again.");
    } catch (error) { opened.current = null; setProblem((error as Error).message); }
    setBusy(false);
  }
  const leave = () => { setWaiting(null); setBusy(false); };

  return <AppLayout><div className="mx-auto max-w-5xl px-4 pb-10 md:px-7">
    <Link to="/membership" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground"><ArrowLeft size={16} />Plans</Link>
    <h1 className="mt-2 text-3xl font-semibold tracking-tight">Get {name}</h1>
    <div className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_22rem]">
      <section aria-label="Your order" data-plan={plan} className="pay-pass relative lg:sticky lg:top-24 lg:order-2">
        <span className="pay-pass-shine" aria-hidden="true" key={`${plan}${months}`} />
        <div className="pay-pass-top"><PlanIcon className="pay-pass-mark" strokeWidth={1.1} aria-hidden="true" />
          <p className="text-sm font-semibold">Kilojoy</p><p className="mt-7 text-4xl font-bold tracking-tight">{name}</p>
          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">{([...(holder ? [["Member", holder]] : []), ["Open until", shortDay(paidUntil(member, plan, months))]] as [string, string][]).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 max-w-[11rem] truncate font-semibold">{value}</dd></div>)}</dl></div>
        <div className="pay-pass-tear" />
        <div className="pay-pass-stub">
          <div role="radiogroup" aria-label="How long" className="grid grid-cols-2 rounded-full border border-border bg-background p-1">{([[1, "Monthly"], [12, "Yearly"]] as const).map(([value, label]) => <button key={value} role="radio" aria-checked={months === value} disabled={busy} onClick={() => setParams({ plan, ...(value === 12 ? { yearly: "1" } : {}) }, { replace: true })} className={`relative min-h-10 rounded-full text-sm font-semibold ${months === value ? "text-primary-foreground" : "text-muted-foreground"}`}>{months === value && <motion.span layoutId="pay-term" transition={motionEnabled ? { type: "spring", stiffness: 420, damping: 34 } : { duration: 0 }} className="absolute inset-0 rounded-full bg-primary" />}<span className="relative">{label}</span></button>)}</div>
          <p className="mt-5 text-sm text-muted-foreground">You pay today</p>
          <motion.p key={cents} initial={motionEnabled ? { y: 14, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }} transition={slide} className="mt-1 text-5xl font-bold tracking-tight tabular-nums">{offer && <WasPrice text={rand(usual)} className="mr-3 text-2xl font-semibold tracking-normal" />}{rand(cents)}</motion.p>
          {offer ? <><p className="mt-2 text-sm font-semibold text-tone-mint">You save {rand(usual - cents)}</p><p className="mt-1 text-sm text-muted-foreground">{offerWords(offer, rand(usual))}{!once && ` If yours keeps renewing, you keep paying ${rand(cents)}.`}</p></> : saved > 0 && <p className="mt-2 text-sm font-semibold text-tone-mint">You save {rand(saved)} on a year</p>}
          <p className="mt-4 flex gap-2.5 text-sm"><CalendarClock size={18} className="pay-accent mt-0.5 shrink-0" /><span>{once ? `Yours until ${shortDay(paidUntil(member, plan, months))}. Nothing renews.` : `Next payment ${shortDay(addMonths(new Date(), months))}, then every ${each}. Stop any time.`}</span></p>
          {adds.length > 0 && <div className="mt-5 hidden border-t border-border pt-5 lg:block"><p className="text-sm font-semibold">Everything in {planName(config, below)}, plus</p><ul className="mt-3 space-y-2.5">{adds.map(feature => <li key={feature.id} className="flex gap-2 text-sm"><Check size={16} className="pay-accent mt-0.5 shrink-0" />{config.features[feature.id].label || feature.label}</li>)}</ul></div>}
        </div>
      </section>
      {same ? <section className="member-card p-6"><p className="font-semibold">You already pay for {name} every {each}</p><p className="mt-1 text-sm text-muted-foreground">You can change your card or stop it on the plans page.</p><Link to="/membership" className="member-action mt-5">See my plan</Link></section> : waiting ? <PayHere key={waiting.reference} request={waiting} plan={name} online={online} onPaid={reference => go(`/membership?paid=${reference}`)} onAgain={() => { asked.current = null; leave(); void payNow(); }} onBack={leave} /> : <section aria-label="Payment" className="member-card p-5 sm:p-6">
        <h2 className="text-lg font-semibold">How do you want to pay?</h2>
        <div role="radiogroup" aria-label="How do you want to pay?" className="mt-4 grid gap-3">{(["card", ...(Object.keys(WAYS) as Way[]).filter(item => pay.ways.includes(item) && fits(item))] as Choice[]).map(item => { const { name: label, hint, icon: Icon, tone } = LOOK[item], on = way === item; return <div key={item} className={`pay-way pay-tone-${tone} ${on ? "is-on" : ""}`}>
          <button type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => { setWay(item); setProblem(""); }}><span className="pay-way-icon"><Icon size={22} /></span><span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">{label}</span><span className="block text-sm text-muted-foreground">{hint}</span></span>
            <span aria-hidden="true" className="pay-way-dot">{on && <Check size={14} strokeWidth={3.4} />}</span></button>
          <AnimatePresence initial={false}>{on && item === "capitec_pay" && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={slide}><div className="pay-way-more"><label htmlFor="capitec-number" className="text-sm font-semibold">Cellphone number on your Capitec account</label>
            <input ref={number} id="capitec-number" type="tel" inputMode="tel" autoComplete="tel" placeholder="082 123 4567" maxLength={20} value={phone} disabled={busy} aria-describedby="capitec-note" onChange={event => { setPhone(event.target.value); setProblem(""); }} onKeyDown={event => { if (event.key === "Enter" && online) void payNow(); }} className="pay-number mt-2" />
            <p id="capitec-note" className="mt-2 text-sm text-muted-foreground">The request to pay goes to the Capitec app on this number. We don't keep it.</p></div></motion.div>}</AnimatePresence></div>; })}</div>
        <h2 className="mt-7 text-lg font-semibold">When your {each} is up</h2>
        {way === "card" || renews(way) ? <div role="radiogroup" aria-label={`When your ${each} is up`} className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">{([[true, `Renew every ${each}`, "Stop any time. You can choose the day once you've paid"], [false, `Pay once for one ${each}`, "Ends by itself"]] as const).map(([value, label, hint]) => <button key={label} type="button" role="radio" aria-checked={renew === value} disabled={busy} onClick={() => setRenew(value)} className={`rounded-2xl border p-4 text-left transition-colors ${renew === value ? "border-primary bg-primary/10" : "border-border"}`}><span className="block font-semibold">{label}</span><span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span></button>)}</div>
          : <p className="mt-2 text-sm text-muted-foreground">{LOOK[way].name} can't renew by itself, so this pays for one {each}. We'll remind you before it ends.</p>}
        {note && <p className="mt-5 rounded-xl bg-tone-amber/10 p-3.5 text-sm">{note}</p>}{pay.test && <p className="mt-3 rounded-xl bg-tone-amber/10 p-3.5 text-sm">{way === "card" || renews(way) ? "Test mode: use Paystack's test card. No real money moves." : "Test mode: no real money moves."}</p>}
        {problem && <p role="alert" className="mt-5 text-sm text-destructive">{problem}</p>}
        <button className="member-action large mt-6 min-h-14 w-full !text-lg" disabled={busy || !online} onClick={() => void payNow()}><Lock size={17} />{busy ? way === "capitec_pay" ? "Sending the request…" : way === "qr" ? "Getting your code…" : "Waiting for your payment…" : !online ? "Reconnect to pay" : `Pay ${rand(cents)}`}</button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Paystack handles the payment safely. We never see your card or bank details. <Link to="/terms" className="font-semibold underline">Terms</Link>, <Link to="/refunds" className="font-semibold underline">refunds and cancelling</Link></p>
      </section>}
    </div>
  </div></AppLayout>;
}
