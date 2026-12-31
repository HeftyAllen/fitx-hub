import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, doc, onSnapshot } from "@/lib/data/firestore";
import { ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronRight, Clock, Droplets, Dumbbell, Flame, Footprints, Leaf, LockKeyhole, Scale, Sparkles, Trophy, WifiOff, Zap, type LucideIcon } from "lucide-react";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { type FeatureId } from "@/lib/feature-access";
import FeatureSummary from "@/components/member/FeatureSummary";
import AppLayout from "@/components/layout/AppLayout";
import TrialWelcome from "@/components/member/TrialWelcome";
import TrialNotice from "@/components/member/TrialNotice";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useChallenges } from "@/hooks/useChallenges";
import { db } from "@/lib/firebase";
import { computeTargets } from "@/lib/nutrition";
import { buildSuggestions } from "@/lib/suggestions";
import { loadWorkoutDraft } from "@/lib/offline/drafts";
import { loadDraft } from "@/lib/run/live";
import { showDistance, unitName } from "@/lib/run/stats";
import { localDay, trainingStreak, weeklyActivity, workoutDate, type MemberWorkout } from "@/lib/member-metrics";
import SyncStatus from "@/components/SyncStatus";
import { cleanMemberName, memberGreetingName } from "@/lib/member-identity";
import { countOf, plural, profileKg, showWeight, weightLabel } from "@/lib/units";

