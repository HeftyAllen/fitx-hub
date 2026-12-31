import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { opens, priceWords } from "@/components/member/PlanPrices";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { doc, setDoc } from "@/lib/data/firestore";
import { allAvailableFeaturesFree, paidPlans, trialDaysLeft, trialEndsAt, trialName } from "@/lib/feature-access";
import { db } from "@/lib/firebase";
import { hasConsented } from "@/lib/legal";
import { shortDay } from "@/lib/money";
import { Mascot } from "@/components/BrandName";

/** Once, on the first visit to Today: you have a trial, this is what it opened, and this is what happens when it ends. */
export default function TrialWelcome() {
  const { user, userProfile } = useAuth(), { config, member, loading } = useFeatureAccess(), go = useNavigate(), [shut, setShut] = useState(false), days = trialDaysLeft(member), ends = trialEndsAt(member);
  // It waits for the question about privacy, and never shows to someone who already has a plan.
  if (shut || loading || !user || !userProfile || userProfile.trialWelcomed || !hasConsented(userProfile) || !days || !ends || member.plan !== "free" || allAvailableFeaturesFree(config)) return null;
  const name = trialName(config), top = paidPlans(config).at(-1)!, list = opens(config, "plus").concat(top === "pro" ? opens(config, "pro") : []), price = priceWords(config, top);
  // Kept with their account, so a second phone doesn't tell them again. If that fails they just see it once more.
  const close = (to?: string) => { setShut(true); void setDoc(doc(db, "users", user.uid, "profile", "data"), { trialWelcomed: true }, { merge: true }).catch(() => {}); if (to) go(to); };
  return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="member-shell !min-h-0 max-h-[92svh] max-w-md overflow-y-auto rounded-3xl p-0">
    <div className="trial-hello" aria-hidden="true"><Mascot /></div>
    <div className="px-6 pb-6"><DialogHeader className="text-left"><DialogTitle className="text-[28px] font-bold leading-tight tracking-tight">{days === 1 ? `Today is your last free day of ${name}` : `You have ${days} days of ${name}, free`}</DialogTitle><DialogDescription className="text-[15px] leading-relaxed">Everything is open until {shortDay(ends)}. We don't have your card, so nothing can be charged.</DialogDescription></DialogHeader>
      <p className="mt-4 text-[15px] font-semibold">Try these while they're open</p><ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm leading-snug">{list.slice(0, 6).map(row => <li key={row.id} className="flex gap-2.5"><Check size={17} strokeWidth={2.8} className="mt-px shrink-0 text-primary" aria-hidden="true" />{row.label}</li>)}</ul>
      <p className="mt-4 rounded-2xl bg-secondary/60 p-4 text-sm leading-relaxed"><strong className="font-semibold">After {shortDay(ends)}</strong> you move to Free automatically, and everything you saved stays.{price && ` If you want to keep ${name}, it's ${price}.`}</p>
      <div className="sticky bottom-0 -mx-6 -mb-6 mt-2 grid gap-2 bg-background px-6 pb-6 pt-3"><button type="button" className="member-action large w-full" onClick={() => close()}>Let's go</button><button type="button" className="member-action secondary w-full" onClick={() => close("/membership")}>See the plans</button></div></div>
  </DialogContent></Dialog>;
}
