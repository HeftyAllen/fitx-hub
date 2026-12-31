import { Link } from "react-router-dom";
import { Crown } from "lucide-react";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { allAvailableFeaturesFree, expiryMillis, trialDaysLeft, trialEndsAt, trialName } from "@/lib/feature-access";
import { shortDay } from "@/lib/money";
import { usingPostgres } from "@/lib/data/firestore";
import { useMyPayments } from "./CardPayments";

const RECENT = 7 * 86_400_000;

/** Counts a trial or a paid plan down for its last week, and explains the move to Free for a week after. Someone whose renewal failed is told right away. Members whose plan renews without trouble never see it. */
export default function TrialNotice() {
  const { config, member, loading } = useFeatureAccess(), pay = useMyPayments();
  if (loading || allAvailableFeaturesFree(config)) return null;
  const { proName, plusName } = config.membership, trialPlan = trialName(config), paid = member.plan !== "free", name = member.plan === "plus" ? plusName : proName;
  let title = "", text = "", action = "See plans";
  if (pay.data?.sub?.status === "attention") {
    const plan = pay.data.sub.plan === "plus" ? plusName : proName;
    title = `Your ${plan} payment didn't go through`; text = "Pay again to keep your plan. You weren't charged."; action = "Pay again";
  } else if (paid) {
    const ends = expiryMillis(member.expiresAt);
    if (!ends || Math.abs(ends - Date.now()) > RECENT || (usingPostgres && !pay.data) || (pay.data?.sub && pay.data.sub.status !== "non-renewing")) return null;
    const over = ends <= Date.now(); action = `Renew ${name}`;
    title = over ? `Your ${name} plan has ended` : `Your ${name} plan ends on ${shortDay(ends)}`;
    text = over ? "You're on Free now. Everything you saved is still on your account." : "It won't renew by itself. After that you move to Free.";
  } else {
    const ends = trialEndsAt(member), days = trialDaysLeft(member);
    if (ends === null || (!days && Date.now() - ends > RECENT)) return null;
    title = days ? `${days} ${days === 1 ? "day" : "days"} of ${trialPlan} left` : `Your ${trialPlan} trial has ended`;
    text = days ? "After that you move to Free. You won't be charged." : "You're on Free now. Everything you saved is still on your account.";
  }
  return (
    <div className="member-card flex flex-wrap items-center gap-x-4 gap-y-3 p-4" role="status">
      <span className="member-tone-icon" data-tone="amber"><Crown size={20} aria-hidden="true" /></span>
      <p className="min-w-0 flex-1 basis-52 text-sm"><strong className="font-semibold">{title}</strong>
        <span className="mt-0.5 block text-xs text-muted-foreground">{text}</span></p>
      <Link to="/membership" className="member-action secondary">{action}</Link>
    </div>
  );
}
