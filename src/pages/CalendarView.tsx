import { useState, useEffect, useMemo } from "react";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronLeft, ChevronRight, Plus, X, Trash2, Play, Dumbbell,
  Clock, Flame, CalendarDays, Edit2, Zap, Trophy
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import {
  collection, getDocs, addDoc, deleteDoc, doc, updateDoc, Timestamp, query as fbQuery, orderBy, limit
} from "@/lib/data/firestore";
import { trainingStreak } from "@/lib/member-metrics";
import { cellKey, mealsForDay, PLAN_DAYS, PLAN_MEALS, weekKey, type WeekCells } from "@/lib/meal-plan";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isSameDay, isToday } from "date-fns";
import { useChallenges } from "@/hooks/useChallenges";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import ProPrompt from "@/components/member/ProPrompt";
import { useLocked } from "@/hooks/useLocked";
import { historyFrom, OLDER } from "@/lib/free-limits";
import { isOurs } from "@/lib/our-recipes";
import DishArt from "@/components/nutrition/DishArt";

interface WorkoutPlan {
  id: string;
  name: string;
  exercises: any[];
  days?: string[];
  createdAt: any;
}

interface CalendarEntry {
  id: string;
  date: string; // YYYY-MM-DD
  planId: string;
  planName: string;
  completed?: boolean;
  /** Finished in a workout session that day, so it counts as done without ticking it. */
  logged?: boolean;
  notes?: string;
  kind?: "class";
  startsAt?: string;
  communityGroupId?: string;
  /** A finished workout that was never on the calendar. Shown as history, so there is nothing to tick or remove. */
  past?: boolean;
}

const DAY_COLORS = [
  "bg-primary/20 text-primary",
  "bg-tone-violet/20 text-tone-violet",
  "bg-tone-mint/20 text-tone-mint",
  "bg-tone-amber/20 text-tone-amber",
  "bg-tone-rose/20 text-tone-rose",
  "bg-accent/20 text-accent",
  "bg-tone-amber/20 text-tone-amber",
];

interface MealPlanEntry {
  id: string;
  date: string;
  dayName: string;
  meals: { id: number; title: string; image?: string; readyInMinutes?: number }[];
  nutrients?: any;
}

