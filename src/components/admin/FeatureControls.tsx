import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, ChevronDown, Lock, Users } from "lucide-react";
import { collection } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useSettingsEditor } from "@/hooks/useSettingsEditor";
import { useRows } from "@/hooks/useRows";
import { applyPlanLayout, FEATURES, normalizeAccessConfig, normalizeMemberAccess, resolveFeatureAccess, trialName, TRIAL_DAYS, type AccessConfig, type FeatureId, type FeaturePolicy, type MemberAccess, type PlanId } from "@/lib/feature-access";
import { planName } from "@/lib/money";
import { countOf } from "@/lib/units";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Choice from "./Choice";

type Level = "off" | PlanId;
const levelOf = (policy: FeaturePolicy): Level => policy.mode === "disabled" ? "off" : policy.mode === "free" ? "free" : policy.requiredPlan;
const RANK: Record<Level, number> = { free: 0, plus: 1, pro: 2, off: 3 };
const GROUPS: [string, FeatureId[]][] = [["Training", ["training", "plans", "ready", "progress", "body", "history", "records", "calendar", "rewards"]], ["Running", ["running", "guided"]], ["Food", ["nutrition", "recipes", "mealPlanner", "barcode", "grocery"]], ["Coaching", ["library", "community"]]];
const can = (id: FeatureId, config: AccessConfig, member: MemberAccess) => resolveFeatureAccess(id, config, member).state === "allowed";

