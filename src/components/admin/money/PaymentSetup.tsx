import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";
import { useAdmin } from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { teamError } from "@/hooks/useRows";
import { allAvailableFeaturesFree } from "@/lib/feature-access";
import { planPrice, shortDay } from "@/lib/money";
import { payments, renews, VAULT, WAYS, WEBHOOK, type Way } from "@/lib/payments";
import { countOf } from "@/lib/units";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Money } from "./useMoney";

const NAME = "PAYSTACK_SECRET_KEY";
const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`), () => toast.error("Your browser blocked copying. Select the text and copy it yourself."));
const Field = ({ text, what }: { text: string; what: string }) => <span className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-secondary/50 py-1 pl-3 pr-1"><code className="min-w-0 flex-1 break-all text-xs">{text}</code><Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(text, what)}><Copy size={15} /></Button></span>;

/** What Paystack asks for before each way to pay works. */
const NEEDS: Record<Way, string> = { apple_pay: "Turn on international payments in Paystack first.", google_pay: "Visa and Mastercard saved in Google Wallet.", capitec_pay: "Capitec customers approve it in their app.", eft: "Customers of the other big banks pay from their account.", qr: "Customers scan a code with their banking app." };

/** Everything needed before members can pay by card, and whether each part really works. */
export default function PaymentSetup({ data, onRecord }: { data: Money; onRecord: () => void }) {
  const { canManageSystem } = useAdmin(), online = useOnline(), brand = useSiteSettings(), { config } = useFeatureAccess(), pay = data.pay.data;
  const [checking, setChecking] = useState(false), [checked, setChecked] = useState<{ ok: boolean; text: string } | null>(null), [saving, setSaving] = useState(false);
  const key = pay?.key ?? "none", connected = key === "live" || key === "test", failing = pay?.subs.filter(item => item.status === "attention").length ?? 0;
  async function check() {
    setChecking(true); setChecked(null);
    try { const { live } = await payments.check(); setChecked({ ok: true, text: `Paystack accepted the key. You're in ${live ? "live" : "test"} mode.` }); } catch (error) { setChecked({ ok: false, text: (error as Error).message }); }
    await data.refresh(); setChecking(false);
  }
  const nameOf = (uid: string) => data.members.find(item => item.uid === uid)?.name ?? "Someone who left";
  /** Saves the list and says what changed, because nobody but the people on it can pay in test mode. */
  async function testers(uids: string[], who: string, added: boolean) {
    const before = pay!.testers; setSaving(true);
    try { await payments.testers(uids); await data.refresh(); if (added) toast.success(`${nameOf(who)} can now try paying, on their Membership page`); else toast(`${nameOf(who)} can't pay any more`, { action: { label: "Undo", onClick: () => void testers(before, who, true) } }); }
    catch (error) { toast.error(teamError(error, "The list could not be saved. Try again.")); }
    setSaving(false);
  }
  async function ways(next: Way[]) { setSaving(true); try { await payments.ways(next); await data.refresh(); } catch (error) { toast.error(teamError(error, "That could not be saved. Try again.")); } setSaving(false); }
  const step = (done: boolean, number: number, title: string, body: React.ReactNode) => <li className="flex gap-3"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{done ? <Check size={15} aria-label="Done" /> : number}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-7">{title}</p><div className="text-sm text-muted-foreground">{body}</div></div></li>;
  const page = !!brand.legalName && !!brand.supportEmail, prices = planPrice(config, "plus") !== null && planPrice(config, "pro") !== null, worth = !allAvailableFeaturesFree(config);
  if (data.pay.isLoading) return <p role="status" className="text-sm text-muted-foreground">Checking your Paystack connection…</p>;
  if (data.pay.error) return <p role="alert" className="workspace-card p-5 text-sm text-destructive">Your payment settings could not load. Check your connection.</p>;
  return <div className="space-y-5">
    <section className="workspace-hero workspace-card p-6"><h2 className="text-xl font-bold">{key === "live" ? "Members can pay in the app" : key === "test" ? "Paystack is in test mode" : "Members can't pay inside the app yet"}</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{key === "live" ? `${countOf(pay!.subs.length, "plan")} ${pay!.subs.length === 1 ? "renews by itself" : "renew by themselves"}.${failing ? ` ${countOf(failing, "payment")} failed and ${failing === 1 ? "needs" : "need"} a new card.` : ""} Every payment lands in your money book by itself.` : key === "test" ? "No real money moves. Only you and the testers you choose below can pay, and test payments leave your totals when you add the live key." : "Follow the steps below to connect Paystack. Until then, take cash or EFT yourself and record it here."}</p>
      <Button className="relative z-10 mt-4" variant={connected ? "outline" : "default"} onClick={onRecord}>Record a cash or EFT payment</Button></section>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
      <section aria-label="Connect Paystack" className="workspace-card p-5 md:p-6"><h2 className="text-lg font-bold">Connect Paystack</h2><ol className="mt-5 space-y-6">
        {step(connected, 1, "Save your secret key", <><p>In Paystack, open Settings, then API Keys & Webhooks, and copy the <strong>secret</strong> key. Add it in Supabase as a new secret with exactly this name. Never put it in this app or a chat.</p><Field text={NAME} what="Name" /><a href={VAULT} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-primary">Open the Supabase vault<ExternalLink size={13} /></a>{key === "wrong" && <p role="alert" className="mt-2 text-destructive">The saved key isn't a Paystack secret key. It should start with sk_test_ or sk_live_.</p>}</>)}
        {step(!!pay?.heard, 2, "Let Paystack tell us about payments", <><p>On the same Paystack page, paste this as the <strong>webhook URL</strong> and save. Renewals only work with it. Leave the callback URL alone.</p><Field text={WEBHOOK} what="Webhook address" />{pay?.heard ? <p className="mt-2">Last heard from Paystack {shortDay(pay.heard)}.</p> : <p className="mt-2">This ticks itself after the first payment.</p>}</>)}
        {step(!!checked?.ok, 3, "Check the connection", <><Button size="sm" variant="outline" className="mt-1" disabled={!online || checking || !canManageSystem} onClick={() => void check()}>{checking ? "Asking Paystack…" : "Check now"}</Button>{checked && <p role={checked.ok ? "status" : "alert"} className={`mt-2 ${checked.ok ? "" : "text-destructive"}`}>{checked.text}</p>}</>)}
        {step(key === "live", 4, "Go live", <p>When a test payment has worked from start to finish and Paystack has approved your business, replace the saved key with the live one, and set the same webhook address in Paystack's live mode.</p>)}</ol></section>
      <div className="space-y-5">
        {key === "test" && <section aria-label="Testers" className="workspace-card p-5"><h2 className="font-bold">Who can try it</h2><p className="mt-1 text-sm text-muted-foreground">Pick an account you can sign in to. On Paystack's page use card 4084 0840 8408 4081, CVV 408 and any future date.</p>
          {pay!.testers.length === 0 && <p role="status" className="mt-3 rounded-lg bg-tone-amber/10 p-3 text-sm">Nobody is on the list, so members see "Ask about" instead of a pay button. Add an account below.</p>}
          <ul className="mt-3 space-y-1">{pay!.testers.map(uid => <li key={uid} className="flex items-center justify-between gap-2 rounded-lg bg-secondary/60 py-1 pl-3 pr-1 text-sm"><span className="truncate">{nameOf(uid)}</span><Button size="icon" variant="ghost" className="h-9 w-9" disabled={saving} aria-label={`Remove ${nameOf(uid)}`} onClick={() => void testers(pay!.testers.filter(id => id !== uid), uid, false)}><X size={15} /></Button></li>)}</ul>
          <Label htmlFor="add-tester" className="sr-only">Add a tester</Label><select id="add-tester" className="admin-select mt-2" value="" disabled={saving || !online} onChange={event => event.target.value && void testers([...pay!.testers, event.target.value], event.target.value, true)}><option value="">Add a tester…</option>{data.members.filter(item => !pay!.testers.includes(item.uid)).map(item => <option key={item.uid} value={item.uid}>{item.name}{item.email && item.email !== item.name ? ` (${item.email})` : ""}</option>)}</select></section>}
        {connected && <section aria-label="Ways to pay" className="workspace-card p-5"><h2 className="font-bold">Ways to pay</h2><p className="mt-1 text-sm text-muted-foreground">Members can choose any of these that are on. Each one also has to be on in Paystack, under Settings, then Preferences. Turn off any that Paystack hasn't approved yet.</p>
          <ul className="mt-4 divide-y divide-border">{(["card", ...Object.keys(WAYS)] as ("card" | Way)[]).map(way => { const card = way === "card", on = card || pay!.ways.includes(way); return <li key={way} className="flex items-center justify-between gap-4 py-3"><div className="min-w-0"><Label htmlFor={`way-${way}`} className="text-sm font-semibold">{card ? "Card" : WAYS[way]}</Label><p className="mt-0.5 text-xs text-muted-foreground">{card ? "Visa, Mastercard and Amex. Always on." : NEEDS[way]} {card || renews(way) ? "Can renew by itself." : "Pays once only."}</p></div><Switch id={`way-${way}`} checked={on} disabled={card || saving || !online} onCheckedChange={next => !card && void ways(next ? [...pay!.ways, way] : pay!.ways.filter(item => item !== way))} /></li>; })}</ul></section>}
        <section aria-label="Before you go live" className="workspace-card p-5"><h2 className="font-bold">Before you go live</h2><ul className="mt-3 space-y-3 text-sm">{([[page, "Business name and support email", "/admin/brand?part=identity"], [prices, "Prices for both plans", "/admin/money?tab=prices"], [worth, "At least one feature on a paid plan", "/admin/features"]] as const).map(([done, text, to]) => <li key={text} className="flex items-center gap-2.5">{done ? <Check size={16} className="shrink-0 text-primary" aria-label="Done" /> : <span className="mx-1 h-2 w-2 shrink-0 rounded-full bg-tone-amber" />}{done ? <span className="text-muted-foreground">{text}</span> : <Link to={to} className="font-semibold text-primary">{text}</Link>}</li>)}</ul></section>
      </div>
    </div>
  </div>;
}
