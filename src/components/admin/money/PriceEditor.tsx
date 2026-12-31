import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check } from "lucide-react";
import { toast } from "sonner";
import { useSettingsEditor } from "@/hooks/useSettingsEditor";
import { advertisedAccess, allAvailableFeaturesFree, normalizeAccessConfig, paidPlans, planFeatures, type AccessConfig } from "@/lib/feature-access";
import { planPrice, rand, readRand, shortDay, type PaidPlan } from "@/lib/money";
import { roadmapLines, yearOffer } from "@/lib/plan-pricing";
import { safeExternalUrl } from "@/lib/site-settings";
import { countOf } from "@/lib/units";
import { localDay } from "@/lib/coach-day";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import Choice from "../Choice";
import type { Money } from "./useMoney";

const FIELDS = { plus: { name: "plusName", price: "plusPrice", soon: "plusRoadmap" }, pro: { name: "proName", price: "proPrice", soon: "proRoadmap" } } as const;
const text = (cents: number) => `${rand(cents)} / month`;

function PlanCard({ plan, draft, readOnly, edit, paying }: { plan: PaidPlan; draft: AccessConfig; readOnly: boolean; edit: (patch: Partial<AccessConfig["membership"]>) => void; paying: number }) {
  const field = FIELDS[plan], m = draft.membership, cents = planPrice(draft, plan), [typed, setTyped] = useState<string | null>(null), wrong = typed !== null && readRand(typed) === null, shown = advertisedAccess(draft);
  const below = planFeatures(shown, plan === "pro" ? "plus" : "free").map(item => item.id), features = planFeatures(shown, plan).filter(item => !below.includes(item.id));
  return <section aria-label={`${m[field.name]} plan`} data-tone={plan === "plus" ? "violet" : "amber"} className="workspace-card flex flex-col gap-5 border-t-4 !border-t-[hsl(var(--tone))] p-5">
    <div className="space-y-2"><Label htmlFor={`${plan}-name`}>Plan name</Label><Input id={`${plan}-name`} value={m[field.name]} maxLength={40} disabled={readOnly} onChange={event => edit({ [field.name]: event.target.value })} /></div>
    <div className="space-y-2"><Label htmlFor={`${plan}-price`}>Price each month</Label><div className="relative"><span aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-muted-foreground">R</span><Input id={`${plan}-price`} inputMode="decimal" autoComplete="off" className="h-16 pl-10 text-3xl font-black md:text-3xl tabular-nums" value={typed ?? (cents === null ? "" : String(cents / 100))} disabled={readOnly} aria-invalid={wrong} onChange={event => { const value = event.target.value, next = readRand(value); setTyped(value); if (next !== null) edit({ [field.price]: text(next) }); }} onBlur={() => !wrong && setTyped(null)} /></div>
      {wrong ? <p role="alert" className="text-xs text-destructive">Type an amount in rand, such as 99.</p> : cents === null ? <p className="text-xs text-muted-foreground">Shown now as “{m[field.price]}”.</p> : <p className="text-xs text-muted-foreground">{rand(Math.round(cents * m.yearMonths))} a year{yearOffer(m) ? `, ${rand(cents * m.offer!.months!)} on offer` : ""}. {paying ? `${countOf(paying, "member")} paying today.` : "Nobody pays for this yet."}</p>}</div>
    <div><p className="text-sm font-medium">What it adds</p><ul className="mt-2 space-y-1.5">{features.map(item => <li key={item.id} className="flex gap-2 text-sm"><Check size={16} className="mt-0.5 shrink-0 text-[hsl(var(--tone))]" />{draft.features[item.id].label || item.label}</li>)}{!features.length && <li className="text-sm text-muted-foreground">Nothing yet, so there's no reason to pay for it.</li>}</ul><Link to="/admin/features" className="mt-3 inline-block text-sm font-semibold text-primary">Choose features</Link></div>
    <div className="mt-auto space-y-2"><Label htmlFor={`${plan}-soon`}>Still being built (one per line)</Label><Textarea id={`${plan}-soon`} rows={3} maxLength={800} value={m[field.soon]} disabled={readOnly} onChange={event => edit({ [field.soon]: event.target.value })} />{roadmapLines(m[field.soon]).length > 0 && <p className="text-xs text-muted-foreground">Members see these marked as not ready yet.</p>}</div>
  </section>;
}

/** Plan names, prices and the words around them. They live with feature access, so publishing here publishes both. */
export default function PriceEditor({ data }: { data: Money }) {
  const { draft, published, edit: patch, ...editor } = useSettingsEditor("access", normalizeAccessConfig), { readOnly, saving, dirty } = editor, m = draft.membership;
  const edit = (change: Partial<AccessConfig["membership"]>) => patch({ membership: { ...m, ...change } }), paying = data.summary.data?.paying ?? [];
  if (editor.loading) return <p role="status" className="text-sm text-muted-foreground">Loading your prices…</p>;
  const offer = m.offer, now = yearOffer(m), monthly = planPrice(draft, "plus"), selling = paidPlans(draft);
  const free = allAvailableFeaturesFree(draft), moved = (["plus", "pro"] as const).filter(plan => draft.membership[FIELDS[plan].price] !== published.membership[FIELDS[plan].price]);
  // An offer that already ended may stay as it is, but a changed one has to end some day still to come.
  const offerWrong = !!offer && JSON.stringify(offer) !== JSON.stringify(published.membership.offer) && (!/^\d{4}-\d{2}-\d{2}$/.test(offer.until ?? "") || offer.until! < localDay() || offer.months! >= m.yearMonths);
  async function publish() {
    if (!m.plusName.trim() || !m.proName.trim()) { toast.error("Give both plans a name."); return; }
    if (!safeExternalUrl(m.upgradeUrl)) { toast.error("The payment link must start with https://."); return; }
    await editor.publish(normalizeAccessConfig(draft));
  }
  return <div className="space-y-5">
    <div className="workspace-card sticky top-[88px] z-20 flex flex-wrap items-center justify-between gap-3 p-3 pl-5"><p role="status" className="text-sm font-semibold">{!dirty ? "These are the prices everyone sees" : offerWrong ? "The offer needs an end date that hasn't passed" : moved.length ? `New price for ${moved.map(plan => m[FIELDS[plan].name]).join(" and ")}, not published yet` : "Changes not published yet"}</p><div className="flex gap-2"><Button variant="outline" disabled={!dirty || saving} onClick={editor.discard}>Discard</Button><Button disabled={readOnly || saving || !dirty || editor.conflict || offerWrong} onClick={() => void publish()}>{saving ? "Publishing…" : "Publish prices"}</Button></div></div>
    {(editor.error || editor.conflict) && <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm">{editor.error || "Someone else published a newer version while you were editing. Discard to load it, then make your changes again."}</p>}
    {free && <p className="flex gap-2 rounded-xl bg-tone-amber/10 p-4 text-sm"><AlertTriangle size={17} className="mt-0.5 shrink-0 text-tone-amber" /><span>Every feature is still free, so these prices are only a preview. Paid plans start when you lock features in <Link to="/admin/features" className="font-semibold underline">Feature access</Link>.</span></p>}
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{selling.map(plan => <PlanCard key={plan} plan={plan} draft={draft} readOnly={readOnly} edit={edit} paying={paying.filter(item => item.plan === plan).length} />)}</div>
    <section className="workspace-card grid grid-cols-1 gap-6 p-5 md:grid-cols-2">
      <div className="space-y-5"><Choice label="Paying for a full year costs" value={String(m.yearMonths)} disabled={readOnly} options={[["9", "9 months"], ["10", "10 months"], ["11", "11 months"], ["12", "No discount"]]} onChange={value => edit({ yearMonths: Number(value) })} />
        <div className="space-y-4 rounded-xl border border-border p-4"><div className="flex items-center justify-between gap-4"><div><Label htmlFor="year-offer">Yearly offer</Label><p className="mt-1 text-xs text-muted-foreground">A cheaper year until a day you choose. The usual price shows crossed out next to it, and comes back by itself.</p></div><Switch id="year-offer" checked={!!offer} disabled={readOnly} onCheckedChange={on => edit({ offer: on ? { months: Math.max(1, m.yearMonths - 3), until: localDay(new Date(Date.now() + 30 * 864e5)) } : null })} /></div>
          {offer && <><div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="offer-months">A year costs (months)</Label><Input id="offer-months" type="number" min={1} max={m.yearMonths - 1} value={offer.months} disabled={readOnly} onChange={event => edit({ offer: { ...offer, months: Math.min(m.yearMonths - 1, Math.max(1, Math.round(Number(event.target.value)) || 1)) } })} /></div><div className="space-y-2"><Label htmlFor="offer-until">Last day</Label><Input id="offer-until" type="date" min={localDay()} value={offer.until} disabled={readOnly} onChange={event => edit({ offer: { ...offer, until: event.target.value } })} /></div></div>
            <p className="text-xs text-muted-foreground">{!now ? "This offer is over, so everyone sees the usual price." : monthly ? `${m.plusName}: ${rand(monthly * m.yearMonths)} crossed out, ${rand(monthly * now.months)} until the end of ${shortDay(now.until)}.` : ""} Whoever buys now keeps renewing at this price. Let it really end on its day: a sale that never ends misleads people.</p></>}</div>
        <div className="flex items-center justify-between gap-4"><div><Label htmlFor="sell-premium">Sell {m.proName} too</Label><p className="mt-1 text-xs text-muted-foreground">Off, only {m.plusName} is on sale and trials are called {m.plusName}. Anyone who has {m.proName} keeps it.</p></div><Switch id="sell-premium" checked={m.sellPremium} disabled={readOnly} onCheckedChange={sellPremium => edit({ sellPremium })} /></div>
        <div className="flex items-center justify-between gap-4"><div><Label htmlFor="show-plans">Show the paid plans while everything is free</Label><p className="mt-1 text-xs text-muted-foreground">Members can ask to be told when a plan opens.</p></div><Switch id="show-plans" checked={m.showFuturePlans} disabled={readOnly} onCheckedChange={showFuturePlans => edit({ showFuturePlans })} /></div></div>
      <div className="space-y-4"><div className="space-y-2"><Label htmlFor="plans-heading">Heading on the plans page</Label><Input id="plans-heading" maxLength={120} value={m.paywallTitle} disabled={readOnly} onChange={event => edit({ paywallTitle: event.target.value })} /></div><div className="space-y-2"><Label htmlFor="plans-description">Line under it</Label><Textarea id="plans-description" rows={2} maxLength={400} value={m.paywallDescription} disabled={readOnly} onChange={event => edit({ paywallDescription: event.target.value })} /></div></div>
    </section>
    <p className="text-sm text-muted-foreground">A new price is for new payments. Members who already pay by card keep the price they signed up for, and paid time doesn't change.</p>
  </div>;
}
