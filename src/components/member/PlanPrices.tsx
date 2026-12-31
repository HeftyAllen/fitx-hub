import { Check } from "lucide-react";
import { advertisedAccess, type AccessConfig } from "@/lib/feature-access";
import { compareFeatures, formatPrice, offerDay, parseMonthlyPrice, yearlyMonths, yearlyPrice, yearOffer } from "@/lib/plan-pricing";
import { WasPrice } from "./YearPrice";

type Paid = "plus" | "pro";
/** What a paid plan opens that the plan below it doesn't. */
export const opens = (config: AccessConfig, plan: Paid) => compareFeatures(advertisedAccess(config)).filter(row => row[plan] && !(plan === "plus" ? row.free : row.plus));
/** "R693 for a year until 31 January, or R99 a month." Plain words, for a line of text. Null when the price isn't an amount. */
export function priceWords({ membership }: AccessConfig, plan: Paid) {
  const monthly = parseMonthlyPrice(plan === "plus" ? membership.plusPrice : membership.proPrice), offer = yearOffer(membership); if (!monthly) return null;
  const year = formatPrice(yearlyPrice(monthly, yearlyMonths(membership)));
  return offer ? `${year} for a whole year if you buy by ${offerDay(offer)} (usually ${formatPrice(yearlyPrice(monthly, membership.yearMonths))}), or ${formatPrice(monthly)} a month` : `${formatPrice(monthly)} a month, or ${year} for a whole year`;
}
/** A plan's price and the short list of what it opens. */
export default function PlanPrices({ config, plan }: { config: AccessConfig; plan: Paid }) {
  const { membership } = config, name = plan === "plus" ? membership.plusName : membership.proName, text = plan === "plus" ? membership.plusPrice : membership.proPrice, monthly = parseMonthlyPrice(text), offer = yearOffer(membership), list = opens(config, plan);
  return <section aria-label={`${name} plan`} className="intro-plan is-paid"><div className="flex items-start justify-between gap-3"><h3>{name}</h3>
    {monthly ? <p className="text-right"><span className="intro-price">{offer && <WasPrice text={formatPrice(yearlyPrice(monthly, membership.yearMonths))} className="mr-2 text-lg font-semibold" />}{formatPrice(offer ? yearlyPrice(monthly, offer.months) : monthly)}<small> a {offer ? "year" : "month"}</small></span><span className="block text-sm opacity-85">{offer ? `or ${formatPrice(monthly)} a month` : `or ${formatPrice(yearlyPrice(monthly, membership.yearMonths))} a year`}</span></p> : <p className="font-bold">{text}</p>}</div>
    <ul>{list.slice(0, 6).map(row => <li key={row.id}><Check size={16} strokeWidth={2.8} aria-hidden="true" />{row.label}</li>)}</ul>
    {(list.length > 6 || offer) && <p className="mt-3 text-sm opacity-85">{list.length > 6 && `And ${list.length - 6} more. `}{offer && `Launch price until ${offerDay(offer)}.`}</p>}</section>;
}
