import { Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import type { FeatureId } from "@/lib/feature-access";
import { planName, planPrice, rand } from "@/lib/money";

/** What a tap on something locked opens: what it is, what they have now, and the way to it. */
export default function ProPrompt({ feature, title, text, onClose }: { feature: FeatureId; title: string; text: string; onClose: () => void }) {
  const { config, getAccess } = useFeatureAccess(), { state, policy } = getAccess(feature), plan = policy.requiredPlan, price = planPrice(config, plan), off = state === "disabled";
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 max-w-sm rounded-3xl">
    <DialogHeader className="text-left"><span className="member-tone-icon mb-2" data-tone="violet"><LockKeyhole size={20} aria-hidden="true" /></span><DialogTitle className="text-xl">{title}</DialogTitle><DialogDescription className="text-[15px] leading-relaxed">{policy.message || text}</DialogDescription></DialogHeader>
    <div className="grid gap-2">{!off && <Link to={`/membership?feature=${feature}`} className="member-action large w-full">See {planName(config, plan)}{price ? `, ${rand(price)} a month` : ""}</Link>}<button type="button" className="member-action secondary w-full" onClick={onClose}>{off ? "Close" : "Not now"}</button></div>
  </DialogContent></Dialog>;
}
