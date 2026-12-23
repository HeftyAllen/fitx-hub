import { Link } from "react-router-dom";
import { Crown } from "lucide-react";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { allAvailableFeaturesFree, trialDaysLeft, trialEndsAt } from "@/lib/feature-access";

const RECENT = 7 * 86_400_000;

/** Counts the trial down, then explains the move to Free for a week. Paying members never see it. */
export default function TrialNotice() {
  const { config, member, loading } = useFeatureAccess();
  const ends = trialEndsAt(member);
  if (loading || ends === null || member.plan !== "free" || allAvailableFeaturesFree(config)) return null;
  const days = trialDaysLeft(member);
  if (!days && Date.now() - ends > RECENT) return null;
  const { proName } = config.membership;
  return (
    <div className="member-card flex flex-wrap items-center gap-x-4 gap-y-3 p-4" role="status">
      <span className="member-tone-icon" data-tone="amber"><Crown size={20} aria-hidden="true" /></span>
      <p className="min-w-0 flex-1 basis-52 text-sm"><strong className="font-semibold">{days ? `${days} ${days === 1 ? "day" : "days"} of ${proName} left` : `Your ${proName} trial has ended`}</strong>
        <span className="mt-0.5 block text-xs text-muted-foreground">{days ? "After that you move to Free. You won't be charged." : "You're on Free now. Everything you saved is still on your account."}</span></p>
      <Link to="/membership" className="member-action secondary">See plans</Link>
    </div>
  );
}
