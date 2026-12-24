import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Download } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell,
} from "recharts";
import Papa from "papaparse";
import { useAdmin } from "@/hooks/useAdmin";
import { sectionLabel } from "@/components/admin/AdminLayout";
import AdminHeader from "@/components/admin/AdminHeader";
import { activeThisWeek, joinedThisWeek, setupUnfinished } from "@/lib/member-counts";
import { activityLabel } from "@/lib/activity";
import { everyDay, type Bucket } from "@/lib/report-days";

const daysAgo = (count: number) => { const date = new Date(); date.setDate(date.getDate() - count); return date; };

function fmtDay(day: string) {
  const d = new Date(`${day}T00:00:00`);
  return isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Stat({ label, value, sub, loading }: { label: string; value: string | number; sub?: string; loading?: boolean }) {
  return (
    <div>
      <div className="text-sm text-muted-foreground">{label}</div>
      {loading
        ? <Skeleton className="mt-2 h-8 w-16" />
        : (
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-black tabular-nums tracking-tight">{value}</span>
            {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
          </div>
        )}
    </div>
  );
}

export default function AdminReports() {
  const { role } = useAdmin(), [people, setPeople] = useState({ total: 0, active: 0, joined: 0, unfinished: 0 });
  const [signups, setSignups] = useState<Bucket[]>([]);
  const [activity, setActivity] = useState<Bucket[]>([]);
  const [topActions, setTopActions] = useState<{ action: string; count: number }[]>([]);
  const [lastJoined, setLastJoined] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const usersSnap = await getDocs(collection(db, "users"));
        const real = usersSnap.docs.filter(item => !item.data().deleted).map(item => item.data());
        setPeople({ total: real.length, active: real.filter(row => activeThisWeek(row)).length, joined: real.filter(row => joinedThisWeek(row)).length, unfinished: real.filter(row => setupUnfinished(row)).length });
        const joined = usersSnap.docs.filter(item => !item.data().deleted).map(item => item.data().createdAt?.toDate?.() as Date | undefined).filter((date): date is Date => !!date);
        setSignups(everyDay(joined, daysAgo(29), new Date()));
        setLastJoined(joined.sort((a, b) => b.getTime() - a.getTime())[0] ?? null);
      } catch { setError(true); }

      try {
        const snap = await getDocs(query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(1000)));
        const actB: Record<string, number> = {}, dates: Date[] = [];
        snap.forEach(d => {
          const x = d.data(), date = x.createdAt?.toDate?.();
          if (date) dates.push(date);
          if (x.action && x.action !== "app.error") { const label = activityLabel(x.action); actB[label] = (actB[label] ?? 0) + 1; }
        });
        // With 1,000 events loaded there may be older ones, so start at the first full day we have.
        const oldest = dates.at(-1), first = snap.size === 1000 && oldest && oldest > daysAgo(29) ? new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate() + 1) : daysAgo(29);
        setActivity(everyDay(dates, first, new Date()));
        setTopActions(Object.entries(actB).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([action, count]) => ({ action, count })));
      } catch { setError(true); }

      setLoading(false);
    })();
  }, []);

  const totals = useMemo(() => {
    const totalEvents = activity.reduce((s, b) => s + b.count, 0);
    const peak = activity.reduce<Bucket | null>((best, b) => (!best || b.count > best.count ? b : best), null);
    const signupTotal = signups.reduce((s, b) => s + b.count, 0);
    return { totalEvents, activeDays: activity.filter(b => b.count).length, days: activity.length, peak: peak?.count ? peak : null, signupTotal };
  }, [activity, signups]);

  const maxAction = topActions[0]?.count ?? 1;

  const downloadCsv = (rows: any[], name: string) => () => {
    const blob = new Blob([Papa.unparse(rows)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <AdminHeader title={sectionLabel(role === "readonly" ? "overview" : "reports", role)}>Who joined, who came back and what they did over the last 30 days.</AdminHeader>
      <section aria-label="Members now" className="workspace-card grid grid-cols-2 gap-6 p-5 md:grid-cols-4 md:p-6">
        <Stat label="Members" value={people.total} loading={loading} />
        <Stat label="Active this week" value={people.active} sub={people.total ? `${Math.round(people.active / people.total * 100)}% of everyone` : undefined} loading={loading} />
        <Stat label="Joined this week" value={people.joined} loading={loading} />
        <Stat label="Never finished signing up" value={people.unfinished} loading={loading} />
      </section>

      {error && <p role="alert" className="text-sm text-destructive">Some report data could not load. Figures below may be incomplete.</p>}
      {/* Headline stats — no chrome, just numbers */}
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
        <Stat label="Things recorded" value={totals.totalEvents.toLocaleString()} loading={loading} />
        <Stat label="Days with activity" value={totals.activeDays} sub={`of ${totals.days}`} loading={loading} />
        <Stat
          label="Busiest day"
          value={totals.peak?.count ?? 0}
          sub={totals.peak ? `on ${fmtDay(totals.peak.day)}` : undefined}
          loading={loading}
        />
      </div>

      {/* Signups */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Sign-ups</h2>
            <p className="text-xs text-muted-foreground">Last 30 days</p>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={downloadCsv(signups, "signups")}>
            <Download size={13} /> Export
          </Button>
        </div>
        {loading ? <Skeleton className="mt-4 h-14 w-24" /> : (
          <>
            <div className="mt-3 text-5xl font-black tabular-nums tracking-tight">{totals.signupTotal}</div>
            <p className="mt-2 text-sm text-muted-foreground">
              {lastJoined ? `The newest member joined on ${lastJoined.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.` : "Nobody has signed up yet."}
            </p>
            {totals.signupTotal > 0 && (
              <div className="mt-4 h-28">
                <ResponsiveContainer>
                  <BarChart data={signups}>
                    <XAxis dataKey="day" tickFormatter={fmtDay} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      labelFormatter={(l) => fmtDay(String(l))}
                      contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
                    />
                    <Bar isAnimationActive={false} dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Activity per day */}
      <Card className="p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div><h2 className="text-lg font-bold">Activity per day</h2><p className="text-xs text-muted-foreground">Every day is shown, including quiet ones</p></div>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={downloadCsv(activity, "activity-per-day")}>
            <Download size={13} /> Export
          </Button>
        </div>
        {loading ? <Skeleton className="h-64 w-full" /> : totals.totalEvents === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No activity recorded yet.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={activity}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tickFormatter={fmtDay} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={24} />
                <Tooltip
                  labelFormatter={(l) => fmtDay(String(l))}
                  cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                  contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
                />
                <Bar isAnimationActive={false} dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {activity.map(b => (
                    <Cell
                      key={b.day}
                      fill={b.day === totals.peak?.day ? "hsl(var(--primary))" : "hsl(var(--primary) / 0.55)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Top actions with inline bars */}
      <Card className="p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-bold">What people do most</h2>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={downloadCsv(topActions, "top-actions")}>
            <Download size={13} /> Export
          </Button>
        </div>
        <div className="space-y-3">
          {loading && [...Array(4)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
          {!loading && topActions.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No data yet.</p>
          )}
          {!loading && topActions.map(a => (
            <div key={a.action}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm">{a.action}</span>
                <span className="text-sm font-bold tabular-nums">{a.count}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.max(4, (a.count / maxAction) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
