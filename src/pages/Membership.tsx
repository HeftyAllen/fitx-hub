import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, BellRing, Check, Lock } from "lucide-react";
import { deleteField, doc, serverTimestamp, writeBatch } from "@/lib/data/firestore";
import { toast } from "sonner";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import { db } from "@/lib/firebase";
import { PaymentResult, useMyPayments } from "@/components/member/CardPayments";
import PlanStatus, { planHeld, waitsUntil } from "@/components/member/PlanStatus";
import { priceFor, shortDay, type PaidPlan } from "@/lib/money";
import { fits, WAYS, type Way } from "@/lib/payments";
import { formatPrice, parseMonthlyPrice, roadmapLines, yearlyMonths, yearlyPrice, yearOffer, freeParts, offerPercent } from "@/lib/plan-pricing";
import { offerWords, WasPrice } from "@/components/member/YearPrice";
import { advertisedAccess, allAvailableFeaturesFree, membershipInterestPlan, paidPlans, planFeatures, trialName, TRIAL_DAYS, type PlanId } from "@/lib/feature-access";

export default function Membership() {
  const { config, member, fromCache, loading, error } = useFeatureAccess();
  const { user, userProfile } = useAuth();
  const online = useOnline();
  const [saving, setSaving] = useState(false), [picked, setYearly] = useState<boolean | null>(null), offer = yearOffer(config.membership), yearly = picked ?? !!offer, yearCosts = yearlyMonths(config.membership), [params, setParams] = useSearchParams();
  const pay = useMyPayments().data, sub = pay?.sub ?? null, months = yearly ? 12 : 1, paid = params.get("paid") ?? "";
  const { plan: has, trial } = planHeld(member, sub), selling = paidPlans(config), held: PlanId = trial && !selling.includes("pro") ? "plus" : has;
  const nameOf = (plan: PlanId) => plan === "free" ? "Free" : plan === "plus" ? config.membership.plusName : config.membership.proName;
  const allFree = allAvailableFeaturesFree(config);
  const advertised = advertisedAccess(config);
  const interest = membershipInterestPlan(userProfile?.membershipInterest);
  const plans: PlanId[] = allFree && !config.membership.showFuturePlans ? ["free"] : ["free", "plus", ...(selling.includes("pro") || held === "pro" ? ["pro" as const] : [])];

  const canPay = !!pay?.open && !allFree, cents = (plan: PaidPlan) => parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice)?.symbol === "R" ? priceFor(config, plan, months) : null;
  const renewing = sub && sub.status !== "non-renewing" ? sub : null, paysNow = (plan: PlanId) => renewing?.status === "active" && renewing.plan === plan && renewing.months === months;
  const free = 12 - yearCosts;

  async function saveInterest(plan: "plus" | "pro" | null) {
    if (!user || !online || saving) return;
    setSaving(true);
    try {
      const value = plan ? { plan, createdAt: serverTimestamp() } : deleteField();
      const batch = writeBatch(db);
      batch.set(doc(db, "users", user.uid, "profile", "data"), { membershipInterest: value }, { merge: true });
      batch.set(doc(db, "users", user.uid), { membershipInterest: value }, { merge: true });
      await batch.commit();
      toast.success(plan ? `Interest in ${nameOf(plan)} saved. Your current access stays the same.` : "Plan interest removed");
    } catch {
      toast.error("Your interest could not be saved. Please try again.");
    } finally { setSaving(false); }
  }

  /** The one button on a plan. A plan they already have gets a quiet line instead. */
  const button = (plan: PlanId, future: boolean) => {
    const wide = "member-action large w-full", quiet = (label: string) => <p className="member-plan-footer min-h-12 text-sm"><Check size={16} aria-hidden="true" />{label}</p>;
    if (plan === "free") return quiet(held === "free" || allFree ? "Your plan" : "Always included");
    if (future) return <button disabled={!online || saving} onClick={() => saveInterest(plan)} className={`${wide} secondary`} aria-pressed={interest === plan}><BellRing size={16} aria-hidden="true" />{saving ? "Saving…" : interest === plan ? "Interest saved" : `Notify me about ${nameOf(plan)}`}</button>;
    const mine = held === plan && !trial;
    if (paysNow(plan)) return quiet("Your plan");
    const wait = waitsUntil(member, plan); if (canPay && wait) return <p className="flex min-h-12 items-center justify-center rounded-xl border border-border px-3 text-center text-sm text-muted-foreground">{renewing ? `Stop renewing ${nameOf("pro")} to move to ${nameOf(plan)} after ${shortDay(wait)}` : `Opens when ${nameOf("pro")} ends on ${shortDay(wait)}`}</p>;
    if (canPay && cents(plan)) return <Link to={`/membership/checkout?plan=${plan}${yearly ? "&yearly=1" : ""}`} className={`${wide} ${mine ? "secondary" : ""}`}>{renewing?.plan === plan && renewing.status === "attention" ? `Pay for ${nameOf(plan)} again` : renewing?.plan === plan ? `Pay ${yearly ? "yearly" : "monthly"} instead` : mine ? `Renew ${nameOf(plan)}` : held !== "free" && !trial ? `Switch to ${nameOf(plan)}` : `Get ${nameOf(plan)}`}</Link>;
    if (mine) return quiet("Your plan");
    return config.membership.upgradeUrl ? <a href={config.membership.upgradeUrl} target="_blank" rel="noopener noreferrer" className={wide}>{config.membership.upgradeLabel}<ArrowUpRight size={16} aria-hidden="true" /></a> : <Link to="/support" className={wide}>Ask about {nameOf(plan)}</Link>;
  };

  return <AppLayout><div className="mx-auto max-w-6xl space-y-8 px-4 pb-8 md:px-7 member-content-stagger">
    <MemberPageHeader title={config.membership.paywallTitle} description={config.membership.paywallDescription} />
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading membership settings…</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <>
      {paid && <PaymentResult reference={paid} onDone={() => setParams({}, { replace: true })} />}
      <PlanStatus config={config} member={member} sub={sub} allFree={allFree} test={!!pay?.test} onWaiting={reference => setParams({ paid: reference }, { replace: true })} />
      <section aria-labelledby="plans-title"><div className="flex flex-wrap items-center justify-between gap-4"><h2 id="plans-title" className="text-xl font-semibold tracking-tight">{held === "free" || trial || allFree ? "Choose a plan" : "All plans"}</h2>
        {plans.length > 1 && <div role="radiogroup" aria-label="How often to pay" className="flex rounded-full border border-border bg-card p-1">{([[false, "Monthly"], [true, offer ? `Yearly, ${offerPercent(offer, config.membership)}% off` : free ? `Yearly, ${free} ${free === 1 ? "month" : "months"} free` : "Yearly"]] as const).map(([value, label]) => <button key={label} role="radio" aria-checked={yearly === value} onClick={() => setYearly(value)} className={`min-h-10 rounded-full px-4 text-sm font-semibold sm:px-5 ${yearly === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>)}</div>}</div>
      <div className={`mt-5 grid grid-cols-1 ${plans.length > 2 ? "lg:grid-cols-3" : plans.length > 1 ? "lg:grid-cols-2" : "max-w-xl"} items-stretch gap-5`}>
        {plans.map(plan => {
          const future = allFree && plan !== "free", below = plan === "pro" ? "plus" : plan === "plus" ? "free" : null;
          const already = below ? planFeatures(advertised, below).map(feature => feature.id) : [], included = planFeatures(advertised, plan).filter(feature => !already.includes(feature.id));
          const extras = plan === "free" ? [] : roadmapLines(plan === "plus" ? config.membership.plusRoadmap : config.membership.proRoadmap), text = plan === "plus" ? config.membership.plusPrice : config.membership.proPrice, monthly = plan === "free" ? null : parseMonthlyPrice(text);
          const [amount, per] = plan === "free" ? ["R0", ""] : !monthly ? [text, ""] : yearly ? [formatPrice(yearlyPrice(monthly, yearCosts)), " / year"] : [formatPrice(monthly), " / month"];
          const deal = monthly && offer, usual = monthly ? formatPrice(yearlyPrice(monthly, config.membership.yearMonths)) : "";
          const mine = (held === plan && !allFree) || (allFree && plan === "free"), badge = future ? "Coming soon" : mine ? trial ? "On trial" : "Your plan" : "";
          return <section key={plan} aria-label={`${nameOf(plan)} plan`} data-plan={plan} className={`member-plan-card member-card flex flex-col p-6 ${plan === "free" && plans.length > 1 ? "max-lg:order-last" : ""} ${mine ? "is-current" : ""}`}>
            <div className="flex min-h-7 items-center justify-between gap-2"><h3 className="text-lg font-semibold">{nameOf(plan)}</h3>{badge && <span className="member-plan-badge">{badge}</span>}</div>
            <p className="mt-4">{deal && yearly && <WasPrice text={usual} className="mr-2.5 text-xl font-semibold text-muted-foreground" />}<span className={`${monthly || plan === "free" ? "text-4xl" : "text-2xl"} font-semibold tracking-tight tabular-nums`}>{amount}</span><span className="text-sm text-muted-foreground">{per}</span></p>
            <p className="mb-5 mt-1.5 min-h-5 text-sm text-muted-foreground">{plan === "free" ? `Starts with ${TRIAL_DAYS} days of ${trialName(config)}` : future ? "Planned price. No charge today." : monthly ? yearly ? `Works out to ${formatPrice({ ...monthly, amount: Math.round(monthly.amount * yearCosts / 12 * 100) / 100 })} a month` : `Or ${formatPrice(yearlyPrice(monthly, yearCosts))} a year` : ""}{deal && yearly && <span className="mt-1 block">{offerWords(deal, usual)}</span>}</p>
            {button(plan, future)}
            <p className="mb-3.5 mt-6 border-t border-border pt-5 text-sm font-semibold">{!below ? "What you get" : included.length ? `Everything in ${nameOf(below)}, plus` : `Everything in ${nameOf(below)}`}</p>
            <ul className="space-y-3 text-sm">{!below && <li className="flex gap-2.5"><Check size={17} className="member-plan-accent mt-0.5 shrink-0" aria-hidden="true" />Profile, Today and support</li>}{!below && freeParts(advertised).map(line => <li key={line} className="flex gap-2.5"><Check size={17} className="member-plan-accent mt-0.5 shrink-0" aria-hidden="true" />{line}</li>)}{included.map(feature => <li key={feature.id} className="flex gap-2.5"><Check size={17} className="member-plan-accent mt-0.5 shrink-0" aria-hidden="true" />{config.features[feature.id].label || feature.label}</li>)}</ul>
            {extras.length > 0 && <div className="mt-6 text-sm text-muted-foreground"><p className="font-semibold">Still being built</p><ul className="mt-2 space-y-1.5">{extras.map(line => <li key={line}>{line}</li>)}</ul></div>}
          </section>;
        })}
      </div></section>
      {canPay && <section aria-label="Ways to pay" className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm"><p className="flex items-center gap-2 text-muted-foreground"><Lock size={16} aria-hidden="true" />Paid safely through Paystack</p><ul className="flex flex-wrap gap-2">{["Visa", "Mastercard", "Amex", ...(Object.keys(WAYS) as Way[]).filter(way => pay!.ways.includes(way) && fits(way)).map(way => WAYS[way])].map(name => <li key={name} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">{name}</li>)}</ul></section>}
      {interest && <div className="member-card flex flex-wrap items-center justify-between gap-3 p-4" role="status"><p className="text-sm text-muted-foreground">You've registered interest in {nameOf(interest)}. This does not start a subscription or change your access.</p><button onClick={() => saveInterest(null)} disabled={!online || saving} className="min-h-10 text-sm font-semibold text-primary">Remove my interest</button></div>}
      {fromCache && <p className="text-xs text-muted-foreground">Showing the last plans saved on this device.</p>}
      {!online && <p role="status" className="text-xs text-muted-foreground">Reconnect to change your plan.</p>}
      {!canPay && <p className="text-xs text-muted-foreground">{allFree ? "Future plans are previews, not active subscriptions. Launch details and final pricing will be confirmed before paid plans open." : "Our team opens paid plans for you. Your access changes as soon as they confirm it."}</p>}
    </>}
  </div></AppLayout>;
}