interface Plan { id: string; name: string; days?: string[]; exercises?: { name: string; sets?: number }[] }
interface Weight { weight?: number; weightKg?: number; date?: unknown; id: string }
interface Food { calories?: number; protein?: number; carbs?: number; fat?: number }
interface ProgressRow { feature: FeatureId; label: string; value: string; detail: string; to: string; icon: LucideIcon; tone: string; part?: number }
const WATER_GOAL = 8;
const weekNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Dashboard() {
  const { user, userProfile } = useAuth();
  const uid = user?.uid;
  const { online, queue } = useOffline();
  const settings = useSiteSettings();
  const { getAccess } = useFeatureAccess();
  const allowed = (id: FeatureId) => { const access = getAccess(id); return !access.loading && !access.error && access.state === "allowed"; };
  const visible = (id: FeatureId) => getAccess(id).state !== "disabled";
  const nutritionAllowed = allowed("nutrition");
  const trainingAllowed = allowed("training");
  const recordsAllowed = allowed("records");
  const progressAllowed = allowed("progress");
  const { challenges } = useChallenges(recordsAllowed);
  const [logs, setLogs] = useState<MemberWorkout[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [weights, setWeights] = useState<Weight[]>([]);
  const [recordCount, setRecordCount] = useState(0);
  const [foods, setFoods] = useState<Food[]>([]);
  const [water, setWater] = useState(0);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [cached, setCached] = useState<string[]>([]);
  const draft = useMemo(() => uid && trainingAllowed ? loadWorkoutDraft(uid) : null, [uid, trainingAllowed]);
  const [clock, setClock] = useState(() => new Date());
  const today = localDay(clock);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!user) return;
    setLogs([]); setPlans([]); setWeights([]); setFoods([]); setWater(0); setRecordCount(0); setLoaded([]); setErrors([]); setCached([]);
    const success = (key: string, fromCache: boolean) => {
      setLoaded(prev => prev.includes(key) ? prev : [...prev, key]);
      setErrors(prev => prev.filter(item => item !== key));
      setCached(prev => fromCache ? [...new Set([...prev, key])] : prev.filter(item => item !== key));
    };
    const fail = (key: string) => setErrors(prev => [...new Set([...prev, key])]);
    const unsubscribers = [
      ...(trainingAllowed ? [onSnapshot(collection(db, "users", user.uid, "workoutLogs"), { includeMetadataChanges: true }, snap => {
        setLogs(snap.docs.map(item => ({ ...item.data(), id: item.id } as MemberWorkout)).sort((a, b) => (workoutDate(b.date)?.getTime() || 0) - (workoutDate(a.date)?.getTime() || 0)));
        success("workouts", snap.metadata.fromCache);
      }, () => fail("workouts")),
      onSnapshot(collection(db, "users", user.uid, "workoutPlans"), { includeMetadataChanges: true }, snap => { setPlans(snap.docs.map(item => ({ ...item.data(), id: item.id } as Plan))); success("plans", snap.metadata.fromCache); }, () => fail("plans"))] : []),
      ...(progressAllowed ? [onSnapshot(collection(db, "users", user.uid, "weightLogs"), { includeMetadataChanges: true }, snap => { setWeights(snap.docs.map(item => ({ ...item.data(), id: item.id } as Weight)).sort((a, b) => (workoutDate(b.date ?? b.id)?.getTime() || 0) - (workoutDate(a.date ?? a.id)?.getTime() || 0))); success("weight", snap.metadata.fromCache); }, () => fail("weight"))] : []),
      ...(recordsAllowed ? [onSnapshot(collection(db, "users", user.uid, "personalRecords"), { includeMetadataChanges: true }, snap => { setRecordCount(snap.size); success("records", snap.metadata.fromCache); }, () => fail("records"))] : []),
      ...(nutritionAllowed ? [onSnapshot(doc(db, "users", user.uid, "foodLogs", today), { includeMetadataChanges: true }, snap => { setFoods(Array.isArray(snap.data()?.foods) ? snap.data()!.foods : []); setWater(Number(snap.data()?.water) || 0); success("nutrition", snap.metadata.fromCache); }, () => fail("nutrition"))] : []),
    ];
    return () => unsubscribers.forEach(stop => stop());
  }, [user, today, nutritionAllowed, trainingAllowed, progressAllowed, recordsAllowed]);
  // The greeting uses the name they chose for it, or just their first name.
  const name = cleanMemberName(userProfile?.greetingName) || memberGreetingName(userProfile, user?.displayName).split(" ")[0];
  const [moreTips, setMoreTips] = useState(false);
  const hour = clock.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const week = useMemo(() => weeklyActivity(logs, new Date(`${today}T12:00:00`)), [logs, today]);
  const weeklyCount = week.reduce((sum, day) => sum + day.workouts, 0);
  const minutes = week.reduce((sum, day) => sum + day.minutes, 0);
  const streak = trainingStreak(logs, new Date(`${today}T12:00:00`));
  const trainingGoal = Math.max(1, Math.min(7, Number(userProfile?.daysPerWeek) || 3));
  const computedTargets = computeTargets(userProfile || {});
  const targets = { ...computedTargets, calorieTarget: Number(userProfile?.calorieTarget) || computedTargets.calorieTarget };
  const totals = foods.reduce((sum, food) => ({ calories: sum.calories + (Number(food.calories) || 0), protein: sum.protein + (Number(food.protein) || 0), carbs: sum.carbs + (Number(food.carbs) || 0), fat: sum.fat + (Number(food.fat) || 0) }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  const scheduled = trainingAllowed ? plans.find(plan => plan.days?.includes(weekNames[clock.getDay()])) : undefined;
  const units = userProfile?.units === "imperial" ? "imperial" : "metric";
  // Until a first entry is logged, show the weight given at sign-up instead of a blank.
  const loggedKg = weights.length ? Number(weights[0].weightKg ?? weights[0].weight) : null, startKg = profileKg(userProfile);
  const latestKg = loggedKg || startKg;
  const joinedChallenges = challenges.filter(challenge => challenge.joined && !challenge.completed);
  const ready = (key: string, value: string | number) => loaded.includes(key) && !errors.includes(key) ? value : "—";
  const primaryTo = draft || scheduled ? "/workout-session" : "/workout-planner";
  const nextChallenge = joinedChallenges[0] ?? [...challenges].filter(challenge => !challenge.completed).sort((a, b) => b.progress / b.target - a.progress / a.target)[0];
  const todayMinutes = week.find(day => day.date === today)?.minutes ?? 0;
  const maxMinutes = Math.max(30, ...week.map(day => day.minutes));
  const isReady = (key: string) => loaded.includes(key) && !errors.includes(key);
  const daySteps = [
    ...(trainingAllowed ? [{ id: "training", label: "Move your body", value: week.some(day => day.date === today && day.workouts > 0) ? todayMinutes ? `${todayMinutes} min` : "Done" : "Not yet", part: 0, to: primaryTo, icon: Dumbbell, tone: "blue", ready: isReady("workouts"), done: week.some(day => day.date === today && day.workouts > 0) }] : []),
    ...(nutritionAllowed ? [{ id: "food", label: "Fuel your day", value: `${Math.round(totals.calories).toLocaleString()} / ${targets.calorieTarget.toLocaleString()} kcal`, part: totals.calories / targets.calorieTarget, to: "/nutrition", icon: Leaf, tone: "mint", ready: isReady("nutrition"), done: foods.length > 0 }, { id: "water", label: "Make time for water", value: `${water} / ${WATER_GOAL} glasses`, part: water / WATER_GOAL, to: "/nutrition", icon: Droplets, tone: "cyan", ready: isReady("nutrition"), done: water > 0 }] : []),
  ];
  const completedSteps = daySteps.filter(step => step.ready && step.done).length;
  const suggestions = buildSuggestions({
    uid: uid || null,
    profile: userProfile,
    todayPlan: scheduled || null,
    workoutLogs: trainingAllowed && loaded.includes("workouts") ? logs : [],
    todayCalories: totals.calories,
    weightHistory: progressAllowed && loaded.includes("weight") ? [...weights].reverse().flatMap(entry => {
      const date = workoutDate(entry.date ?? entry.id);
      const weightKg = Number(entry.weightKg ?? entry.weight);
      return date && weightKg > 0 ? [{ dateISO: date.toISOString(), weightKg }] : [];
    }) : [],
  }).filter(suggestion => !["nutrition-tip", "calorie-compliance"].includes(suggestion.kind) || (nutritionAllowed && loaded.includes("nutrition") && !errors.includes("nutrition")));
  // The most useful tip first. The daily quote only leads when there is nothing more specific to say.
  const tips = [...suggestions].sort((a, b) => Number(a.kind === "motivation") - Number(b.kind === "motivation") || b.priority - a.priority);
  const runDraft = useMemo(() => uid && allowed("running") ? loadDraft(uid) : null, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const monday = week[0]?.date ?? today, footing = logs.filter(log => { const date = workoutDate(log.date); return log.run && log.run.sport !== "ride" && date && localDay(date) >= monday; }), footed = footing.reduce((sum, log) => sum + (Number(log.run?.distance) || 0), 0), system = units as "metric" | "imperial";
  const lastWorkout = logs[0], lastDate = lastWorkout && workoutDate(lastWorkout.date);
  const allRows: ProgressRow[] = [
    { feature: "progress", tone: "violet", icon: Scale, label: "Latest weight", to: "/progress", value: isReady("weight") && latestKg ? `${showWeight(latestKg, units)} ${weightLabel(units)}` : "—", detail: loggedKg ? "From your last entry" : latestKg ? "From when you signed up" : "Log your first entry" },
    { feature: "training", tone: "blue", icon: Check, label: "Last workout", to: "/calendar", value: !isReady("workouts") ? "—" : lastDate ? lastDate.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "None yet", detail: lastWorkout ? `${lastWorkout.planName || "Workout"}, ${Math.round((lastWorkout.duration || 0) / 60)} min` : "Your first session starts here" },
    { feature: "records", tone: "rose", icon: Trophy, label: "Personal records", to: "/records", value: String(ready("records", recordCount)), detail: "Saved from your workouts" },
    { feature: "running", tone: "mint", icon: Footprints, label: "On foot this week", to: "/run", value: !isReady("workouts") && trainingAllowed ? "—" : `${showDistance(footed, system, 1)} ${unitName(system)}`, detail: footing.length ? countOf(footing.length, "outing") : "Go for a run or a walk" },
    ...(nextChallenge ? [{ feature: "records" as FeatureId, tone: "amber", icon: Zap, label: nextChallenge.name, to: "/records", value: `${Math.min(nextChallenge.progress, nextChallenge.target).toLocaleString()} / ${nextChallenge.target.toLocaleString()}`, detail: nextChallenge.description, part: nextChallenge.progress / nextChallenge.target }] : []),
  ];
  const progressRows = allRows.filter(row => visible(row.feature));
  const fill = (part: number) => `${Math.min(100, Math.max(0, part * 100))}%`;
  return <AppLayout>
    <div className="max-w-7xl mx-auto px-4 md:px-7 lg:px-8 space-y-6 member-content-stagger">
      <div className="flex items-end justify-between gap-4">
        <div><p className="member-eyebrow">{clock.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p><h1 className="member-page-title">{greeting}{name ? `, ${name}` : ""}.</h1><p className="text-sm text-muted-foreground mt-2">{settings.dashboardSubtitle}</p>{!name && <Link to="/settings" className="text-xs text-primary inline-block mt-2">Add your name for a personal welcome →</Link>}</div>
        {visible("calendar") && <span className="hidden sm:block shrink-0"><Link to="/calendar" className="member-action secondary"><CalendarDays size={15} />Your calendar</Link></span>}
      </div>
      {(errors.length > 0 || !online) && <div className="member-card p-4 text-xs flex items-start gap-3" role="status"><WifiOff size={16} className="shrink-0 text-primary" /><span>{errors.length ? `Some data could not load: ${errors.join(", ")}. Reconnect to refresh your account.` : "You're offline. Previously loaded data is available, and completed workouts stay saved on this device until you reconnect."}</span></div>}
      {runDraft && <Link to="/run" className="member-card flex items-center gap-3 p-4 text-sm font-semibold"><Footprints size={18} className="shrink-0 text-primary" /><span className="flex-1">You have an unfinished {runDraft.plan.sport === "ride" ? "ride" : "run"}. It's paused and safe.</span><ChevronRight size={16} /></Link>}
      <TrialNotice /><TrialWelcome />
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5">
        <section className="member-today-hero flex flex-col justify-between min-h-[245px]">
          <div className="member-hero-art hidden sm:block" aria-hidden="true"><div className="member-hero-ring"><Dumbbell size={39} strokeWidth={1.6} /></div><span className="member-hero-spark"><Sparkles size={19} /></span><span className="member-hero-dot" /></div>
          <div className="relative z-10"><p className="text-[11px] uppercase tracking-[.2em] member-hero-caption">{draft ? "Pick up where you left off" : scheduled ? "On your schedule today" : "Build your routine"}</p><h2 className="text-3xl sm:text-4xl font-semibold mt-4 max-w-sm !tracking-[-.04em]">{draft ? draft.plan.name : scheduled ? scheduled.name : settings.welcomeTitle}</h2><p className="text-xs member-hero-caption mt-3 max-w-sm leading-relaxed">{draft ? "Your sets and notes are saved. Continue your session whenever you're ready." : scheduled ? `${countOf(scheduled.exercises?.length || 0, "exercise")}, one session at a time. Your training is ready when you are.` : "Create a workout that fits your day, or explore a plan from the coach library."}</p></div>
          <div className="flex flex-wrap gap-2 mt-6 relative z-10">{visible("training") && <Link to={primaryTo} state={!draft && scheduled ? { plan: scheduled } : undefined} className="member-action"><Dumbbell size={16} />{!trainingAllowed ? "Explore training" : draft ? "Resume workout" : scheduled ? "Start today's workout" : "Plan a workout"}<ArrowRight size={15} /></Link>}{visible("running") ? <Link to="/run" className="member-action secondary"><Footprints size={16} />Go for a run</Link> : visible("library") && <Link to="/library" className="member-action secondary">Explore plans<ArrowUpRight size={14} /></Link>}</div>
        </section>
        {daySteps.length > 0 ? <section className="member-card p-5 sm:p-6 flex flex-col gap-4" aria-label="Today check-in">
          <div className="flex items-center justify-between gap-3"><h2 className="member-panel-title">Today</h2><span className="member-checkin-count">{daySteps.every(step => step.ready) ? `${completedSteps} of ${daySteps.length} done` : "Loading…"}</span></div>
          <div className="grid grid-cols-1 gap-2.5">{daySteps.map(step => <Link key={step.id} to={step.to} state={step.id === "training" && !draft && scheduled ? { plan: scheduled } : undefined} data-tone={step.tone} aria-label={`${step.label}: ${step.ready ? step.done ? "complete" : "not yet logged" : "awaiting data"}`} className={`member-checkin-step ${step.ready && step.done ? "is-done" : ""}`}>
            <span className="member-tone-icon !h-9 !w-9">{step.ready && step.done ? <Check size={17} /> : <step.icon size={17} />}</span>
            <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><strong className="truncate text-sm font-semibold">{step.label}</strong><span className="shrink-0 text-xs text-muted-foreground">{step.ready ? step.value : "—"}</span></span>
              {step.id !== "training" && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-secondary"><span className="member-tone-fill block h-full rounded-full" style={{ width: step.ready ? fill(step.part) : 0 }} /></span>}</span>
          </Link>)}</div>
          {nutritionAllowed && <dl className="grid grid-cols-3 gap-2 border-t border-border pt-4">{[{ label: "Protein", value: totals.protein, goal: targets.protein }, { label: "Carbs", value: totals.carbs, goal: targets.carbs }, { label: "Fat", value: totals.fat, goal: targets.fat }].map(item => <div key={item.label}><dt className="text-xs text-muted-foreground">{item.label}</dt><dd className="mt-0.5 text-sm font-semibold">{ready("nutrition", Math.round(item.value))}<span className="font-normal text-muted-foreground"> / {item.goal} g</span></dd></div>)}</dl>}
        </section> : <FeatureSummary feature="nutrition" />}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5">
        {visible("training") && (trainingAllowed ? <section className="member-card p-5 sm:p-6 flex flex-col" aria-label="Your week">
          <div className="flex items-start justify-between gap-3"><div><h2 className="member-panel-title">Your week</h2><p className="text-xs text-muted-foreground mt-1">{isReady("workouts") && weeklyCount >= trainingGoal ? "Weekly target reached. Nice work." : `${ready("workouts", Math.max(0, trainingGoal - weeklyCount))} more to reach your target of ${trainingGoal}.`}</p></div><Link to="/settings?section=prefs" aria-label="Edit weekly training target" className="text-xs text-primary shrink-0">Edit target</Link></div>
          <div className="grid grid-cols-7 gap-2 mt-5 flex-1 items-end" role="img" aria-label={week.map(day => `${day.day}: ${day.minutes} minutes`).join(", ")}>
            {week.map(day => <div key={day.day} className="text-center min-w-0"><div className="h-[112px] flex flex-col justify-end items-center"><span className="text-xs text-muted-foreground mb-1.5">{day.minutes || ""}</span><div className={`member-training-bar ${day.date === today ? "today" : ""}`} style={{ height: `${Math.max(day.workouts ? 14 : 4, day.minutes / maxMinutes * 84)}px` }} /></div><p className={`text-xs mt-2.5 ${day.date === today ? "text-primary font-semibold" : "text-muted-foreground"}`}>{day.day}</p></div>)}
          </div>
          <dl className="grid grid-cols-3 gap-3 border-t border-border pt-4 mt-5">{[{ label: "Sessions", value: `${ready("workouts", weeklyCount)} / ${trainingGoal}`, icon: Dumbbell, tone: "blue" }, { label: "Training time", value: `${ready("workouts", minutes)} min`, icon: Clock, tone: "cyan" }, { label: "Streak", value: `${ready("workouts", streak)} ${plural(streak, "day")}`, icon: Flame, tone: "amber" }].map(item => <div key={item.label} data-tone={item.tone} className="min-w-0"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><item.icon size={14} className="member-tone-text shrink-0" /><span className="truncate">{item.label}</span></dt><dd className="mt-1 text-lg font-semibold tracking-tight">{item.value}</dd></div>)}</dl>
          {cached.includes("workouts") && <p className="text-xs text-muted-foreground mt-3">Showing what was saved on this device.</p>}
        </section> : <FeatureSummary feature="training" />)}
        {progressRows.length > 0 && <section className="member-card p-5 sm:p-6" aria-label="Your recorded progress">
          <h2 className="member-panel-title mb-2">Your progress</h2>
          <div className="divide-y divide-border">{progressRows.map(row => { const open = allowed(row.feature); return <Link key={row.label} to={open ? row.to : `/membership?feature=${row.feature}`} data-tone={row.tone} className="group flex items-center gap-3 py-3.5 last:pb-0">
            <span className="member-tone-icon !h-9 !w-9">{open ? <row.icon size={17} /> : <LockKeyhole size={16} />}</span>
            <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><strong className="truncate text-sm font-semibold">{row.label}</strong><span className="shrink-0 text-sm font-semibold">{open ? row.value : "See plans"}</span></span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{open ? row.detail : "Included in a paid plan"}</span>
              {open && row.part !== undefined && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-secondary"><span className="member-tone-fill block h-full rounded-full" style={{ width: fill(row.part) }} /></span>}</span>
            <ChevronRight size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>; })}</div>
        </section>}
      </div>
      {tips.length > 0 && <section aria-label="Personalised suggestions" className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className="member-panel-title">A tip for today</h2>{tips.length > 1 && <button onClick={() => setMoreTips(open => !open)} aria-expanded={moreTips} className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-primary">{moreTips ? "Show less" : `${countOf(tips.length - 1, "more tip")}`}<ChevronDown size={14} className={moreTips ? "rotate-180" : ""} /></button>}</div>
        <div className={`grid grid-cols-1 gap-3 ${moreTips ? "md:grid-cols-2" : ""}`}>{(moreTips ? tips : tips.slice(0, 1)).map(suggestion => {
          const Icon = suggestion.kind === "motivation" ? Sparkles : ["nutrition-tip", "calorie-compliance"].includes(suggestion.kind) ? Leaf : suggestion.kind === "plateau" ? Scale : suggestion.kind === "recovery-alert" ? Clock : Flame;
          const tone = Icon === Sparkles ? "violet" : Icon === Leaf ? "mint" : Icon === Scale ? "rose" : Icon === Clock ? "blue" : "amber";
          return <article key={suggestion.id} data-tone={tone} className="member-card member-tone-card flex items-start gap-4 p-4 sm:p-5"><span className="member-tone-icon"><Icon size={19} aria-hidden="true" /></span><div className="min-w-0"><h3 className="text-sm font-semibold">{suggestion.title}</h3><p className="text-xs text-muted-foreground leading-relaxed mt-1">{suggestion.body}{suggestion.kind === "burn-prediction" && " This is an estimate; actual energy use varies."}</p></div></article>;
        })}</div>
      </section>}
      {queue.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 pb-2"><p className="text-xs text-muted-foreground">{countOf(queue.length, "workout")} saved on this device and waiting to sync.</p><SyncStatus /></div>}
    </div>
  </AppLayout>;
}
