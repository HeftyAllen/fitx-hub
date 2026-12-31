import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useEffect, useMemo, useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import ConfirmDialog from "@/components/ConfirmDialog";
import { motion } from "framer-motion";
import { Plus, Loader2 } from "lucide-react";
import { format, startOfWeek, addDays } from "date-fns";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, doc, onSnapshot, setDoc } from "@/lib/data/firestore";
import { cellKey, changeCell, mealsForDay, PLAN_DAYS as DAYS, PLAN_MEALS as MEALS, weekKey, type GeneratedDay, type PlanMeal as Meal, type WeekCells } from "@/lib/meal-plan";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import SuggestInput, { type Suggestion } from "@/components/member/SuggestInput";
import { searchFoods } from "@/lib/fatsecret";
import { findLocalFoods } from "@/lib/local-foods";
import { suggestOurRecipes } from "@/lib/our-recipes";
import { kcalOf, suggestDishes, suggestFoods } from "@/lib/food-words";
import { findMatches, index } from "@/lib/match";
import { getRecentFoods } from "@/lib/spoonacular";

export default function MealPlanner() {
  const { user } = useAuth();
  const [weekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [plan, setPlan] = useState<WeekCells>({});
  const [generated, setGenerated] = useState<GeneratedDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ day: string; meal: Meal } | null>(null);
  const [title, setTitle] = useState("");
  const [cal, setCal] = useState("");
  const [saving, setSaving] = useState(false);

  const wk = useMemo(() => weekKey(weekStart), [weekStart]);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    const ref = doc(db, "users", user.uid, "mealPlan", wk);
    const unsub = onSnapshot(ref, (snap) => {
      setPlan(snap.exists() ? ((snap.data().cells || {}) as WeekCells) : {});
      setLoading(false);
    }, () => setLoading(false));
    return unsub;
  }, [user, wk]);

  // Meals generated in Nutrition. The planner still works on its own if these can't load.
  useEffect(() => {
    if (!user) return;
    return onSnapshot(collection(db, "users", user.uid, "mealPlanEntries"),
      snap => setGenerated(snap.docs.map(d => d.data() as GeneratedDay)), () => setGenerated([]));
  }, [user]);

  const shown = useMemo(() => Object.fromEntries(DAYS.flatMap((day, i) => mealsForDay(addDays(weekStart, i), plan, generated)
    .map(item => [cellKey(day, item.meal), item]))), [plan, generated, weekStart]);

  const persist = async (next: WeekCells) => {
    if (!user) return;
    // Saved whole: merging would keep meals that were just removed.
    const write = setDoc(doc(db, "users", user.uid, "mealPlan", wk), { cells: next, updatedAt: Date.now() });
    // Offline changes are kept on the device and only settle after reconnecting, so don't wait for them.
    if (navigator.onLine) await write;
    else write.catch(() => toast.error("A meal plan change could not sync. Please check your week."));
  };

  // What a meal could be: things planned, saved or eaten before, then the food list with its calories, then plain dish names.
  const [saved, setSaved] = useState<{ title: string; kcal?: number }[]>([]), [asked, setAsked] = useState("");
  useEffect(() => { if (!user || !editing) return; return onSnapshot(collection(db, "users", user.uid, "savedRecipes"), snap => setSaved(snap.docs.map(item => item.data()).filter(item => item.title).map(item => ({ title: String(item.title), kcal: Math.round(item.nutrition?.nutrients?.find((row: { name?: string }) => row.name === "Calories")?.amount ?? 0) || undefined }))), () => setSaved([])); }, [user, editing]);
  useEffect(() => { const wait = setTimeout(() => setAsked(editing && title.trim().length > 2 ? title.trim() : ""), 400); return () => clearTimeout(wait); }, [title, editing]);
  const { data: foods } = useQuery({ queryKey: ["fs-search", asked], queryFn: () => searchFoods(asked), enabled: !!asked, staleTime: 5 * 60_000, retry: false });
  const mine = useMemo(() => { const seen = new Set<string>(), list = [...Object.values(shown).map(({ cell }) => ({ title: cell.title, kcal: cell.calories, note: "On this week's plan" })), ...saved.map(item => ({ ...item, note: "Saved recipe" })), ...getRecentFoods(user?.uid ?? null, 50).map(food => ({ title: food.name, kcal: food.calories || undefined, note: "You had this before" }))];
    return index(list.filter(item => { const key = item.title.trim().toLowerCase(); return key && !seen.has(key) && !!seen.add(key); }), item => item.title); }, [shown, saved, user]);
  const options = useMemo<Suggestion[]>(() => {
    const typed = title.trim().toLowerCase(), seen = new Set([typed]); if (typed.length < 2) return [];
    const rows = [...findMatches(title, mine, 3), ...suggestOurRecipes(title, 2).map(recipe => ({ title: recipe.title, kcal: recipe.per[0], note: "Kilojoy recipe, 1 serving" })), ...[...findLocalFoods(title, 3), ...(asked.toLowerCase() === typed ? foods ?? [] : [])].slice(0, 4).map(food => ({ title: food.brand_name ? `${food.brand_name} ${food.food_name}` : food.food_name, kcal: kcalOf(food.food_description), note: food.food_description?.split(" - ")[0] })), ...[...suggestDishes(title, 3), ...suggestFoods(title, 3)].map(name => ({ title: name, kcal: undefined, note: undefined }))];
    return rows.filter(row => { const key = row.title.trim().toLowerCase(); return !seen.has(key) && !!seen.add(key); }).slice(0, 6).map(row => ({ id: row.title, label: row.title, note: row.note, end: row.kcal ? `${row.kcal} kcal` : undefined, pick: () => { setTitle(row.title); if (row.kcal) setCal(String(row.kcal)); } }));
  }, [title, mine, foods, asked]);

  const openEditor = (day: string, meal: Meal) => {
    const cell = shown[cellKey(day, meal)]?.cell;
    setTitle(cell?.title ?? "");
    setCal(cell?.calories ? String(cell.calories) : "");
    setEditing({ day, meal });
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const k = cellKey(editing.day, editing.meal);
      const fromNutrition = mealsForDay(addDays(weekStart, DAYS.indexOf(editing.day as typeof DAYS[number])), undefined, generated).some(item => item.meal === editing.meal);
      const next = changeCell(plan, k, title.trim() ? { title: title.trim(), ...(cal ? { calories: Number(cal) } : {}) } : null, fromNutrition);
      await persist(next);
      setPlan(next);
      toast.success("Meal plan updated");
      setEditing(null);
    } catch {
      toast.error("Save failed");
    } finally { setSaving(false); }
  };

  const phone = useMediaQuery("(max-width: 767px)"), [day, setDay] = useState<typeof DAYS[number]>(() => DAYS[(new Date().getDay() + 6) % 7]);
  const [clearing, setClearing] = useState(false);
  const clearWeek = async () => {
    const empty = Object.keys(shown).reduce((cells, key) => changeCell(cells, key, null, true), {} as WeekCells);
    try { await persist(empty); setPlan(empty); toast.success("Week cleared"); }
    catch { toast.error("The week could not be cleared. Please try again."); }
  };

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
        <MemberPageHeader eyebrow="Plan once, eat well all week" title="Your meal planner" description={`Choose meals for the week of ${format(weekStart, "d MMM yyyy")}. Choose one to add or change it. Meals you generate in Nutrition appear here too.`} actions={<button onClick={() => setClearing(true)} disabled={!Object.keys(shown).length} className="member-action secondary">Clear week</button>} />

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="animate-spin text-primary" />
          </div>
        ) : phone ? (
          <div className="space-y-4">
            <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Day">{DAYS.map((d, i) => <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)} className={`relative rounded-2xl py-2.5 text-center transition-colors ${day === d ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}><span className="block text-xs">{d}</span><strong className="block text-base">{format(addDays(weekStart, i), "d")}</strong>{MEALS.some(meal => shown[cellKey(d, meal)]?.cell) && <i aria-hidden="true" className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-current" />}</button>)}</div>
            <ul className="member-card divide-y divide-border">{MEALS.map(meal => { const cell = shown[cellKey(day, meal)]?.cell; return <li key={meal}><button type="button" onClick={() => openEditor(day, meal)} className="flex min-h-[72px] w-full items-center gap-3 px-5 py-3 text-left"><span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{meal}</span><strong className={`block break-words text-base ${cell ? "" : "font-medium text-muted-foreground"}`}>{cell ? cell.title : "Add a meal"}</strong></span>{cell?.calories ? <span className="shrink-0 text-sm text-muted-foreground">{cell.calories} kcal</span> : !cell && <Plus size={18} className="shrink-0 text-primary" />}</button></li>; })}</ul>
          </div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="overflow-x-auto">
            <div className="min-w-[760px] grid grid-cols-8 gap-2">
              <div />
              {DAYS.map((d, i) => (
                <div key={d} className="text-center text-xs font-heading font-bold text-muted-foreground py-2">
                  <div>{d}</div>
                  <div className="text-[11px] font-normal text-muted-foreground/70">{format(addDays(weekStart, i), "d MMM")}</div>
                </div>
              ))}
              {MEALS.map((meal) => (
                <div key={meal} className="contents">
                  <div className="flex items-center text-xs font-bold text-muted-foreground px-1">{meal}</div>
                  {DAYS.map((day) => {
                    const cell = shown[cellKey(day, meal)]?.cell;
                    return (
                      <button key={`${meal}-${day}`} onClick={() => openEditor(day, meal)}
                        className={`glass-card p-2 min-h-[72px] flex flex-col items-start justify-center gap-1 text-xs hover:border-primary/40 transition-colors rounded-xl text-left ${
                          cell ? "border-primary/30 bg-primary/5" : "text-muted-foreground"
                        }`}>
                        {cell ? (
                          <>
                            <span className="font-semibold text-foreground leading-tight line-clamp-2">{cell.title}</span>
                            {cell.calories ? <span className="text-[11px] text-tone-amber font-bold">{cell.calories} cal</span> : null}
                          </>
                        ) : (
                          <span className="flex items-center gap-1 opacity-70"><Plus size={11} /> Add</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>

      <ConfirmDialog open={clearing} onOpenChange={setClearing} danger title="Clear this week?" description="Every meal this week is removed from your planner and calendar." confirm="Clear week" cancel="Keep them" onConfirm={() => void clearWeek()} />
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>{editing?.meal} · {editing?.day}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 block">Meal name</label>
              <SuggestInput inline label="Meal name" value={title} onChange={setTitle} options={options} autoFocus maxLength={120}
                placeholder="e.g. Chicken & rice"
                className="w-full px-3 py-2.5 rounded-xl bg-secondary text-sm focus:outline-none focus:ring-1 focus:ring-primary/50" />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 block">Calories (optional)</label>
              <input aria-label="Calories" value={cal} onChange={e => setCal(e.target.value)} type="number" min={0}
                placeholder="kcal"
                className="w-full px-3 py-2.5 rounded-xl bg-secondary text-sm focus:outline-none focus:ring-1 focus:ring-primary/50" />
            </div>
          </div>
          <div className="flex justify-between gap-2">
            <button onClick={() => { setTitle(""); setCal(""); }} className="px-3 py-2 rounded-lg bg-secondary text-xs text-muted-foreground hover:text-destructive">
              Clear
            </button>
            <div className="flex gap-2">
              <button onClick={() => setEditing(null)} className="px-3 py-2 rounded-lg bg-secondary text-sm">Cancel</button>
              <button onClick={save} disabled={saving}
                className="px-4 py-2 rounded-lg gradient-bg text-primary-foreground text-sm font-bold disabled:opacity-60">
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
