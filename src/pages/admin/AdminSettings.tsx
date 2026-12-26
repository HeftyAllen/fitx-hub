import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, serverTimestamp, setDoc, deleteDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import BrandEditor from "@/components/admin/BrandEditor";
import FeatureControls from "@/components/admin/FeatureControls";
import AdminHeader from "@/components/admin/AdminHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { catalogUsage, type CatalogUsage } from "@/lib/catalog";
import { useOnline } from "@/hooks/useOnline";
import { useAdmin } from "@/hooks/useAdmin";
import { Plus, Trash2 } from "lucide-react";
interface FlagRecord { id: string; enabled: boolean; rollout: number }
function LegacyFlags() {
  const [flags, setFlags] = useState<FlagRecord[]>([]);
  const [newFlag, setNewFlag] = useState("");
  const [busy, setBusy] = useState(false);
  const { canManageSystem } = useAdmin();
  const online = useOnline();
  const disabled = !canManageSystem || !online || busy;
  useEffect(() => onSnapshot(collection(db, "featureFlags"), snapshot => setFlags(snapshot.docs.map(item => ({ id: item.id, enabled: !!item.data().enabled, rollout: Number(item.data().rollout) || 0 }))), () => toast.error("Custom flags could not load.")), []);
  async function write(id: string, data: Record<string, unknown> | null) {
    if (disabled) return;
    setBusy(true);
    try {
      if (data) await setDoc(doc(db, "featureFlags", id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
      else await deleteDoc(doc(db, "featureFlags", id));
      setNewFlag("");
    } catch { toast.error("Custom flag could not save."); }
    finally { setBusy(false); }
  }
  return <Card className="p-5 space-y-4"><h2 className="text-lg">Developer switches</h2><p className="text-sm text-muted-foreground">For trying out new code on some members. To turn parts of the app on or off, use Feature access.</p><div className="flex gap-2"><Input aria-label="Custom flag name" placeholder="new-flag-name" value={newFlag} disabled={disabled} onChange={event => setNewFlag(event.target.value)} /><Button aria-label="Add custom flag" disabled={disabled || !/^[a-z0-9-]{1,60}$/.test(newFlag) || flags.some(flag => flag.id === newFlag)} onClick={() => write(newFlag, { enabled: false, rollout: 0, createdAt: serverTimestamp() })}><Plus size={16} /></Button></div>{flags.map(flag => <div key={flag.id} className="flex flex-wrap items-center gap-3 border-t border-border pt-4"><span className="font-mono text-sm flex-1">{flag.id}</span><Input type="number" aria-label={`${flag.id} rollout percentage`} className="w-20" min="0" max="100" defaultValue={flag.rollout} disabled={disabled} onBlur={event => { const value = Math.max(0, Math.min(100, Number(event.target.value) || 0)); if (value !== flag.rollout) void write(flag.id, { rollout: value }); }} /><Switch aria-label={`Enable ${flag.id}`} checked={flag.enabled} disabled={disabled} onCheckedChange={enabled => write(flag.id, { enabled })} /><Button size="icon" variant="ghost" aria-label={`Delete ${flag.id}`} disabled={disabled} onClick={() => write(flag.id, null)}><Trash2 size={15} /></Button></div>)}</Card>;
}
function ServiceUsage() {
  const [usage, setUsage] = useState<CatalogUsage | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { catalogUsage().then(setUsage).catch(() => setFailed(true)); }, []);
  return <Card className="p-6 space-y-5"><h2 className="text-lg">Recipes and exercises today</h2>
    {failed ? <p role="alert" className="text-sm text-destructive">Usage could not load. Reconnect and open this page again.</p> : !usage ? <p role="status" className="text-sm text-muted-foreground">Loading usage…</p> : ([["recipes", "Recipe requests", "points"], ["exercises", "Exercise requests", "requests"]] as const).map(([id, label, unit]) => { const { real, used, limit } = usage[id], share = real ? real.used / real.allowance : used / limit; return <div key={id} className="space-y-2"><div className="flex justify-between text-sm"><span>{label}</span><span>{real ? `${Math.round(real.used)} of ${real.allowance.toLocaleString()} ${unit}` : `${used} of ${limit}`}</span></div><div className="h-2 bg-secondary rounded-full overflow-hidden"><div className={`h-full rounded-full ${share >= .8 ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
      {real && <p className="text-xs text-muted-foreground">Your allowance with the service. Starts again {new Date(real.resetsAt).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</p>}</div>; })}
    <p className="text-xs text-muted-foreground">Counts every member together. Answers already saved today are not counted. A recipe search costs about 2 points.</p></Card>;
}
export default function AdminSettings() {
  return <div className="space-y-6"><AdminHeader title="System">How much of the recipe and exercise services you've used, and switches for developers.</AdminHeader><div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2"><ServiceUsage /><LegacyFlags /></div></div>;
}
export function BrandPage() {
  return <div className="space-y-6"><AdminHeader title="Brand studio">Pick one colour and the whole app follows, from the front page to every team workspace.</AdminHeader><BrandEditor /></div>;
}
export function FeaturesPage() {
  return <div className="space-y-6"><AdminHeader title="Feature access">Switch parts of the app off, keep them free, or save them for a paid plan.</AdminHeader><FeatureControls /></div>;
}
