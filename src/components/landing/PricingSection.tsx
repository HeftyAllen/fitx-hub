import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Check, Crown, Minus } from "lucide-react";
import { offerWords, WasPrice } from "@/components/member/YearPrice";
import { advertisedAccess, allAvailableFeaturesFree, paidPlans, trialName, TRIAL_DAYS, type AccessConfig, type PlanId } from "@/lib/feature-access";
import { compareFeatures, formatPrice, freeParts, offerPercent, parseMonthlyPrice, roadmapLines, yearlyMonths, yearlyPrice, yearOffer } from "@/lib/plan-pricing";
import { useLandingMotion } from "./useLandingMotion";

type Billing = "month" | "year";

function Cell({ on, plan, part }: { on: boolean; plan: string; part?: string }) {
  return <td className="landing-compare-cell">{part && !on ? <span className="text-sm font-semibold">{part}<span className="sr-only"> on {plan}</span></span> : on
    ? <><Check size={19} strokeWidth={3} className="mx-auto text-primary" aria-hidden="true" /><span className="sr-only">Included in {plan}</span></>
    : <><Minus size={17} className="mx-auto text-muted-foreground/50" aria-hidden="true" /><span className="sr-only">Not in {plan}</span></>}</td>;
}

export default function PricingSection({ config, startTo, startLabel }: { config: AccessConfig; startTo: string; startLabel: string }) {
  const moving = useLandingMotion();
  const { membership } = config, offer = yearOffer(membership), months = yearlyMonths(membership);
  const [picked, setBilling] = useState<Billing | null>(null), billing = picked ?? (offer ? "year" : "month");
  // Until the admin publishes a paid feature, the paid plans are previews and nothing is locked.
  const upcoming = allAvailableFeaturesFree(config);
  const paidVisible = !upcoming || membership.showFuturePlans;
  const plusPrice = parseMonthlyPrice(membership.plusPrice), proPrice = parseMonthlyPrice(membership.proPrice);
  const onSale = paidPlans(config), both = onSale.includes("pro"), topName = trialName(config);
  const canBillYearly = paidVisible && !!plusPrice && (!both || !!proPrice);
  const shownAccess = advertisedAccess(config), rows = compareFeatures(shownAccess);
  const plusExtras = roadmapLines(membership.plusRoadmap), proExtras = both ? roadmapLines(membership.proRoadmap) : [];
  const signup = `${startTo}${startTo.includes("?") ? "&" : "?"}next=${encodeURIComponent("/membership")}`;

  const lockedTo = (plan: "plus" | "pro") => rows.filter(row => row[plan] && !(plan === "plus" ? row.free : row.plus)).map(row => row.summary);
  const plans: { id: PlanId; name: string; price: string; monthly: typeof plusPrice; pitch: string; items: string[] }[] = [
    { id: "free", name: "Free", price: "R0", monthly: null, pitch: "The daily basics, for as long as you like.", items: [...rows.filter(row => row.free).map(row => row.summary), ...freeParts(shownAccess)] },
    ...(paidVisible ? [
      { id: "plus" as const, name: membership.plusName, price: membership.plusPrice, monthly: plusPrice, pitch: both ? "For planning every meal and chasing every record." : "For planning every meal, seeing every change and running with a coach in your ear.", items: [`Everything in Free`, ...lockedTo("plus")] },
      ...(both ? [{ id: "pro" as const, name: membership.proName, price: membership.proPrice, monthly: proPrice, pitch: "For training with a coach and a group behind you.", items: [`Everything in ${membership.plusName}`, ...lockedTo("pro")] }] : []),
    ] : []),
  ];

  return (
    <section id="pricing" className="scroll-mt-[72px] py-20 md:py-28">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-8">
          <div className="max-w-3xl">
            <h2 className="landing-heading">{paidVisible ? <><span className="block">Everything,</span>free for {TRIAL_DAYS} days.</> : "Start free."}</h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">{paidVisible ? `Every new account starts with all of ${topName}. After ${TRIAL_DAYS} days you move to Free, and you only pay if you pick a plan.` : "Every tool in the app is free right now."}</p>
          </div>
          {canBillYearly && (
            <div role="group" aria-label="Show prices" className="relative flex rounded-2xl border border-border bg-card p-1.5 text-sm font-semibold">
              {([["month", "Monthly"], ["year", "Yearly"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={billing === value} onClick={() => setBilling(value)} className={`relative min-h-11 rounded-xl px-5 transition-colors ${billing === value ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                  {billing === value && <motion.span layoutId={moving ? "billing" : undefined} className="absolute inset-0 rounded-xl bg-primary" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
                  <span className="relative">{label}{value === "year" && offer && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${billing === "year" ? "bg-primary-foreground/20" : "bg-primary/15 text-[hsl(var(--primary-ink))]"}`}>{offerPercent(offer, membership)}% off</span>}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <ul className={`mt-12 grid grid-cols-1 items-stretch gap-5 ${plans.length > 2 ? "lg:grid-cols-3" : plans.length > 1 ? "lg:grid-cols-2" : "max-w-xl"}`}>
          {plans.map(({ id, name, price, monthly, pitch, items }, index) => {
            const shown = monthly && canBillYearly && billing === "year" ? yearlyPrice(monthly, months) : monthly, deal = shown?.per === "year" ? offer : null, usual = monthly ? formatPrice(yearlyPrice(monthly, membership.yearMonths)) : "";
            const soon = upcoming && id !== "free";
            return (
              <motion.li key={id} data-plan={id} className="landing-plan member-card" initial={moving ? { opacity: 0, y: 90, rotateX: -18 } : false} whileInView={{ opacity: 1, y: 0, rotateX: 0 }} viewport={{ once: true, amount: .15 }} transition={{ delay: index * .11, type: "spring", stiffness: 110, damping: 17 }}>
                <div className="flex min-h-7 items-center justify-between gap-3">
                  <h3 className="text-xl font-bold">{name}</h3>
                  {soon ? <span className="landing-plan-tag">Opening soon</span> : id === "free" ? <span className="landing-plan-tag is-live">Open now</span> : null}
                </div>
                <p className="mt-6 flex flex-wrap items-baseline gap-x-2.5 overflow-hidden">
                  {deal && <WasPrice text={usual} className="text-2xl font-bold" />}
                  <motion.span key={shown?.per ?? price} initial={moving && shown ? { y: "70%", opacity: 0 } : false} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} className="text-6xl font-extrabold tabular-nums tracking-[-.06em]">{shown ? formatPrice(shown) : price}</motion.span>
                  {shown && <span className="text-sm opacity-75">a {shown.per}</span>}
                </p>
                <p className="mt-2 min-h-5 text-sm opacity-75">{shown?.per === "year" ? deal ? offerWords(deal, usual) : (membership.yearMonths < 12 ? `Pay for ${membership.yearMonths} ${membership.yearMonths === 1 ? "month" : "months"}, get 12` : "Paid once a year") : id === "free" ? "No card needed, no time limit" : soon ? "Planned price, nothing to pay today" : offer && monthly ? `Or ${formatPrice(yearlyPrice(monthly, months))} for a whole year` : ""}</p>
                <p className="mt-5 text-sm leading-relaxed">{pitch}</p>
                {id === "free" && paidVisible && (
                  <div className="landing-trial">
                    <Crown size={22} aria-hidden="true" />
                    <p><strong>First {TRIAL_DAYS} days: all of {topName}</strong>Then your account goes back to the Free features below. Nothing is charged.</p>
                  </div>
                )}
                <ul className={`mb-8 mt-6 grid gap-x-5 gap-y-3 text-sm font-medium ${plans.length === 2 ? "sm:grid-cols-2" : ""}`}>{items.map(item => <li key={item} className="flex gap-2.5"><Check size={17} strokeWidth={2.8} className="landing-plan-check mt-0.5 shrink-0" />{item}</li>)}</ul>
                <Link to={id === "free" ? startTo : signup} className={`member-action large landing-press mt-auto w-full ${id === "plus" ? "" : "secondary"}`}>{id === "free" ? startLabel : soon ? `Tell me when ${name} opens` : `Choose ${name}`}</Link>
              </motion.li>
            );
          })}
        </ul>

        {paidVisible && (
          <div className="mt-16 md:mt-24">
            <h3 className="text-2xl font-bold md:text-4xl">What you get on each plan</h3>
            {upcoming && <p className="mt-3 max-w-2xl text-muted-foreground">{both ? `${membership.plusName} and ${membership.proName} haven't opened yet, so nothing is locked until they do.` : `${membership.plusName} hasn't opened yet, so nothing is locked until it does.`}</p>}
            <table className={`landing-compare ${both ? "" : "is-two"}`}>
              <caption className="sr-only">Features included in {plans.map(plan => plan.name).join(", ")}</caption>
              <thead><tr><th scope="col"><span className="sr-only">Feature</span></th>{plans.map(plan => <th key={plan.id} scope="col">{plan.name}<small>{plan.id === "free" ? "R0" : plan.monthly ? `${formatPrice(plan.monthly)}/mo` : ""}</small></th>)}</tr></thead>
              <tbody>
                <tr className="landing-compare-trial"><th scope="row">Your first {TRIAL_DAYS} days<span>For every new account</span></th><td colSpan={plans.length}>Everything in {topName}, unlocked</td></tr>
                {rows.map(({ label, detail, part, free, plus, pro }) => (
                  <tr key={label}><th scope="row">{label}{detail && <span>{detail}</span>}</th><Cell on={free} part={part} plan="Free" /><Cell on={plus} plan={membership.plusName} />{both && <Cell on={pro} plan={membership.proName} />}</tr>
                ))}
                {plusExtras.length + proExtras.length > 0 && (
                  <Fragment>
                    <tr className="landing-compare-group"><th scope="rowgroup" colSpan={plans.length + 1}>Still being built for the paid plans</th></tr>
                    {plusExtras.map(item => <tr key={item}><th scope="row">{item}</th><Cell on={false} plan="Free" /><Cell on plan={membership.plusName} />{both && <Cell on plan={membership.proName} />}</tr>)}
                    {proExtras.map(item => <tr key={item}><th scope="row">{item}</th><Cell on={false} plan="Free" /><Cell on={false} plan={membership.plusName} /><Cell on plan={membership.proName} /></tr>)}
                  </Fragment>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
