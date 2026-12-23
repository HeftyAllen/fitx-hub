import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
} from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_META, SECTION_PATH, type AdminSection } from "@/lib/permissions";
import { sectionLabel } from "@/components/admin/AdminLayout";
import { ArrowUpRight, ArrowRight, Clock, CheckCircle2, AlertCircle, Dumbbell, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { memberGreetingName } from "@/lib/member-identity";
import { activityLabel } from "@/lib/activity";
import { activeThisWeek, joinedThisWeek, setupUnfinished } from "@/lib/member-counts";
import { countOf } from "@/lib/units";

type Feed = {
  rows: (DocumentData & { id: string })[];
  loading: boolean;
  error: boolean;
  cached: boolean;
};
const initial: Feed = { rows: [], loading: true, error: false, cached: false };
export default function AdminOverview() {
  const { role } = useAdmin();
  const { user, userProfile } = useAuth();
  const name = memberGreetingName(userProfile, user?.displayName);
  const [feeds, setFeeds] = useState<Record<string, Feed>>({});
  const meta = ROLE_META[role ?? "readonly"];
  useEffect(() => {
    if (!role || !user) return;
    setFeeds({});
    const sources: {
      name: string;
      path: string;
      max: number;
      own?: boolean;
    }[] = [];
    if (["admin", "moderator", "readonly"].includes(role))
      sources.push({ name: "members", path: "users", max: 500 });
    if (["admin", "moderator", "staff"].includes(role))
      sources.push({ name: "tickets", path: "supportTickets", max: 100 });
    if (["admin", "coach"].includes(role)) {
      sources.push({ name: "plans", path: "library_workouts", max: 200 });
      sources.push({
        name: "assignments",
        path: "coachAssignments",
        max: 100,
        own: role === "coach",
      });
    }
    if (["admin", "moderator", "readonly"].includes(role))
      sources.push({ name: "activity", path: "activityLogs", max: 100 });
    if (role === "staff")
      sources.push({ name: "announcements", path: "announcements", max: 100 });
    const stops = sources.map(({ name, path, max, own }) =>
      onSnapshot(
        query(
          collection(db, path),
          ...(own ? [where("coachId", "==", user.uid)] : []),
          ...(name === "activity" ? [orderBy("createdAt", "desc")] : []),
          limit(max),
        ),
        { includeMetadataChanges: true },
        (snap) =>
          setFeeds((f) => ({
            ...f,
            [name]: {
              rows: snap.docs.map((d) => ({ ...d.data(), id: d.id }) as DocumentData & { id: string }).filter((row) => !row.deleted),
              loading: false,
              error: false,
              cached: snap.metadata.fromCache,
            },
          })),
        () =>
          setFeeds((f) => ({
            ...f,
            [name]: { ...initial, loading: false, error: true },
          })),
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [role, user]);
  const feed = (key: string) => feeds[key] ?? initial;
  const people = (match: (row: DocumentData) => boolean) => ({ key: "members", match });
  const metrics: { label: string; note?: string; to: string; key: string; match: (row: DocumentData) => boolean }[] =
    role === "coach"
      ? [
          { label: "Assigned members", to: SECTION_PATH.coaching, key: "assignments", match: (r) => r.status === "active" },
          { label: "Published workouts", to: SECTION_PATH.content, key: "plans", match: (r) => r.status === "published" },
          { label: "Workout drafts", to: SECTION_PATH.content, key: "plans", match: (r) => r.status === "draft" },
        ]
      : role === "staff"
        ? [
            { label: "Open tickets", to: SECTION_PATH.support, key: "tickets", match: (r) => r.status === "open" },
            { label: "Awaiting follow-up", to: SECTION_PATH.support, key: "tickets", match: (r) => r.status === "pending" },
            { label: "Announcements", to: SECTION_PATH.announcements, key: "announcements", match: () => true },
          ]
        : [
            { label: "New this week", note: "Joined in the last 7 days", to: "/admin/users?show=new", ...people(joinedThisWeek) },
            { label: "Active this week", note: "Opened the app in the last 7 days", to: "/admin/users?show=active", ...people(activeThisWeek) },
            { label: "Setup incomplete", note: "Signed up but never finished", to: "/admin/users?show=setup", ...people(setupUnfinished) },
            role === "readonly"
              ? { label: "Faults", note: "In the latest 100 events", to: SECTION_PATH.activity, key: "activity", match: (r) => r.action === "app.error" }
              : { label: "Open tickets", note: "Waiting for a reply", to: SECTION_PATH.support, key: "tickets", match: (r) => r.status === "open" },
          ];
  const focusKey =
    role === "coach"
      ? "assignments"
      : role === "readonly"
        ? "activity"
        : "tickets";
  const focus = feed(focusKey);
  const priorityRows = focus.rows
    .filter((r) =>
      role === "coach"
        ? r.status === "active"
        : role === "readonly"
          ? true
          : r.status !== "closed",
    )
    .slice(0, 5);
  const focusSection: AdminSection =
    role === "coach"
      ? "coaching"
      : role === "readonly"
        ? "activity"
        : "support";
  const total = feed("members");
  const newest = [...total.rows].filter((row) => row.createdAt?.toDate).sort((x, y) => y.createdAt.toDate().getTime() - x.createdAt.toDate().getTime()).slice(0, 5);
  const showsMembers = ["admin", "moderator", "readonly"].includes(role ?? "");
  // Analysts can count members but have no page to open them on.
  const linked = (to: string) => role !== "readonly" || !to.startsWith("/admin/users");
  return (
    <div className="space-y-6">
      <section className="workspace-hero flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border px-5 py-5 md:px-6">
        <div className="relative z-10 min-w-0">
          <h1 className="text-2xl font-black tracking-tight md:text-3xl">Welcome back{name ? `, ${name}` : ""}.</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
            {showsMembers && !total.loading && !total.error ? `. ${total.rows.length >= 500 ? "500 or more members" : countOf(total.rows.length, "member")} in total.` : ""}
          </p>
        </div>
        <Button asChild className="relative z-10 workspace-button gap-2 rounded-xl">
          <Link to={SECTION_PATH[meta.primary]}>{sectionLabel(meta.primary, role)}<ArrowUpRight size={16} /></Link>
        </Button>
      </section>
      <div className={`grid grid-cols-2 gap-3 md:gap-4 ${metrics.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {metrics.map(({ label, note, to, key, match }, i) => {
          const f = feed(key);
          const card = <>
            <p className="text-sm font-semibold">{label}</p>
            <p className="mt-3 text-4xl font-extrabold tracking-tight tabular-nums">{f.loading || f.error ? "—" : f.rows.filter(match).length}</p>
            <p className="mt-2 text-xs text-muted-foreground">{f.error ? "Data unavailable. Check your connection." : f.loading ? "Loading recorded data…" : note}</p>
          </>;
          const look = { "data-tone": ["blue", "mint", "amber", "violet"][i], className: "workspace-card member-tone-card block p-4 md:p-5" };
          return linked(to) ? <Link key={label} to={to} {...look} className={`${look.className} transition-transform hover:-translate-y-0.5`}>{card}</Link> : <div key={label} {...look}>{card}</div>;
        })}
      </div>
      <div className={`grid gap-6 ${showsMembers ? "xl:grid-cols-[1.35fr_1fr]" : ""}`}>
        <section className="workspace-card p-5 md:p-6">
          <div className="flex items-center justify-between gap-3 mb-6">
            <h2 className="text-lg">
                {role === "coach"
                  ? "Member check-ins"
                  : role === "readonly"
                    ? "Recorded activity"
                    : "Tickets to follow up"}
              </h2>
            <Link
              to={SECTION_PATH[focusSection]}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              View all <ArrowRight size={13} />
            </Link>
          </div>
          {focus.loading ? (
            <p className="py-10 text-sm text-muted-foreground text-center">
              Loading your workspace…
            </p>
          ) : focus.error ? (
            <div className="flex gap-2 text-sm text-destructive py-8">
              <AlertCircle size={17} /> This list could not load. Check your connection.
            </div>
          ) : priorityRows.length === 0 ? (
            <div className="text-center py-10">
              <CheckCircle2
                size={32}
                className="workspace-accent mx-auto mb-3"
              />
              <h3 className="text-sm">
                {role === "coach"
                  ? "No members assigned yet"
                  : "Nothing waiting here"}
              </h3>
              <p className="text-xs text-muted-foreground mt-2">
                {role === "coach"
                  ? "An administrator can assign members to your coaching studio."
                  : "This panel updates when new records arrive."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {priorityRows.map((r) => (
                <Link
                  to={SECTION_PATH[focusSection]}
                  key={r.id}
                  className="flex items-center gap-3 p-3 bg-secondary/40 hover:bg-secondary rounded-xl"
                >
                  <span className="rounded-xl bg-card p-2.5 workspace-accent">
                    {role === "coach" ? (
                      <Dumbbell size={16} />
                    ) : (
                      <Clock size={16} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">
                      {r.memberName || r.subject || (r.action && activityLabel(r.action)) || "Record"}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {r.goal ||
                        r.userEmail ||
                        r.category ||
                        r.status ||
                        "Recorded activity"}
                    </p>
                  </div>
                  <ArrowUpRight size={15} className="text-muted-foreground" />
                </Link>
              ))}
            </div>
          )}
        </section>
        {showsMembers && <section className="workspace-card p-5 md:p-6">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="text-lg">Newest members</h2>
            {role !== "readonly" && <Link to={SECTION_PATH.users} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">View all <ArrowRight size={13} /></Link>}
          </div>
          {total.loading ? <p className="py-10 text-center text-sm text-muted-foreground">Loading your workspace…</p>
            : total.error ? <p className="py-8 text-sm text-destructive">Members could not load. Check your connection.</p>
            : !newest.length ? <p className="py-10 text-center text-sm text-muted-foreground">New members appear here when they sign up.</p>
            : <ul className="space-y-1">{newest.map((row) => <li key={row.id} className="flex items-center gap-3 rounded-xl p-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary workspace-accent"><UserRound size={16} /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{row.name || row.email || "New member"}</p><p className="truncate text-xs text-muted-foreground">{row.onboardingCompleted === false ? "Setup incomplete" : "Ready to train"}</p></div>
              <span className="shrink-0 text-xs text-muted-foreground">{row.createdAt.toDate().toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
            </li>)}</ul>}
        </section>}
      </div>
    </div>
  );
}