export default function CalendarView() {
  const { user } = useAuth();
  const uid = user?.uid;
  const { getAccess } = useFeatureAccess();
  const trainingAccess = getAccess("training");
  const mealAccess = getAccess("mealPlanner");
  const recordAccess = getAccess("records");
  const trainingAllowed = trainingAccess.state === "allowed" && !trainingAccess.loading && !trainingAccess.error;
  const mealsAllowed = mealAccess.state === "allowed" && !mealAccess.loading && !mealAccess.error;
  const recordsAllowed = recordAccess.state === "allowed" && !recordAccess.loading && !recordAccess.error;
  const navigate = useNavigate();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [mealEntries, setMealEntries] = useState<MealPlanEntry[]>([]);
  // The same streak as Today: days with a finished workout.
  const [streak, setStreak] = useState(0);
  const [typedMeals, setTypedMeals] = useState<Record<string, WeekCells>>({});
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => new Date());
  const [showAddModal, setShowAddModal] = useState(false);
  const limited = useLocked("history"), [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(true);
  const { challenges } = useChallenges(recordsAllowed);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
        trainingAllowed ? getDocs(collection(db, "users", uid, "workoutPlans")) : Promise.resolve(null),
        getDocs(collection(db, "users", uid, "calendarEntries")),
        mealsAllowed ? getDocs(collection(db, "users", uid, "mealPlanEntries")) : Promise.resolve(null),
        // The calendar still works without this, just without the automatic ticks.
        trainingAllowed ? getDocs(fbQuery(collection(db, "users", uid, "workoutLogs"), orderBy("date", "desc"), limit(200))).catch(() => null) : Promise.resolve(null),
        mealsAllowed ? getDocs(collection(db, "users", uid, "mealPlan")).catch(() => null) : Promise.resolve(null),
      ]).then(([plansSnap, entriesSnap, mealSnap, logsSnap, typedSnap]) => {
      if (cancelled) return;
      setPlans(plansSnap?.docs.map(d => ({ id: d.id, ...d.data() } as WorkoutPlan)) || []);
      const done = new Set(logsSnap?.docs.map(d => d.data() as { planId?: string; date?: Timestamp }).filter(log => log.planId && log.date?.toDate).map(log => `${log.planId}|${format(log.date!.toDate(), "yyyy-MM-dd")}`));
      const planned = entriesSnap.docs.map(d => {
        const entry = { id: d.id, ...d.data() } as CalendarEntry, logged = done.has(`${entry.planId}|${entry.date}`);
        return { ...entry, logged, completed: entry.completed || logged };
      });
      const onCalendar = new Set(planned.map(entry => `${entry.planId}|${entry.date}`));
      const history = (logsSnap?.docs ?? []).flatMap(d => {
        const log = d.data() as { planId?: string; planName?: string; date?: Timestamp }; if (!log.date?.toDate) return [];
        const date = format(log.date.toDate(), "yyyy-MM-dd"); if (log.planId && onCalendar.has(`${log.planId}|${date}`)) return [];
        return [{ id: `log-${d.id}`, date, planId: log.planId ?? "", planName: log.planName || "Workout", completed: true, logged: true, past: true }];
      });
      setEntries([...planned, ...history]);
      setStreak(trainingStreak(logsSnap?.docs.map(d => ({ id: d.id, date: d.data().date })) ?? []));
      setTypedMeals(Object.fromEntries(typedSnap?.docs.map(d => [d.id, (d.data().cells || {}) as WeekCells]) || []));
      setMealEntries(mealSnap?.docs.map(d => ({ id: d.id, ...d.data() } as MealPlanEntry)) || []);
    }).catch(() => { if (!cancelled) toast.error("Calendar could not load. Reconnect and try again."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [uid, trainingAllowed, mealsAllowed]);

  const addEntry = async (planId: string, planName: string, date: Date) => {
    if (!user || !trainingAllowed) return;
    const dateStr = format(date, "yyyy-MM-dd");
    const ref = await addDoc(collection(db, "users", user.uid, "calendarEntries"), {
      date: dateStr, planId, planName, completed: false, createdAt: Timestamp.now(),
    });
    setEntries(prev => [...prev, { id: ref.id, date: dateStr, planId, planName, completed: false }]);
    toast.success(`"${planName}" scheduled for ${format(date, "MMM d")}`);
    setShowAddModal(false);
  };

  const removeEntry = async (entryId: string) => {
    if (!user) return;
    try { await deleteDoc(doc(db, "users", user.uid, "calendarEntries", entryId)); } catch { toast.error("That couldn't be removed. Try again."); return; }
    setEntries(prev => prev.filter(e => e.id !== entryId));
    toast.success("Removed from calendar");
  };

  const toggleComplete = async (entry: CalendarEntry) => {
    if (!user) return;
    if (entry.logged) { toast("You finished this workout, so it stays ticked."); return; }
    await updateDoc(doc(db, "users", user.uid, "calendarEntries", entry.id), { completed: !entry.completed });
    setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, completed: !e.completed } : e));
  };

  // Calendar grid
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startPad = getDay(monthStart); // 0=Sun
  const paddedDays = [...Array.from({ length: startPad }, () => null), ...daysInMonth];

  const getEntriesForDate = (date: Date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    return entries.filter(e => e.date === dateStr);
  };

  const getMealsForDate = (date: Date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    if (!mealsAllowed) return [];
    const cells = typedMeals[weekKey(date)], day = PLAN_DAYS[(getDay(date) + 6) % 7];
    if (!cells || !PLAN_MEALS.some(meal => cells[cellKey(day, meal)])) return mealEntries.filter(e => e.date === dateStr);
    // Changed in the Meal planner, so the generated day's nutrition totals no longer apply.
    const meals = mealsForDay(date, cells, mealEntries).map(item => item.generated ?? { id: 0, title: item.cell.title });
    return meals.length ? [{ id: `planned-${dateStr}`, date: dateStr, dayName: day, meals }] : [];
  };

  const selectedEntries = selectedDate ? getEntriesForDate(selectedDate) : [];
  const selectedMeals   = selectedDate ? getMealsForDate(selectedDate)   : [];


  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        <MemberPageHeader eyebrow="A routine worth keeping" title="Your fitness calendar" description="Make space for training and recovery. Schedule your next session and revisit your workout history." actions={<span className="member-action secondary"><span aria-hidden="true">🔥</span>{streak}-day training streak</span>} />

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_320px] gap-5">
          {/* Calendar */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-5 rounded-2xl">
            {/* Month nav */}
            <div className="flex items-center justify-between mb-5">
              <Button aria-label="Previous month" size="icon" variant="ghost" onClick={() => { const back = subMonths(currentMonth, 1); if (limited && endOfMonth(back).getTime() < historyFrom()) setAsking(true); else setCurrentMonth(back); }} className="rounded-xl h-9 w-9">
                <ChevronLeft size={18} />
              </Button>
              <h3 className="font-heading font-bold text-lg">
                {format(currentMonth, "MMMM yyyy")}
              </h3>
              <Button aria-label="Next month" size="icon" variant="ghost" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="rounded-xl h-9 w-9">
                <ChevronRight size={18} />
              </Button>
            </div>

            {/* Day headers */}
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground mb-2">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <div key={d} className="py-1.5 font-medium">{d}</div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1">
              {paddedDays.map((day, i) => {
                if (!day) return <div key={`pad-${i}`} />;
                const dayEntries = getEntriesForDate(day);
                const dayMeals   = getMealsForDate(day);
                const hasWorkout = dayEntries.length > 0;
                const hasMeals   = dayMeals.length > 0;
                const isSelected = selectedDate && isSameDay(day, selectedDate);
                const todayClass = isToday(day);

                return (
                  <button
                    key={day.toISOString()}
                    onClick={() => setSelectedDate(day)}
                    className={`aspect-square flex flex-col items-center justify-center rounded-xl text-sm transition-all relative p-1 ${
                      isSelected
                        ? "gradient-bg text-primary-foreground font-bold ring-2 ring-primary/50"
                        : todayClass
                        ? "bg-primary/10 text-primary font-bold border border-primary/30"
                        : "hover:bg-secondary text-foreground"
                    }`}
                  >
                    <span className="text-xs">{day.getDate()}</span>
                    {(hasWorkout || hasMeals) && (
                      <div className="flex gap-0.5 mt-0.5">
                        {dayEntries.slice(0, 3).map((e) => (
                          <div key={e.id} className={`w-1.5 h-1.5 rounded-full ${
                            e.completed ? "bg-tone-mint" : "bg-primary"
                          }`} />
                        ))}
                        {hasMeals && <div className="w-1.5 h-1.5 rounded-full bg-tone-amber" />}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex items-center gap-4 mt-4 pt-4 border-t border-white/[0.05] flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="w-2 h-2 rounded-full bg-primary" /> Scheduled
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="w-2 h-2 rounded-full bg-tone-mint" /> Completed
              </div>
              {mealsAllowed && <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="w-2 h-2 rounded-full bg-tone-amber" /> Meal Plan
              </div>}
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="w-3 h-3 rounded border border-primary/30 bg-primary/10" /> Today
              </div>
            </div>
          </motion.div>

          {/* Sidebar */}
          <div className="min-w-0 space-y-4">
            {/* Selected day detail */}
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-5 rounded-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-heading font-bold text-sm">
                  {selectedDate ? format(selectedDate, "EEEE, MMM d") : "Select a day"}
                </h3>
                {selectedDate && trainingAllowed && (
                  <Button size="sm" onClick={() => setShowAddModal(true)}
                    className="gradient-bg text-primary-foreground rounded-xl text-xs gap-1 h-8">
                    <Plus size={14} /> Add
                  </Button>
                )}
              </div>

              {!selectedDate ? (
                <div className="text-center py-6">
                  <CalendarDays size={32} className="mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-xs text-muted-foreground">Choose a day to see what's on it</p>
                </div>
              ) : selectedEntries.length === 0 ? (
                <div className="text-center py-6">
                  <Dumbbell size={28} className="mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-xs text-muted-foreground mb-3">Nothing planned for this day</p>
                  {trainingAllowed && <Button size="sm" variant="outline" onClick={() => setShowAddModal(true)}
                    className="rounded-xl text-xs border-white/10 gap-1">
                    <Plus size={12} /> Schedule Workout
                  </Button>}
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedEntries.map((entry, i) => {
                    const plan = plans.find(p => p.id === entry.planId);
                    return (
                      <motion.div key={entry.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className={`p-3 rounded-xl border transition-all ${
                          entry.completed
                            ? "bg-tone-mint/5 border-tone-mint/20"
                            : "glass-card"
                        }`}>
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{entry.planName}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {entry.kind === "class" ? `Community class${entry.startsAt ? ` · ${new Date(entry.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}` : plan ? `${plan.exercises?.length || 0} exercises` : "Plan"}
                            </p>
                          </div>
                          {entry.past ? <span className="text-xs font-semibold text-tone-mint">Done</span> : <div className="flex items-center gap-1">
                            <button onClick={() => toggleComplete(entry)} aria-pressed={!!entry.completed} aria-label={`${entry.completed ? "Completed" : "Mark as done"}: ${entry.planName}`}
                              className={`w-9 h-9 rounded-lg flex items-center justify-center text-sm transition-all ${
                                entry.completed
                                  ? "bg-tone-mint/20 text-tone-mint"
                                  : "bg-secondary hover:bg-primary/20 text-muted-foreground hover:text-primary"
                              }`}>
                              ✓
                            </button>
                            <button aria-label={`Remove ${entry.planName}`} onClick={() => removeEntry(entry.id)}
                              className="w-9 h-9 rounded-lg flex items-center justify-center bg-secondary hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-all">
                              <X size={14} />
                            </button>
                          </div>}
                        </div>
                        {entry.kind === "class" && entry.communityGroupId && <Link className="text-xs text-primary block mt-2" to={`/community?group=${encodeURIComponent(entry.communityGroupId)}&tab=activities`}>View class details</Link>}
                        {trainingAllowed && plan && !entry.completed && (
                          <Button size="sm" onClick={() => navigate("/workout-session", { state: { plan } })}
                            className="w-full gradient-bg text-primary-foreground rounded-lg text-xs gap-1 h-7 mt-1">
                            <Play size={12} /> Start Workout
                          </Button>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </motion.div>

            {/* Selected day MEALS */}
            {selectedDate && selectedMeals.length > 0 && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                className="glass-card p-5 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading font-bold text-sm flex items-center gap-2">
                    🍽️ Meal Plan
                  </h3>
                  <Link to="/meal-planner" className="text-xs text-primary hover:underline">Edit →</Link>
                </div>
                {selectedMeals.map(me => (
                  <div key={me.id} className="space-y-2">
                    {me.meals.map((m, i) => (
                      <div key={`${m.id}-${i}`} className="flex min-w-0 items-center gap-2 p-2 rounded-xl bg-tone-amber/5 border border-tone-amber/20">
                        {isOurs(m.id) ? <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg"><DishArt id={String(m.id)} /></div> : m.image
                          ? <img src={`https://spoonacular.com/recipeImages/${m.id}-90x90.jpg`} alt="" className="w-9 h-9 shrink-0 rounded-lg object-cover" />
                          : <div className="w-9 h-9 shrink-0 rounded-lg bg-secondary flex items-center justify-center text-base">🍽️</div>}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate">{m.title}</p>
                          {m.readyInMinutes && (
                            <p className="text-[11px] text-muted-foreground">{m.readyInMinutes} min · meal {i + 1}</p>
                          )}
                        </div>
                      </div>
                    ))}
                    {me.nutrients && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground pt-1">
                        <span><strong className="text-foreground">{Math.round(me.nutrients.calories || 0)}</strong> cal</span>
                        <span><strong className="text-foreground">{Math.round(me.nutrients.protein || 0)}g</strong> P</span>
                        <span><strong className="text-foreground">{Math.round(me.nutrients.carbohydrates || 0)}g</strong> C</span>
                        <span><strong className="text-foreground">{Math.round(me.nutrients.fat || 0)}g</strong> F</span>
                      </div>
                    )}
                  </div>
                ))}
              </motion.div>
            )}

            {/* Quick stats */}
            <div className="grid grid-cols-2 gap-3">
              <div className="glass-card p-4 rounded-2xl text-center">
                <Dumbbell size={16} className="mx-auto mb-1 text-primary" />
                <p className="text-lg font-bold">{entries.filter(e => e.completed).length}</p>
                <p className="text-[11px] text-muted-foreground">Completed</p>
              </div>
              <div className="glass-card p-4 rounded-2xl text-center">
                <CalendarDays size={16} className="mx-auto mb-1 text-accent" />
                <p className="text-lg font-bold">{entries.filter(e => {
                  const d = new Date(e.date);
                  return d.getMonth() === currentMonth.getMonth() && d.getFullYear() === currentMonth.getFullYear();
                }).length}</p>
                <p className="text-[11px] text-muted-foreground">This Month</p>
              </div>
            </div>

            {/* Challenges Progress */}
            {recordsAllowed && challenges.filter(c => c.joined && !c.completed).length > 0 && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                className="glass-card p-4 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-heading font-bold uppercase tracking-wider text-muted-foreground">Challenges</h3>
                  <Link to="/records" className="text-xs text-primary hover:underline">View All</Link>
                </div>
                {challenges.filter(c => c.joined && !c.completed).slice(0, 3).map(c => {
                  const pct = Math.min((c.progress / c.target) * 100, 100);
                  return (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm">{c.icon}</span>
                          <span className="text-xs font-medium truncate max-w-[110px]">{c.name}</span>
                        </div>
                        <span className="text-xs text-muted-foreground">{Math.round(pct)}%</span>
                      </div>
                      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                        <div className={`h-full bg-gradient-to-r ${c.color} rounded-full transition-all`}
                          style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.05]">
                  <Trophy size={12} className="text-warning" />
                  <span className="text-xs text-muted-foreground">
                    {challenges.filter(c => c.completed).length} completed · {challenges.filter(c => c.completed).reduce((s, c) => s + c.xpReward, 0)} XP
                  </span>
                </div>
              </motion.div>
            )}
          </div>
        </div>

        {/* Add to Calendar Modal */}
        <AnimatePresence>
          {trainingAllowed && showAddModal && selectedDate && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setShowAddModal(false)}>
              <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
                className="glass-card w-full max-w-md p-6 rounded-2xl" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-heading font-bold text-lg">Schedule Workout</h3>
                    <p className="text-xs text-muted-foreground">{format(selectedDate, "EEEE, MMMM d, yyyy")}</p>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => setShowAddModal(false)}><X size={18} /></Button>
                </div>

                {plans.length === 0 ? (
                  <div className="text-center py-8">
                    <Dumbbell size={32} className="mx-auto text-muted-foreground/30 mb-3" />
                    <p className="text-sm text-muted-foreground mb-3">No workout plans yet</p>
                    <Button onClick={() => navigate("/workout-planner")}
                      className="gradient-bg text-primary-foreground rounded-xl gap-2">
                      <Plus size={14} /> Create a Plan
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {plans.map(plan => (
                      <button key={plan.id} onClick={() => addEntry(plan.id, plan.name, selectedDate)}
                        className="w-full flex items-center justify-between p-4 rounded-xl bg-secondary/40 hover:bg-secondary/80 transition-colors text-left group">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{plan.name}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                            <span>{plan.exercises?.length || 0} exercises</span>
                            {plan.days?.length ? (
                              <span>· {plan.days.join(", ")}</span>
                            ) : null}
                          </div>
                        </div>
                        <Plus size={18} className="text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                      </button>
                    ))}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {asking && <ProPrompt feature="history" {...OLDER} onClose={() => setAsking(false)} />}
    </AppLayout>
  );
}
