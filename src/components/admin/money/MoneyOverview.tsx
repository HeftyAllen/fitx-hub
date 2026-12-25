import { useId } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { monthName, planName, rand, shortDay } from "@/lib/money";
import { countOf } from "@/lib/units";
import type { Money } from "./useMoney";

const DAY = 864e5;
export default function MoneyOverview({ data, onRecord, onMember }: { data: Money; onRecord: () => void; onMember: (uid: string) => void }) {
  const { config } = useFeatureAccess(), { summary, members } = data, id = useId(), now = Date.now();
  if (summary.isLoading) return <div role="status" aria-label="Loading your money" className="grid grid-cols-1 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>;
  if (summary.error || !summary.data) return <p role="alert" className="workspace-card p-5 text-sm text-destructive">The money book could not load. Check your connection and open this page again.</p>;
  const { months, paying, waiting, failed } = summary.data, month = months.at(-1)!, before = months.at(-2)!, kept = month.in - month.back, last = before.in - before.back, monthly = paying.reduce((sum, item) => sum + item.monthly, 0);
  const trials = members.filter(item => item.at.standing === "trial").sort((a, b) => a.at.ends! - b.at.ends!), ending = members.filter(item => ["paid", "given"].includes(item.at.standing) && item.at.ends && item.at.ends < now + 7 * DAY).sort((a, b) => a.at.ends! - b.at.ends!);
  const used = months.some(item => item.in || item.out || item.back), rows = months.map(item => ({ month: monthName(item.month), long: monthName(item.month, "long"), in: (item.in - item.back) / 100, out: item.out / 100 }));
  const tiles: [string, string, string][] = [
    ["Coming in every month", rand(monthly), paying.length ? `From ${countOf(paying.length, "paying member")}` : "Nobody is paying yet"],
    ["Spent this month", rand(month.out), month.out ? `${rand(kept - month.out)} left over` : "No costs recorded"],
    ["On a free trial", String(trials.length), trials.length ? `Next one ends ${shortDay(trials[0].at.ends!)}` : "No trials running"],
  ];
  const list = (title: string, people: typeof members, none: string) => <section aria-label={title} className="workspace-card p-5"><h2 className="flex items-center gap-2 text-sm font-bold"><CalendarClock size={16} className="workspace-accent" />{title}</h2>
    {!people.length ? <p className="mt-3 text-sm text-muted-foreground">{none}</p> : <ul className="mt-3 divide-y divide-border">{people.slice(0, 6).map(item => <li key={item.uid}><button className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm hover:opacity-80" onClick={() => onMember(item.uid)}><span className="min-w-0"><span className="block truncate font-semibold">{item.name}</span><span className="text-xs text-muted-foreground">{planName(config, item.at.plan)}{item.at.standing === "given" ? ", no payment recorded" : ""}</span></span><span className="shrink-0 text-xs text-muted-foreground">{shortDay(item.at.ends!)}</span></button></li>)}</ul>}</section>;
  return <div className="space-y-5">
    {(waiting > 0 || failed > 0) && <p role="status" className="workspace-card p-4 text-sm">{[waiting && `${countOf(waiting, "payment")} still being processed`, failed && `${countOf(failed, "payment")} failed in the last 30 days`].filter(Boolean).join(", ")}.</p>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_2fr]">
      <section aria-label="This month" className="workspace-hero workspace-card flex flex-col justify-between gap-5 p-6"><div><p className="text-sm font-semibold">{monthName(month.month, "long")} so far</p><p className="mt-2 text-5xl font-black tracking-tight tabular-nums">{rand(kept)}</p><p className="mt-2 text-sm text-muted-foreground">{last ? `${rand(last)} in ${monthName(before.month, "long")}` : month.back ? `After ${rand(month.back)} refunded` : "Payments received, less refunds"}</p></div><Button className="relative z-10 w-fit gap-2" onClick={onRecord}><Plus size={16} />Record money</Button></section>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">{tiles.map(([label, value, note]) => <div key={label} className="workspace-card flex flex-col justify-center p-5"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums">{value}</dd><dd className="mt-1 text-xs text-muted-foreground">{note}</dd></div>)}</dl>
    </div>
    <section aria-labelledby={id} className="workspace-card p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id={id} className="text-lg font-bold">The last 12 months</h2><p className="flex gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Received</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/50" />Spent</span></p></div>
      {!used ? <p className="py-12 text-center text-sm text-muted-foreground">Your chart starts with the first payment or cost you record.</p> : <><div aria-hidden="true" className="mt-4 h-64"><ResponsiveContainer><BarChart data={rows} barGap={2}><CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="month" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={58} tickFormatter={value => `R${value >= 1000 ? `${value / 1000}k` : value}`} />
        <Tooltip cursor={{ fill: "hsl(var(--muted) / .5)" }} contentStyle={{ background: "hsl(var(--card))", color: "hsl(var(--foreground))", border: "1px solid hsl(var(--border))", borderRadius: 12 }} labelFormatter={(_, items) => items?.[0]?.payload.long ?? ""} formatter={(value: number, name) => [rand(Math.round(value * 100)), name === "in" ? "Received" : "Spent"]} />
        <Bar isAnimationActive={false} dataKey="in" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={24} /><Bar isAnimationActive={false} dataKey="out" fill="hsl(var(--muted-foreground) / .5)" radius={[4, 4, 0, 0]} maxBarSize={24} /></BarChart></ResponsiveContainer></div>
        <div className="sr-only"><table><caption>Money received and spent each month</caption><thead><tr><th>Month</th><th>Received</th><th>Spent</th></tr></thead><tbody>{months.map(item => <tr key={item.month}><td>{monthName(item.month, "long")}</td><td>{rand(item.in - item.back)}</td><td>{rand(item.out)}</td></tr>)}</tbody></table></div></>}</section>
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{list("Plans ending this week", ending, "No plans run out in the next 7 days.")}{list("Trials ending next", trials, "Nobody is on a trial right now.")}</div>
  </div>;
}
