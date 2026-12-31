import { Fragment } from "react";
import { Check, Minus } from "lucide-react";
import { advertisedAccess, paidPlans, trialName, TRIAL_DAYS, type AccessConfig } from "@/lib/feature-access";
import { compareFeatures, formatPrice, parseMonthlyPrice, roadmapLines } from "@/lib/plan-pricing";
import "./landing.css";

function Cell({ on, plan, part }: { on: boolean; plan: string; part?: string }) {
  return <td className="landing-compare-cell">{part && !on ? <span className="text-sm font-semibold">{part}<span className="sr-only"> on {plan}</span></span> : on
    ? <><Check size={19} strokeWidth={3} className="mx-auto text-primary" aria-hidden="true" /><span className="sr-only">Included in {plan}</span></>
    : <><Minus size={17} className="mx-auto text-muted-foreground/50" aria-hidden="true" /><span className="sr-only">Not in {plan}</span></>}</td>;
}

/** Everything on each plan, side by side. The website and the app show the same one. */
export default function PlanTable({ config }: { config: AccessConfig }) {
  const { membership } = config, both = paidPlans(config).includes("pro"), topName = trialName(config), rows = compareFeatures(advertisedAccess(config));
  const plusExtras = roadmapLines(membership.plusRoadmap), proExtras = both ? roadmapLines(membership.proRoadmap) : [];
  const plans = [{ id: "free", name: "Free", monthly: null }, { id: "plus", name: membership.plusName, monthly: parseMonthlyPrice(membership.plusPrice) }, ...(both ? [{ id: "pro", name: membership.proName, monthly: parseMonthlyPrice(membership.proPrice) }] : [])];
  return (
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
  );
}