export default function FeatureControls() {
  const { draft, published, edit, readOnly, saving, dirty, ...editor } = useSettingsEditor("access", normalizeAccessConfig);
  const users = useRows("feature-users", () => collection(db, "users")), plans = useRows("feature-plans", () => collection(db, "memberAccess")), team = useRows("feature-team", () => collection(db, "admins"));
  const [open, setOpen] = useState(""), [seen, setSeen] = useState<PlanId>("free");
  const patch = (id: FeatureId, change: Partial<FeaturePolicy>) => edit({ features: { ...draft.features, [id]: { ...draft.features[id], ...change } } });
  const choose = (id: FeatureId, level: Level) => patch(id, level === "off" ? { mode: "disabled" } : level === "free" ? { mode: "free" } : { mode: "premium", requiredPlan: level });
  // Real people, not a guess: compares what each member can open now with what they could open after publishing.
  const affected = useMemo(() => {
    const own = new Map(plans.rows.map(row => [row.id, normalizeMemberAccess(row)])), staff = new Set(team.rows.map(row => row.id)), none = normalizeMemberAccess({});
    const members = users.rows.filter(row => !row.deleted && !staff.has(row.id)).map(row => own.get(row.id) ?? none);
    return FEATURES.map(({ id, label }) => ({ id, label: draft.features[id].label || label, lose: members.filter(member => can(id, published, member) && !can(id, draft, member)).length, gain: members.filter(member => !can(id, published, member) && can(id, draft, member)).length }));
  }, [users.rows, plans.rows, team.rows, draft, published]);
  if (editor.loading) return <p role="status" className="text-sm text-muted-foreground">Loading your features…</p>;
  const lose = affected.filter(item => item.lose), gain = affected.filter(item => item.gain), known = !users.loading && !users.error && !plans.loading && !plans.error;
  const levels = [["off", "Off"], ["free", "Free"], ["plus", draft.membership.plusName], ["pro", draft.membership.proName]] as const;
  const row = (id: FeatureId) => {
    const feature = FEATURES.find(item => item.id === id)!, policy = draft.features[id], level = levelOf(policy), name = policy.label || feature.label, parent = "parent" in feature ? levelOf(draft.features[feature.parent]) : null, held = parent && RANK[parent] > RANK[level] ? parent : null, wide = open === id, parentName = "parent" in feature ? FEATURES.find(item => item.id === feature.parent)!.label : "";
    return <li key={id} aria-label={feature.label} className={parent !== null ? "border-l-2 border-border pl-4" : ""}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3"><div className="min-w-[180px] flex-1"><button className="flex min-h-8 items-center gap-1.5 text-left text-sm font-semibold" aria-expanded={wide} onClick={() => setOpen(wide ? "" : id)}>{name}<ChevronDown size={15} className={`text-muted-foreground transition-transform ${wide ? "rotate-180" : ""}`} /></button><p className="mt-0.5 text-xs text-muted-foreground">{held ? <span className="text-tone-amber">{held === "off" ? `Off, because ${parentName} is off` : `Needs ${planName(draft, held)}, because ${parentName} does`}</span> : feature.description}</p></div>
        <div className="w-full sm:w-[330px]"><Choice hideLabel label={`Who gets ${feature.label}`} value={level as Level} disabled={readOnly} options={levels} onChange={value => choose(id, value)} /></div></div>
      {wide && <div className="mb-4 grid grid-cols-1 gap-4 rounded-xl bg-secondary/50 p-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor={`label-${id}`}>Name members see</Label><Input id={`label-${id}`} maxLength={60} placeholder={feature.label} value={policy.label} disabled={readOnly} onChange={event => patch(id, { label: event.target.value })} /></div><div className="space-y-2"><Label htmlFor={`message-${id}`}>What to say when it's locked or off</Label><Input id={`message-${id}`} maxLength={300} placeholder="Use the usual message" value={policy.message} disabled={readOnly} onChange={event => patch(id, { message: event.target.value })} /></div></div>}
    </li>;
  };
  return <div className="space-y-5">
    <div className="workspace-card sticky top-[88px] z-20 flex flex-wrap items-center justify-between gap-3 p-3 pl-5"><p role="status" className="text-sm font-semibold">{dirty ? "Changes not published yet" : "This is what members have now"}</p><div className="flex gap-2"><Button variant="outline" disabled={!dirty || saving} onClick={editor.discard}>Discard</Button><Button disabled={readOnly || saving || !dirty || editor.conflict} onClick={() => void editor.publish(normalizeAccessConfig(draft))}>{saving ? "Publishing…" : "Publish features"}</Button></div></div>
    {(editor.error || editor.conflict) && <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm">{editor.error || "Someone else published a newer version while you were editing. Discard to load it, then make your changes again."}</p>}
    {dirty && known && (lose.length > 0 || gain.length > 0) && <div role="status" aria-label="Who this affects" className="workspace-card space-y-2 p-4 text-sm">{lose.length > 0 && <p className="flex gap-2"><AlertTriangle size={17} className="mt-0.5 shrink-0 text-tone-amber" /><span>If you publish, {lose.map(item => `${countOf(item.lose, "member")} will lose ${item.label}`).join(", ")}. Anything they saved is kept.</span></p>}{gain.length > 0 && <p className="flex gap-2"><Users size={17} className="mt-0.5 shrink-0 text-primary" /><span>{gain.map(item => `${countOf(item.gain, "member")} will get ${item.label}`).join(", ")}.</span></p>}{lose.length > 0 && <p className="pl-[25px] text-muted-foreground">Members who haven't had a trial get {TRIAL_DAYS} days of {trialName(draft)} the next time they open the app.</p>}</div>}
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">{GROUPS.map(([title, ids]) => <section key={title} className="workspace-card px-5 pb-2 pt-5"><h2 className="text-lg font-bold">{title}</h2><ul className="mt-1 divide-y divide-border">{ids.map(row)}</ul></section>)}</div>
      <aside className="space-y-5 xl:sticky xl:top-[168px]">
        <section aria-label="What a plan includes" className="workspace-card p-5"><h2 className="mb-3 text-sm font-bold">What a member can open on</h2><Choice<PlanId> hideLabel label="Plan to look at" value={seen} options={[["free", "Free"], ["plus", draft.membership.plusName], ["pro", draft.membership.proName]] as const} onChange={setSeen} />
          <ul className="mt-4 space-y-2.5">{FEATURES.map(({ id, label }) => { const { state } = resolveFeatureAccess(id, draft, { plan: seen, features: [] }); return state === "disabled" ? null : <li key={id} className={`flex items-center gap-2.5 text-sm ${state === "allowed" ? "" : "text-muted-foreground"}`}>{state === "allowed" ? <Check size={16} className="text-primary" aria-label="Included" /> : <Lock size={14} className="mx-px" aria-label="Locked" />}{draft.features[id].label || label}</li>; })}</ul></section>
        <section className="workspace-card space-y-3 p-5"><h2 className="text-sm font-bold">Quick set-ups</h2><Button variant="outline" className="w-full" disabled={readOnly} onClick={() => edit({ features: applyPlanLayout(draft).features })}>Match the public price list</Button><Button variant="outline" className="w-full" disabled={readOnly} onClick={() => edit({ features: Object.fromEntries(FEATURES.map(({ id }) => [id, draft.features[id].mode === "disabled" ? draft.features[id] : { ...draft.features[id], mode: "free" }])) as AccessConfig["features"] })}>Make everything free</Button><p className="text-xs text-muted-foreground">Both leave switched-off features off, and nothing changes until you publish. Names and prices are under <Link className="font-semibold text-primary" to="/admin/money?tab=prices">Money</Link>.</p></section>
        {editor.history.length > 0 && <section aria-label="Earlier versions" className="workspace-card p-5"><h2 className="text-sm font-bold">Earlier versions</h2><ul className="mt-2 divide-y divide-border">{editor.history.slice(0, 5).map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-xs"><span className="text-muted-foreground">Until {item.date}</span><Button size="sm" variant="ghost" disabled={readOnly} onClick={() => edit(item.settings)}>Load</Button></li>)}</ul></section>}
      </aside>
    </div>
  </div>;
}
