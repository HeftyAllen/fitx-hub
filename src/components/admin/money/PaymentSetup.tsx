import { useEffect, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { doc, onSnapshot, serverTimestamp, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { teamError } from "@/hooks/useRows";
import { allAvailableFeaturesFree } from "@/lib/feature-access";
import { logActivity } from "@/lib/activity";
import { planPrice } from "@/lib/money";
import { Button } from "@/components/ui/button";

/** Companies that serve South African businesses. Their own pages have the current fees, so none are repeated here. */
const COMPANIES = [
  ["payfast", "Payfast", "Cards, instant EFT and repeat payments", "https://payfast.io/features/subscriptions/"],
  ["paystack", "Paystack", "Cards and bank payments, built for apps", "https://paystack.com/za/pricing"],
  ["peach", "Peach Payments", "Cards, EFT and repeat payments", "https://www.peachpayments.com/"],
] as const;

export default function PaymentSetup({ onRecord }: { onRecord: () => void }) {
  const { user } = useAuth(), { canManageSystem } = useAdmin(), online = useOnline(), brand = useSiteSettings(), { config } = useFeatureAccess();
  const [chosen, setChosen] = useState<string | null>(null), [saving, setSaving] = useState(""), [error, setError] = useState(false);
  useEffect(() => onSnapshot(doc(db, "siteSettings", "payments"), snap => { setChosen(String(snap.data()?.provider ?? "")); setError(false); }, () => setError(true)), []);
  async function choose(id: string) {
    setSaving(id);
    try { await setDoc(doc(db, "siteSettings", "payments"), { provider: id, updatedAt: serverTimestamp(), updatedBy: user!.uid }); void logActivity("admin.settings.update", { category: "Payment company" }); toast.success("Choice saved"); }
    catch (failure) { toast.error(teamError(failure, "Your choice could not be saved. Try again.")); } finally { setSaving(""); }
  }
  const company = COMPANIES.find(([id]) => id === chosen);
  const steps: [boolean, string, string][] = [
    [!!brand.legalName && !!brand.supportEmail, "Business name and support email", "Payment companies check these on your terms page. Add them in Brand studio."],
    [planPrice(config, "plus") !== null && planPrice(config, "pro") !== null, "Prices for both plans", "Set them under Plans and prices."],
    [!allAvailableFeaturesFree(config), "Something worth paying for", "Lock at least one feature in Feature access, so a paid plan adds something."],
    [!!company, "A payment company", "Pick one below, then open a business account with them."],
    [false, "The connection itself", "Their keys go into the database's locked vault, never into the app or a chat. Then members can pay inside the app and every payment lands in your money book by itself."],
  ];
  return <div className="space-y-5">
    <section className="workspace-hero workspace-card p-6"><h2 className="text-xl font-bold">Members can't pay inside the app yet</h2><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Until a payment company is connected, take cash, EFT or card yourself and record it here. The member's plan opens straight away.</p><Button className="relative z-10 mt-4" onClick={onRecord}>Record a payment</Button></section>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section aria-label="What's left to do" className="workspace-card p-5"><h2 className="text-lg font-bold">What's left before members can pay</h2><ol className="mt-4 space-y-4">{steps.map(([done, title, hint], index) => <li key={title} className="flex gap-3"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{done ? <Check size={15} aria-label="Done" /> : index + 1}</span><span><span className={`block text-sm font-semibold ${done ? "text-muted-foreground" : ""}`}>{title}</span>{!done && <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>}</span></li>)}</ol></section>
      <section aria-label="Payment company" className="workspace-card p-5"><h2 className="text-lg font-bold">Which company will you use?</h2><p className="mt-1 text-sm text-muted-foreground">You can change this until it's connected. Compare their fees on their own sites.</p>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">Your choice could not load. Check your connection.</p>}
        <ul className="mt-4 space-y-3">{COMPANIES.map(([id, name, about, link]) => <li key={id} className={`flex items-center gap-3 rounded-xl border p-4 ${chosen === id ? "border-primary bg-primary/5" : "border-border"}`}><span className="min-w-0 flex-1"><span className="block font-semibold">{name}</span><span className="block text-sm text-muted-foreground">{about}</span><a href={link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary">Their site<ExternalLink size={13} /></a></span><Button size="sm" variant={chosen === id ? "secondary" : "outline"} disabled={!canManageSystem || !online || !!saving || chosen === id || chosen === null} onClick={() => void choose(id)}>{chosen === id ? "Chosen" : saving === id ? "Saving…" : "Choose"}</Button></li>)}</ul></section>
    </div>
  </div>;
}
