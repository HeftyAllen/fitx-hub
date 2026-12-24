import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Crown, ArrowUpRight, Sparkles, BellRing, Zap, Heart } from "lucide-react";
import { deleteField, doc, serverTimestamp, writeBatch } from "@/lib/data/firestore";
import { toast } from "sonner";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import { db } from "@/lib/firebase";
import { BuyPlan, MySubscription, PaymentResult, useMyPayments } from "@/components/member/CardPayments";
import { priceFor, shortDay, type PaidPlan } from "@/lib/money";
import { wayList } from "@/lib/payments";
import { formatPrice, parseMonthlyPrice, roadmapLines, yearlyPrice } from "@/lib/plan-pricing";
import { advertisedAccess, allAvailableFeaturesFree, currentPlan, expiryMillis, membershipInterestPlan, planFeatures, TRIAL_DAYS, trialDaysLeft, trialEndsAt, type PlanId } from "@/lib/feature-access";

export default function Membership() {
  const { config, member, fromCache, loading, error } = useFeatureAccess();
  const { user, userProfile } = useAuth();
  const online = useOnline();
  const [saving, setSaving] = useState(false), [yearly, setYearly] = useState(false), [buying, setBuying] = useState<PaidPlan | null>(null), [params, setParams] = useSearchParams();
  const pay = useMyPayments().data, sub = pay?.sub ?? null, months = yearly ? 12 : 1, paid = params.get("paid") ?? "";
  const expires = expiryMillis(member.expiresAt);
  const activePlan = currentPlan(member);
  const trialDays = trialDaysLeft(member);
  const nameOf = (plan: PlanId) => plan === "free" ? "Free" : plan === "plus" ? config.membership.plusName : config.membership.proName;
  const allFree = allAvailableFeaturesFree(config);
  const advertised = advertisedAccess(config);
  const interest = membershipInterestPlan(userProfile?.membershipInterest);
  const plans: PlanId[] = allFree && !config.membership.showFuturePlans ? ["free"] : ["free", "plus", "pro"];

  const canPay = !!pay?.open && !allFree, cents = (plan: PaidPlan) => parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice)?.symbol === "R" ? priceFor(config, plan, months) : null;
  const paysNow = (plan: PlanId) => sub?.plan === plan && sub.months === months && sub.status !== "non-renewing";
  const replaces = (plan: PaidPlan) => sub && sub.status !== "non-renewing" ? sub.plan === plan ? `Your ${sub.months === 12 ? "yearly" : "monthly"} payment stops. The time you've already paid for is added on.` : `${nameOf(sub.plan)} stops and ${nameOf(plan)} starts today. Time left on ${nameOf(sub.plan)} isn't carried over.` : !trialDays && member.plan !== "free" && member.plan !== plan && expires && expires > Date.now() ? `${nameOf(plan)} replaces the ${nameOf(member.plan)} plan you have until ${shortDay(expires)}.` : "";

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

  return <AppLayout><div className="max-w-6xl mx-auto px-4 md:px-7 space-y-7 member-content-stagger">
    <MemberPageHeader eyebrow="Your membership" title={config.membership.paywallTitle} description={config.membership.paywallDescription} />
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading membership settings…</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <>
      {paid && <PaymentResult reference={paid} onDone={() => setParams({}, { replace: true })} />}
      {sub && <MySubscription sub={sub} name={nameOf(sub.plan)} test={!!pay?.test} />}
      <div className="member-membership-banner p-5 sm:p-6 flex items-start gap-4"><span className="member-tone-icon" data-tone="mint"><Heart size={22} /></span><div><p className="font-semibold text-lg">{allFree ? "Everything available today is free." : trialDays ? `${nameOf("pro")} trial: ${trialDays} ${trialDays === 1 ? "day" : "days"} left` : `Your current membership: ${nameOf(activePlan)}`}</p><p className="text-sm text-muted-foreground mt-1">{allFree ? `Every tool is unlocked until paid plans open. You then get ${TRIAL_DAYS} days of ${nameOf("pro")} before moving to Free. Nothing is charged unless you choose a plan.` : trialDays ? `Everything is unlocked until ${new Date(trialEndsAt(member)!).toLocaleDateString()}. You then move to ${nameOf(member.plan)}, and you won't be charged for the trial.` : "See the tools included in each plan below. Your saved data stays with your account."}</p>{!trialDays && expires !== null && expires > Date.now() && <p className="text-xs mt-2">{nameOf(activePlan)} access until {new Date(expires).toLocaleDateString()}.</p>}{fromCache && <p className="text-xs text-muted-foreground mt-2">Showing last verified settings from this device.</p>}</div></div>
      {plans.length > 1 && <div role="radiogroup" aria-label="How often to pay" className="mx-auto flex w-fit rounded-full border border-border bg-card p-1">{([[false, "Monthly"], [true, config.membership.yearMonths < 12 ? `Yearly, ${12 - config.membership.yearMonths} ${config.membership.yearMonths === 11 ? "month" : "months"} free` : "Yearly"]] as const).map(([value, label]) => <button key={label} role="radio" aria-checked={yearly === value} onClick={() => setYearly(value)} className={`min-h-10 rounded-full px-5 text-sm font-semibold ${yearly === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>)}</div>}
      <div className={`grid ${plans.length > 1 ? "md:grid-cols-3" : "max-w-xl"} gap-5 items-stretch`}>
        {plans.map(plan => {
          const future = allFree && plan !== "free";
          const onTrial = trialDays > 0 && plan === "pro" && member.plan !== "pro";
          const below = plan === "pro" ? "plus" : plan === "plus" ? "free" : null;
          const already = below ? planFeatures(advertised, below).map(feature => feature.id) : [];
          const included = planFeatures(advertised, plan).filter(feature => !already.includes(feature.id));
          const extras = plan === "free" ? [] : roadmapLines(plan === "plus" ? config.membership.plusRoadmap : config.membership.proRoadmap);
          const monthly = plan === "free" ? null : parseMonthlyPrice(plan === "plus" ? config.membership.plusPrice : config.membership.proPrice);
          const Icon = plan === "free" ? Heart : plan === "plus" ? Zap : Crown;
          return <section key={plan} aria-label={`${nameOf(plan)} plan`} data-plan={plan} className={`member-plan-card member-card p-6 flex flex-col ${plan === activePlan ? "is-current" : ""}`}>
            <div className="flex items-center justify-between gap-2"><span className="member-tone-icon" data-tone={plan === "free" ? "mint" : plan === "plus" ? "violet" : "amber"}><Icon size={21} /></span><span className="member-plan-badge">{future ? "Coming soon" : onTrial ? "On trial" : plan === activePlan ? "Your current plan" : "Available plan"}</span></div>
            <h2 className="text-2xl font-semibold mt-5">{nameOf(plan)}</h2>
            <p className="text-2xl font-semibold mt-3">{plan === "free" ? "R0" : yearly && monthly ? `${formatPrice(yearlyPrice(monthly, config.membership.yearMonths))} / year` : plan === "plus" ? config.membership.plusPrice : config.membership.proPrice}</p>
            {monthly && yearly && <p className="text-sm text-muted-foreground mt-1">works out to {formatPrice({ ...monthly, amount: Math.round(monthly.amount * config.membership.yearMonths / 12 * 100) / 100 })} a month</p>}{monthly && !yearly && <p className="text-sm text-muted-foreground mt-1">or {formatPrice(yearlyPrice(monthly, config.membership.yearMonths))} a year</p>}
            <p className="text-xs text-muted-foreground mt-2 mb-6">{plan === "free" ? `Starts with ${TRIAL_DAYS} days of ${nameOf("pro")}` : future ? "Planned price · No charge today" : canPay ? "Let it renew, or pay once." : "Access is opened by our team"}</p>
            <p className="text-xs font-semibold mb-3">{below ? `Everything in ${nameOf(below)}, plus` : "Yours to keep"}</p>
            <ul className="space-y-3 mb-6 flex-1">
              {!below && <li className="flex gap-2 text-xs"><Check size={15} className="member-plan-accent shrink-0" />Profile, Today & support</li>}
              {included.map(feature => <li key={feature.id} className="flex gap-2 text-xs"><Check size={15} className="member-plan-accent shrink-0" />{config.features[feature.id].label || feature.label}</li>)}
              {extras.length > 0 && <li className="pt-3 text-xs font-semibold">Still being built</li>}
              {extras.map(line => <li key={line} className="flex gap-2 text-xs leading-relaxed"><Sparkles size={15} className="member-plan-accent shrink-0" />{line}</li>)}
            </ul>
            {future ? <><button disabled={!online || saving} onClick={() => saveInterest(plan as "plus" | "pro")} className="member-action secondary w-full" aria-pressed={interest === plan}><BellRing size={15} />{saving ? "Saving…" : interest === plan ? "Interest saved" : `Notify me about ${nameOf(plan)}`}</button></> : canPay && plan !== "free" && cents(plan) && !paysNow(plan) ? <button disabled={!online} onClick={() => setBuying(plan)} className={`member-action w-full ${plan === activePlan && !onTrial ? "secondary" : ""}`}>{sub?.plan === plan && sub.status !== "non-renewing" ? `Pay ${yearly ? "yearly" : "monthly"} instead` : plan === activePlan && !onTrial ? `Renew ${nameOf(plan)}` : `Get ${nameOf(plan)}`}</button> : plan === "free" || paysNow(plan) || (plan === activePlan && !onTrial) ? <div className="member-plan-footer text-xs"><Check size={15} />{plan === activePlan ? "You're on this plan" : "Included with your account"}</div> : config.membership.upgradeUrl ? <a href={config.membership.upgradeUrl} target="_blank" rel="noopener noreferrer" className="member-action w-full">{config.membership.upgradeLabel}<ArrowUpRight size={15} /></a> : <Link to="/support" className="member-action w-full">Ask about {nameOf(plan)}</Link>}
          </section>;
        })}
      </div>
      {interest && <div className="member-card p-4 flex flex-wrap items-center justify-between gap-3" role="status"><p className="text-xs text-muted-foreground">You've registered interest in {nameOf(interest)}. This does not start a subscription or change your access.</p><button onClick={() => saveInterest(null)} disabled={!online || saving} className="text-xs font-semibold text-primary">Remove my interest</button></div>}
      {!online && <p role="status" className="text-xs text-muted-foreground">Reconnect to save or update plan interest.</p>}
      <p className="text-xs text-muted-foreground pb-6">{allFree ? "Future plans are previews, not active subscriptions. Launch details and final pricing will be confirmed before paid plans open." : canPay ? `${wayList(pay?.ways ?? [], true)}, whichever you prefer. Paystack handles the payment, and your plan opens as soon as it's confirmed.` : "Membership changes appear when confirmed by our team. Opening a membership link does not change your access."}</p>
      {buying && <BuyPlan plan={buying} months={months} name={nameOf(buying)} cents={cents(buying)!} replaces={replaces(buying)} test={!!pay?.test} ways={pay?.ways ?? []} onClose={() => setBuying(null)} />}
    </>}
  </div></AppLayout>;
}
