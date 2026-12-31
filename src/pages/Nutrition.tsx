import { logActivity } from "@/lib/activity";
import { useState, useEffect, useRef, useMemo } from "react";
import FeatureGate from "@/components/member/FeatureGate";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import ProPrompt from "@/components/member/ProPrompt";
import { useLocked } from "@/hooks/useLocked";
import { historyFrom, OLDER } from "@/lib/free-limits";
import { type FeatureId } from "@/lib/feature-access";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
    generateMealPlan,
  getRecentFoods, pushRecentFood,
  type RecentFood,
} from "@/lib/spoonacular";
import {
  searchFoods, getFood, measuresOf, scaleServing, type FsSearchHit,
} from "@/lib/fatsecret";
import {
  Search, Plus, Minus, X, Clock, ChevronDown, ChevronUp,   UtensilsCrossed, Loader2,
  Apple, Beef, Wheat, Droplets, CalendarDays, Target,   ChefHat, Zap, ArrowRight,
  ScanBarcode, History, Copy, Sparkles,   AlertCircle, ShoppingCart, Tag,
} from "lucide-react";
import { toast } from "sonner";
import { suggestFoods } from "@/lib/food-words";
import { findLocalFoods } from "@/lib/local-foods";
import { isOurs } from "@/lib/our-recipes";
import DishArt from "@/components/nutrition/DishArt";
import { findMatches, index } from "@/lib/match";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import {
  doc, setDoc, getDoc, collection, getDocs, addDoc, deleteDoc, Timestamp, onSnapshot,
} from "@/lib/data/firestore";
import { format, subDays, addDays, startOfWeek } from "date-fns";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { computeTargets, distributeMealTargets } from "@/lib/nutrition";
import { toDayLog } from "@/lib/food-log";
import { countOf, plural } from "@/lib/units";
import { useUnits } from "@/hooks/useUnits";
import { weekKey, type WeekCells } from "@/lib/meal-plan";
import { Link, useSearchParams } from "react-router-dom";
import ProductScan from "@/components/nutrition/ProductScan";
import RecipeFinder, { RecipeDetail } from "@/components/nutrition/RecipeFinder";
import { logRecipe, type LoggedFood } from "@/lib/diary";

/* ────────────────── CONSTANTS ────────────────── */
const TABS = ["Diary", "Recipes", "Meal Plan", "Barcode Scan"] as const;
type Tab = typeof TABS[number];

// Meal target is computed dynamically from the user's calorie goal.
const MEALS = [
  { id: "breakfast", label: "Breakfast", icon: "☀️", color: "hsl(var(--tone-amber))" },
  { id: "lunch",     label: "Lunch",     icon: "🥗", color: "hsl(var(--tone-mint))" },
  { id: "dinner",    label: "Dinner",    icon: "🍽️", color: "hsl(var(--tone-violet))" },
  { id: "snacks",    label: "Snacks",    icon: "🍎", color: "hsl(var(--tone-cyan))" },
];

const DIETS = [
  { value: "",            label: "All" },
  { value: "vegetarian",  label: "Vegetarian" },
  { value: "vegan",       label: "Vegan" },
  { value: "dairy free",  label: "Dairy-Free" },
  { value: "ketogenic",   label: "Keto" },
  { value: "paleo",       label: "Paleo" },
  { value: "gluten free", label: "Gluten-Free" },
  { value: "whole30",     label: "Whole30" },
  { value: "pescetarian", label: "Pescetarian" },
  { value: "primal",      label: "Primal" },
];

const DEFAULT_MACRO_GOALS = { calories: 2200, protein: 150, carbs: 250, fat: 70, fiber: 30 };
// Mutable per-user goals — overwritten by Nutrition() from the user's profile on mount.
let MACRO_GOALS = { ...DEFAULT_MACRO_GOALS };
const WATER_GOAL  = 8;


/* ────────────────── SHARED TYPES ────────────────── */
interface DayLog {
  date: string;                    // yyyy-MM-dd
  foods: LoggedFood[];
  water: number;                   // glasses
}

/* ────────────────── HELPERS ────────────────── */

function MacroBar({ label, value, max, color, icon: Icon }: {
  label: string; value: number; max: number; color: string; icon?: any;
}) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
          {Icon && <Icon size={10} style={{ color }} />}
          {label}
        </div>
        <span className="font-bold tabular-nums text-[11px]">
          <span style={{ color }}>{value}</span>
          <span className="text-muted-foreground font-normal"> / {max}g</span>
        </span>
      </div>
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
        <motion.div className="h-full rounded-full" style={{ backgroundColor: color }}
          initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7, ease: "easeOut" }} />
      </div>
    </div>
  );
}

function CalorieRing({ consumed, goal }: { consumed: number; goal: number }) {
  const pct = Math.min(consumed / goal, 1);
  const r = 48; const circ = 2 * Math.PI * r;
  const offset = circ - pct * circ;
  return (
    <div className="relative w-32 h-32 flex items-center justify-center flex-shrink-0 mx-auto">
      <svg width="128" height="128" viewBox="0 0 128 128" className="-rotate-90 absolute inset-0">
        <circle cx="64" cy="64" r={r} fill="none" stroke="hsl(var(--secondary))" strokeWidth="8" />
        <circle cx="64" cy="64" r={r} fill="none" stroke="url(#cGrad)" strokeWidth="8"
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.9s ease" }} />
        <defs>
          <linearGradient id="cGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor="hsl(var(--primary))" />
            <stop offset="100%" stopColor="hsl(var(--accent))" />
          </linearGradient>
        </defs>
      </svg>
      <div className="text-center z-10">
        <p className="text-2xl font-black leading-none">{consumed}</p>
        <p className="text-[11px] text-muted-foreground font-medium mt-0.5">of {goal}</p>
        <p className="text-[11px] text-muted-foreground">cal</p>
      </div>
    </div>
  );
}

/* ────────────────── RECIPE CARD ────────────────── */
/* ────────────────── FATSECRET PORTION EDITOR ────────────────── */
function FsPortionEditor({ hit, mealId, uid, onCancel, onConfirm }: {
  hit: FsSearchHit; mealId: string; uid: string | null;
  onCancel: () => void; onConfirm: (food: LoggedFood) => void;
}) {
  const units = useUnits();
  const { data: food, isLoading, error } = useQuery({ queryKey: ["fs-food", hit.food_id], queryFn: () => getFood(hit.food_id), staleTime: 24 * 60 * 60 * 1000, retry: 1 });
  const measures = useMemo(() => measuresOf(food?.servings ?? [], units), [food, units]), [at, setAt] = useState(0), [typed, setTyped] = useState<string | null>(null), measure = measures[at];
  const amount = typed ?? String(measure?.start ?? 1), quantity = Math.max(0, parseFloat(amount.replace(",", ".")) || 0), macros = measure ? scaleServing(measure.serving, quantity) : { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const nudge = (way: 1 | -1) => setTyped(String(Math.max(measure.step, Math.round((quantity + way * measure.step) * 100) / 100)));
  const confirm = () => {
    if (!measure || !food || !(quantity > 0)) return;
    const logged: LoggedFood = { id: `${food.food_id}_${measure.serving.serving_id}`, name: food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name, meal: mealId, amount: quantity, unit: measure.serving.serving_description === "grams" ? "g" : measure.serving.serving_description, calories: macros.calories, protein: macros.protein, carbs: macros.carbs, fat: macros.fat };
    onConfirm(logged); pushRecentFood(uid, { ...logged });
  };
  const round = "grid h-12 w-12 shrink-0 place-items-center rounded-full bg-secondary hover:bg-secondary/70";
  return <div className="space-y-5 border-t border-border p-5">
    <div><p className="text-lg font-bold capitalize leading-snug">{hit.food_name}</p>{hit.brand_name && <p className="text-sm text-muted-foreground">{hit.brand_name}</p>}</div>
    {isLoading ? <div role="status" aria-label="Loading this food" className="flex items-center justify-center py-10"><Loader2 size={20} className="animate-spin text-primary" /></div>
      : error || !measure ? <p role="alert" className="text-sm text-destructive">This food didn't load. Go back and try another one.</p>
      : <>
        <div className="flex items-center justify-between gap-3"><button type="button" aria-label="Less" className={round} onClick={() => nudge(-1)}><Minus size={19} /></button>
          <input aria-label="How much" inputMode="decimal" value={amount} onChange={event => setTyped(event.target.value.replace(/[^\d.,]/g, "").slice(0, 6))} onFocus={event => event.target.select()} onBlur={() => { if (!(quantity > 0)) setTyped(null); }} className="w-full min-w-0 bg-transparent text-center text-5xl font-extrabold tracking-tight tabular-nums focus:outline-none" />
          <button type="button" aria-label="More" className={round} onClick={() => nudge(1)}><Plus size={19} /></button></div>
        <label className="relative block"><span className="sr-only">Measured in</span><select value={at} onChange={event => { setAt(Number(event.target.value)); setTyped(null); }} className="h-12 w-full appearance-none truncate rounded-xl bg-secondary pl-4 pr-11 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/50">{measures.map((item, i) => <option key={item.serving.serving_id} value={i}>{item.serving.serving_description}</option>)}</select><ChevronDown size={18} className="pointer-events-none absolute right-4 top-[15px]" aria-hidden="true" /></label>
        <dl className="grid grid-cols-4 gap-2 text-center">{([["Calories", macros.calories, "--primary-ink", ""], ["Protein", macros.protein, "--tone-cyan", " g"], ["Carbs", macros.carbs, "--tone-amber", " g"], ["Fat", macros.fat, "--tone-violet", " g"]] as const).map(([label, value, tone, unit]) => <div key={label} className="flex min-w-0 flex-col-reverse"><dt className="text-[13px] text-muted-foreground">{label}</dt><dd className="text-lg font-bold tabular-nums" style={{ color: `hsl(var(${tone}))` }}>{value}{unit}</dd></div>)}</dl>
        {food?.note && <p className="text-[13px] text-muted-foreground">{food.note}</p>}</>}
    <div className="flex gap-2"><button type="button" onClick={onCancel} className="member-action secondary">Back</button><button type="button" onClick={confirm} disabled={!measure || !(quantity > 0)} className="member-action large min-w-0 flex-1 disabled:opacity-50"><Plus size={17} />Add {macros.calories} kcal</button></div>
  </div>;
}

/* ────────────────── FOOD SEARCH PANEL (FatSecret) ────────────────── */
/** For home cooking and brands no database knows. Only a name and calories are needed. */
function OwnFood({ name: first, mealId, onBack, onAdd }: { name: string; mealId: string; onBack: () => void; onAdd: (food: LoggedFood) => void }) {
  const [form, setForm] = useState({ name: first, calories: "", protein: "", carbs: "", fat: "" }), [error, setError] = useState("");
  const submit = (event: React.FormEvent) => {
    event.preventDefault(); event.stopPropagation();
    const read = (text: string) => { const value = Number(text.replace(",", ".") || 0); return Number.isFinite(value) && value >= 0 ? value : NaN; }, [calories, protein, carbs, fat] = [form.calories, form.protein, form.carbs, form.fat].map(read);
    if (!form.name.trim() || !form.calories.trim() || [calories, protein, carbs, fat].some(Number.isNaN) || calories > 5000 || Math.max(protein, carbs, fat) > 1000) { setError("Give it a name and its calories. Check that the numbers look right."); return; }
    onAdd({ id: `own_${Date.now()}`, name: form.name.trim().slice(0, 120), meal: mealId, calories: Math.round(calories), protein, carbs, fat, amount: 1, unit: "portion" });
  };
  const box = "w-full rounded-xl border border-border bg-secondary px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";
  return <form onSubmit={submit} className="space-y-4 border-t border-border p-5">
    <label className="block space-y-1.5 text-sm font-medium">Food name<input autoFocus className={box} value={form.name} maxLength={120} onChange={event => setForm(value => ({ ...value, name: event.target.value }))} /></label>
    <div className="grid grid-cols-4 gap-2">{([["calories", "Calories"], ["protein", "Protein g"], ["carbs", "Carbs g"], ["fat", "Fat g"]] as const).map(([key, label]) => <label key={key} className="space-y-1.5 text-xs font-medium">{label}<input className={box} inputMode="decimal" value={form[key]} onChange={event => setForm(value => ({ ...value, [key]: event.target.value }))} /></label>)}</div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><button type="button" onClick={onBack} className="member-action secondary">Back</button><button type="submit" className="member-action flex-1">Add food</button></div>
  </form>;
}

function FoodSearchPanel({ meal, mealId, uid, onClose, onAdd }: {
  meal: string; mealId: string; uid: string | null; onClose: () => void; onAdd: (item: LoggedFood) => void;
}) {
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [pending, setPending] = useState<FsSearchHit | null>(null);
  const [own, setOwn] = useState(false), canScan = useFeatureAccess().getAccess("barcode").state === "allowed";
  const inputRef = useRef<HTMLInputElement>(null);
  const recent = useMemo(() => getRecentFoods(uid, 8), [uid]);

  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 50); }, []);
  // Foods the app knows itself. With those on screen, the food service (which has a daily limit) waits for a longer pause.
  const local = useMemo(() => findLocalFoods(query), [query]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim().length >= 3 ? query.trim() : ""), local.length ? 700 : 350);
    return () => clearTimeout(t);
  }, [query, local.length]);

  // Endings for what is being typed, and foods this member had before. Both come from the device, so they are instant.
  const typed = query.trim(), endings = useMemo(() => suggestFoods(typed, 5).filter(food => food.toLowerCase() !== typed.toLowerCase()), [typed]);
  const had = useMemo(() => typed ? findMatches(typed, index(getRecentFoods(uid, 50), food => food.name), 3) : [], [typed, uid]);

  // Full search.
  const { data: hits, isLoading, error } = useQuery({
    queryKey: ["fs-search", debouncedQ],
    queryFn: () => searchFoods(debouncedQ),
    enabled: debouncedQ.length >= 3,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // Half a word or a spelling slip finds nothing by itself, so look for what it was most likely going to be.
  const guess = hits?.length === 0 && !local.length && debouncedQ === typed ? endings[0] : undefined;
  const { data: guessed, isLoading: guessing } = useQuery({ queryKey: ["fs-search", guess], queryFn: () => searchFoods(guess!), enabled: !!guess, staleTime: 5 * 60_000, retry: 1 });
  const others = hits?.length ? hits : guess ? guessed : hits, known = new Set(local.map(item => item.food_name.toLowerCase()));
  const found = local.length ? [...local, ...(debouncedQ === typed ? others ?? [] : []).filter(item => item.brand_name || !known.has(item.food_name.toLowerCase()))] : others;

  const addRecent = (r: RecentFood) => {
    onAdd({
      id: String(r.id), name: r.name, meal: mealId, image: r.image,
      calories: r.calories || 0, protein: r.protein || 0,
      carbs: r.carbs || 0, fat: r.fat || 0,
      amount: r.amount, unit: r.unit,
    });
    pushRecentFood(uid, r);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="member-shell !min-h-0 max-w-xl gap-0 overflow-hidden rounded-3xl p-0 max-sm:top-3 max-sm:translate-y-0">
        <DialogHeader className="px-5 pt-5 pb-3 text-left">
          <DialogTitle className="text-xl">Add food to {meal}</DialogTitle>
          <DialogDescription>
            Search for a food, or add your own.
          </DialogDescription>
        </DialogHeader>

        {!pending && !own && <div className="px-5 pb-3">
          <div className="relative">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input ref={inputRef} type="text" aria-label="Search foods" autoComplete="off" enterKeyHint="search"
              placeholder="Banana, chicken breast, pap…" value={query}
              onChange={e => setQuery(e.target.value)}
              className="h-12 w-full rounded-xl bg-secondary pl-10 pr-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50" />
          </div>
          {endings.length > 0 && (
            <div role="group" aria-label="Suggestions" className="scrollbar-hide -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
              {endings.map(food => <button key={food} type="button" onClick={() => { setQuery(food); setDebouncedQ(food); inputRef.current?.focus(); }}
                className="min-h-11 shrink-0 rounded-full bg-secondary px-4 text-sm font-medium hover:bg-secondary/70">{food}</button>)}
            </div>
          )}
        </div>}

        {pending ? (
          <FsPortionEditor
            hit={pending}
            mealId={mealId}
            uid={uid}
            onCancel={() => setPending(null)}
            onConfirm={(food) => { onAdd(food); setPending(null); onClose(); }}
          />
        ) : own ? (
          <OwnFood name={query} mealId={mealId} onBack={() => setOwn(false)} onAdd={food => { onAdd(food); onClose(); }} />
        ) : (<>
          <div className="max-h-[52dvh] overflow-y-auto border-t border-border">
            {(typed ? had : recent).length > 0 && (
              <div className="p-2">
                <p className="px-2 py-1.5 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                  <History size={14} /> {typed ? "You had this before" : "Recent foods"}
                </p>
                {(typed ? had : recent).map(r => (
                  <button key={r.id} onClick={() => addRecent(r)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-secondary/60 transition-colors text-left rounded-xl">
                    <div className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {r.image ? <img src={r.image} alt="" className="w-full h-full object-cover" /> : <Apple size={12} className="text-muted-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-semibold capitalize truncate">{r.name}</p>
                      {r.calories ? <p className="text-[13px] text-muted-foreground">{r.calories} cal · used {r.uses}×</p> : null}
                    </div>
                    <Plus size={17} className="text-primary flex-shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {!typed && recent.length === 0 && (
              <div className="py-10 text-center text-muted-foreground text-sm">
                Try "banana", "chicken breast" or a brand name.
              </div>
            )}

            {!local.length && (isLoading || (guess && guessing)) && (
              <div className="flex items-center justify-center py-6"><Loader2 size={18} className="animate-spin text-primary" /></div>
            )}

            {error && !local.length && (
              <div className="px-4 py-6 text-center">
                <AlertCircle size={20} className="mx-auto text-destructive mb-2" />
                <p className="text-sm font-bold text-destructive">Food search failed</p>
                <p className="text-sm text-muted-foreground mt-1">Check your connection, or add the food yourself below.</p>
              </div>
            )}

            {!!guess && !!guessed?.length && <p className="px-4 pb-1 pt-3 text-sm text-muted-foreground">Showing “{guess}”</p>}
            {found?.map((item) => (
              <button key={item.food_id} onClick={() => setPending(item)}
                className="w-full flex items-start gap-3 px-4 py-3 hover:bg-secondary/60 transition-colors text-left border-b border-border/40 last:border-0">
                <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
                  {item.food_type === "Brand" ? <Tag size={14} className="text-primary" /> : <Apple size={14} className="text-muted-foreground" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] font-semibold capitalize">{item.food_name}</span>
                    {item.brand_name && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold">{item.brand_name}</span>
                    )}
                  </div>
                  {item.food_description && (
                    <p className="text-[13px] text-muted-foreground mt-0.5 line-clamp-1">{item.food_description}</p>
                  )}
                </div>
                <ArrowRight size={12} className="text-primary flex-shrink-0 mt-2" />
              </button>
            ))}

            {debouncedQ && !isLoading && !guessing && !error && found?.length === 0 && (
              <div className="py-8 text-center text-muted-foreground text-sm">Nothing found for “{debouncedQ}”. Add it yourself below.</div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
            <button type="button" onClick={() => setOwn(true)} className="member-action secondary flex-1"><Plus size={15} />Add my own food</button>
            {canScan && <Link to="/nutrition?tab=barcode-scan" onClick={onClose} className="member-action secondary flex-1"><ScanBarcode size={15} />Scan a pack</Link>}
          </div></>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** How much of it, the way it was typed in: "150 g", or "1.5 × 1 cup". One plain portion goes without saying. */
function amountOf({ amount, unit }: LoggedFood) {
  if (!amount || !unit) return ""; if (/^(g|ml|kg|l)$/i.test(unit)) return `${amount} ${unit}`;
  return amount === 1 ? /^(portion|serving|servings)$/i.test(unit) ? "" : unit : `${amount} × ${unit}`;
}

/* ────────────────── MEAL ROW ────────────────── */
function MealRow({ meal, target, items, onAdd, onRemove }: {
  meal: typeof MEALS[number];
  target: number;
  items: LoggedFood[];
  onAdd: (mealId: string) => void;
  onRemove: (foodId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const totalCals = items.reduce((s, i) => s + (i.calories || 0), 0);
  const pct = target > 0 ? Math.min((totalCals / target) * 100, 100) : 0;

  return (
    <div className="glass-card overflow-hidden">
      {/* Header row */}
      <button onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-base flex-shrink-0"
          style={{ background: `color-mix(in srgb, ${meal.color} 13%, transparent)` }}>
          {meal.icon}
        </div>
        <div className="flex-1 text-left min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-sm">{meal.label}</span>
            <div className="flex items-center gap-2 text-xs">
              <span className="hidden whitespace-nowrap text-muted-foreground min-[370px]:inline">target {target} cal</span>
              <span className="whitespace-nowrap px-2 py-0.5 rounded-full font-bold tabular-nums"
                style={{ background: `color-mix(in srgb, ${meal.color} 13%, transparent)`, color: meal.color }}>
                {totalCals} / {target}
              </span>
            </div>
          </div>
          <div className="mt-1.5 h-1 bg-secondary rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all" style={{ background: meal.color, width: `${pct}%` }} />
          </div>
        </div>
        {open ? <ChevronUp size={15} className="text-muted-foreground flex-shrink-0" /> : <ChevronDown size={15} className="text-muted-foreground flex-shrink-0" />}
      </button>


      {/* Items */}
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }}
            className="overflow-hidden">
            <div className="px-4 pb-4 space-y-1.5">
              {items.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">Nothing logged yet</p>
              ) : (
                items.map((item) => (
                  <div key={item.id} className="group flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2.5 rounded-xl bg-secondary/40 text-xs hover:bg-secondary/60 transition-colors">
                    <div className="flex items-center gap-2 min-w-0 basis-full sm:basis-0 sm:flex-1">
                      {item.image && <img src={item.image} alt="" className="w-6 h-6 rounded-md object-cover flex-shrink-0" />}
                      <span className="min-w-0 break-words text-sm font-medium first-letter:uppercase">{item.name}{amountOf(item) && <span className="ml-2 font-normal text-muted-foreground">{amountOf(item)}</span>}</span>
                    </div>
                    <div className="flex w-full items-center gap-1.5 whitespace-nowrap text-muted-foreground sm:w-auto sm:gap-2">
                      {item.protein > 0 && <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold">{Math.round(item.protein)}g P</span>}
                      {item.carbs   > 0 && <span className="px-1.5 py-0.5 rounded bg-tone-amber/10 text-tone-amber font-bold">{Math.round(item.carbs)}g C</span>}
                      {item.fat     > 0 && <span className="px-1.5 py-0.5 rounded bg-tone-violet/10 text-tone-violet font-bold">{Math.round(item.fat)}g F</span>}
                      <span className="ml-auto font-bold text-foreground tabular-nums sm:ml-0">{Math.round(item.calories)} cal</span>
                      <button aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)} className="hover-tool p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-all">
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
              <button onClick={() => onAdd(meal.id)}
                className="flex items-center gap-2 text-xs font-semibold text-primary hover:text-primary/80 transition-colors mt-2 min-h-10">
                <Plus size={14} /> Add food to {meal.label}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ────────────────── DIARY TAB ────────────────── */
function DiaryTab() {
  const { user, userProfile } = useAuth();
  const uid = user?.uid ?? null;
  const [date, setDate] = useState(new Date());
  const limited = useLocked("history"), [asking, setAsking] = useState(false);
  const dateStr = format(date, "yyyy-MM-dd");

  const [dayLog, setDayLog] = useState<DayLog>({ date: dateStr, foods: [], water: 0 });
  const [activeFoodSearch, setActiveFoodSearch] = useState<string | null>(null);
  // The Log button asks for the food search straight away, on the meal that fits the time of day.
  const [params, setParams] = useSearchParams(), adding = params.has("add");
  useEffect(() => {
    if (!adding) return; const hour = new Date().getHours();
    setDate(new Date()); setActiveFoodSearch(hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 18 ? "snacks" : "dinner"); setParams({}, { replace: true });
  }, [adding, setParams]);
  const [loading, setLoading] = useState(true);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [diarySaved, setDiarySaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  /* Load from Firestore for the selected date */
  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    setLoading(true);
    setDiarySaved(false); setSaveError("");
    return onSnapshot(doc(db, "users", uid, "foodLogs", dateStr), { includeMetadataChanges: true }, snap => {
      if (snap.metadata.fromCache && !snap.exists() && navigator.onLine) return;
      if (snap.exists()) {
        setDayLog(toDayLog<LoggedFood>(dateStr, snap.data()));
      } else {
        setDayLog({ date: dateStr, foods: [], water: 0 });
      }
      setLoading(false);
    }, () => setLoading(false));
  }, [uid, dateStr]);

  /* Keep save acknowledgement visible before a reload or leaving the app. */
  const persist = async (next: Partial<DayLog>): Promise<boolean> => {
    if (!uid) return false;
    setPendingSaves(count => count + 1); setDiarySaved(false); setSaveError("");
    try { await setDoc(doc(db, "users", uid, "foodLogs", dateStr), next, { merge: true }); setDiarySaved(true); return true; }
    catch { setSaveError("Diary changes could not save. Please retry."); toast.error("Diary changes could not save. Please retry."); return false; }
    finally { setPendingSaves(count => Math.max(0, count - 1)); }
  };

  const totals = useMemo(() => {
    const t = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    dayLog.foods.forEach(i => {
      t.calories += i.calories || 0;
      t.protein  += i.protein  || 0;
      t.carbs    += i.carbs    || 0;
      t.fat      += i.fat      || 0;
    });
    return t;
  }, [dayLog]);

  const mealTargets = useMemo(
    () => distributeMealTargets(MACRO_GOALS.calories, (userProfile as any)?.mealSplit),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [MACRO_GOALS.calories, (userProfile as any)?.mealSplit]
  );

  const itemsByMeal = (mealId: string) => dayLog.foods.filter(f => f.meal === mealId);


  const addFood = (item: LoggedFood) => {
    const next: DayLog = { ...dayLog, foods: [...dayLog.foods, { ...item, id: `${item.id}_${Date.now()}` }] };
    setDayLog(next); void persist(next).then(saved => saved && logActivity("meal.log"));
    toast.success(`${item.name} added`);
  };

  const removeFood = (foodId: string) => {
    const next: DayLog = { ...dayLog, foods: dayLog.foods.filter(f => f.id !== foodId) };
    setDayLog(next); persist(next);
  };

  const setWater = (n: number) => {
    if (loading) return;
    const next = { ...dayLog, water: n };
    setDayLog(next); persist({ date: dateStr, water: n });
  };

  const copyYesterday = async () => {
    if (!uid) return;
    const yKey = format(subDays(date, 1), "yyyy-MM-dd");
    const snap = await getDoc(doc(db, "users", uid, "foodLogs", yKey));
    if (!snap.exists()) {
      toast.error("Nothing logged yesterday");
      return;
    }
    const yLog = snap.data() as DayLog;
    if (!yLog.foods?.length) { toast.error("Nothing logged yesterday"); return; }
    const cloned = yLog.foods.map(f => ({ ...f, id: `${f.id}_${Date.now()}_${Math.random().toString(36).slice(2,5)}` }));
    const next: DayLog = { ...dayLog, foods: [...dayLog.foods, ...cloned] };
    setDayLog(next); void persist(next).then(saved => saved && logActivity("meal.log"));
    toast.success(`Copied ${countOf(cloned.length, "item")} from yesterday`);
  };

  // FoodSearchPanel is a Dialog and manages its own close via onOpenChange.
  // No document-level handler here — it would fire on clicks inside the
  // portalled dialog and unmount the editor mid-interaction.

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">

      {asking && <ProPrompt feature="history" {...OLDER} onClose={() => setAsking(false)} />}
      {/* Left column: diary */}
      <div className="space-y-4 min-w-0">
        {/* Day header */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button aria-label="The day before" onClick={() => { const back = subDays(date, 1); if (limited && back.getTime() < historyFrom()) setAsking(true); else setDate(back); }}
              className="w-8 h-8 rounded-lg bg-secondary hover:bg-secondary/70 flex items-center justify-center text-muted-foreground transition-colors">‹</button>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-secondary text-sm font-bold">
              <CalendarDays size={14} className="text-primary" />
              {format(date, "EEEE, d MMM")}
            </div>
            <button aria-label="The day after" onClick={() => setDate(addDays(date, 1))}
              className="w-8 h-8 rounded-lg bg-secondary hover:bg-secondary/70 flex items-center justify-center text-muted-foreground transition-colors">›</button>
            {format(date, "yyyy-MM-dd") !== format(new Date(), "yyyy-MM-dd") && (
              <button onClick={() => setDate(new Date())}
                className="text-xs text-primary font-semibold hover:underline">today</button>
            )}
          </div>
          <button onClick={copyYesterday}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 hover:bg-primary/20 text-xs font-bold text-primary transition-colors">
            <Copy size={12} /> Copy yesterday
          </button>
        </div>

        {/* Meal rows */}
        <div ref={ref} className="space-y-3" data-keep-search-open>
          {MEALS.map(meal => (
            <div key={meal.id} className="relative">
              <MealRow meal={meal} target={mealTargets[meal.id as keyof typeof mealTargets]} items={itemsByMeal(meal.id)}
                onAdd={id => setActiveFoodSearch(activeFoodSearch === id ? null : id)}
                onRemove={removeFood} />
              <AnimatePresence>
                {activeFoodSearch === meal.id && (
                  <FoodSearchPanel meal={meal.label} mealId={meal.id} uid={uid}
                    onClose={() => setActiveFoodSearch(null)}
                    onAdd={addFood} />
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      {/* Right column: macros + insights */}
      <div className="space-y-4 lg:sticky lg:top-20" data-keep-search-open>
        <div className="glass-card p-5">
          <CalorieRing consumed={totals.calories} goal={MACRO_GOALS.calories} />
          <div className="space-y-2 mt-4">
            <MacroBar label="Protein" value={totals.protein} max={MACRO_GOALS.protein} color="hsl(var(--primary-ink))" icon={Beef} />
            <MacroBar label="Carbs"   value={totals.carbs}   max={MACRO_GOALS.carbs}   color="hsl(var(--tone-amber))" icon={Wheat} />
            <MacroBar label="Fat"     value={totals.fat}     max={MACRO_GOALS.fat}     color="hsl(var(--tone-violet))" icon={Droplets} />
            <MacroBar label="Fiber"   value={totals.fiber}   max={MACRO_GOALS.fiber}   color="hsl(var(--tone-mint))" />
          </div>
        </div>

        {/* Hydration — animated wave glasses */}
        <div className="glass-card p-4 space-y-3 overflow-hidden">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Droplets size={12} className="text-accent" /> Hydration
            </p>
            <motion.span
              key={dayLog.water}
              initial={{ scale: 1.3, color: "hsl(var(--tone-cyan))" }}
              animate={{ scale: 1, color: "hsl(var(--tone-cyan))" }}
              transition={{ type: "spring", stiffness: 400, damping: 18 }}
              className="text-xs font-bold tabular-nums">
              {dayLog.water} / {WATER_GOAL} glasses
            </motion.span>
          </div>
          <div className="grid grid-cols-8 gap-1.5">
            {Array.from({ length: WATER_GOAL }).map((_, i) => {
              const filled = i < dayLog.water;
              return (
                <motion.button
                  key={i}
                  aria-label={`Log ${i + 1} glasses of water`}
                  aria-pressed={filled}
                  disabled={loading}
                  onClick={() => setWater(i + 1 === dayLog.water ? i : i + 1)}
                  whileTap={{ scale: 0.85 }}
                  whileHover={{ scale: 1.06 }}
                  className="relative h-12 rounded-xl overflow-hidden border bg-secondary/40 border-border/40 group"
                  style={filled ? { borderColor: "hsl(var(--tone-cyan) / .5)" } : undefined}>
                  {/* Wave fill */}
                  <motion.div
                    initial={false}
                    animate={{ y: filled ? "0%" : "100%" }}
                    transition={{ type: "spring", stiffness: 120, damping: 18, delay: filled ? i * 0.04 : 0 }}
                    className="absolute inset-x-0 bottom-0 h-full"
                    style={{
                      background: "linear-gradient(180deg, hsl(var(--tone-cyan) / .85) 0%, hsl(var(--tone-cyan)) 100%)",
                    }}>
                    {/* Animated wave crest */}
                    <motion.div
                      animate={{ x: ["-10%", "10%", "-10%"] }}
                      transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
                      className="absolute -top-1 inset-x-0 h-2 opacity-60"
                      style={{
                        background: "radial-gradient(ellipse at 50% 100%, rgba(255,255,255,0.5) 0%, transparent 70%)",
                      }} />
                  </motion.div>
                  <Droplets
                    size={13}
                    className={`absolute inset-0 m-auto transition-colors ${filled ? "text-white drop-shadow" : "text-muted-foreground/40"}`}
                  />
                </motion.button>
              );
            })}
          </div>
          <div className="flex gap-1.5">
            <button aria-label="Remove a glass of water" disabled={loading} onClick={() => setWater(Math.max(0, dayLog.water - 1))}
              className="flex-1 py-1.5 rounded-lg bg-secondary text-xs font-bold text-muted-foreground hover:text-foreground">−</button>
            <button aria-label="Add a glass of water" disabled={loading} onClick={() => setWater(Math.min(WATER_GOAL, dayLog.water + 1))}
              className="flex-1 py-1.5 rounded-lg bg-accent/20 text-xs font-bold text-accent hover:bg-accent/30">+ Glass</button>
          </div>
          <p role="status" className={`text-[11px] mt-3 ${saveError ? "text-destructive" : "text-muted-foreground"}`}>{saveError || (pendingSaves ? "Saving diary… Keep this tab open until saving finishes." : diarySaved ? "Diary saved" : loading ? "Loading your diary…" : "Ready to log your day")}</p>
        </div>


        {/* AI insight (zero API) */}
        <div className="glass-card p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles size={13} className="text-tone-amber" />
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Today's Insight</p>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {totals.calories === 0
              ? "Log your first meal to get personalised feedback on what your body needs today."
              : totals.protein < MACRO_GOALS.protein * 0.5
              ? `You're at ${totals.protein}g protein — try to add a lean meat or shake to hit ${MACRO_GOALS.protein}g.`
              : totals.calories < MACRO_GOALS.calories * 0.4 && new Date().getHours() > 14
              ? `You're under-eating today — only ${totals.calories} cal logged. Add a proper meal soon.`
              : totals.carbs > MACRO_GOALS.carbs * 1.1
              ? `Carbs are ${Math.round((totals.carbs / MACRO_GOALS.carbs) * 100)}% of goal — consider swapping a snack for protein.`
              : `Solid balance so far — ${MACRO_GOALS.calories - totals.calories} cal left to hit your target.`}
          </p>
        </div>

        <AdjustGoalsButton />
      </div>
    </div>
  );
}

/* ────────────────── ADJUST GOALS DIALOG ────────────────── */
function AdjustGoalsButton() {
  const { user, userProfile, refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState({
    calorieTarget: MACRO_GOALS.calories,
    protein: MACRO_GOALS.protein,
    carbs: MACRO_GOALS.carbs,
    fat: MACRO_GOALS.fat,
    fiber: MACRO_GOALS.fiber,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVals({
      calorieTarget: MACRO_GOALS.calories,
      protein: MACRO_GOALS.protein,
      carbs: MACRO_GOALS.carbs,
      fat: MACRO_GOALS.fat,
      fiber: MACRO_GOALS.fiber,
    });
  }, [open]);

  const reset = () => {
    const t = computeTargets((userProfile as any) || {});
    setVals({
      calorieTarget: t.calorieTarget, protein: t.protein,
      carbs: t.carbs, fat: t.fat, fiber: t.fiber,
    });
    toast.success("Reset to recommended targets");
  };

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(doc(db, "users", user.uid, "profile", "data"), vals, { merge: true });
      MACRO_GOALS = { calories: vals.calorieTarget, protein: vals.protein, carbs: vals.carbs, fat: vals.fat, fiber: vals.fiber };
      await refreshProfile();
      toast.success("Goals updated");
      setOpen(false);
    } catch {
      toast.error("Failed to save");
    } finally { setSaving(false); }
  };

  const fields: { key: keyof typeof vals; label: string; unit: string }[] = [
    { key: "calorieTarget", label: "Daily Calories", unit: "cal" },
    { key: "protein", label: "Protein", unit: "g" },
    { key: "carbs",   label: "Carbs",   unit: "g" },
    { key: "fat",     label: "Fat",     unit: "g" },
    { key: "fiber",   label: "Fiber",   unit: "g" },
  ];

  return (
    <>
      <button onClick={() => setOpen(true)}
        className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-secondary/50 border border-border hover:border-primary/30 transition-all text-sm font-semibold group">
        <div className="flex items-center gap-2">
          <Target size={15} className="text-primary" />
          Adjust Nutrition Goals
        </div>
        <ArrowRight size={14} className="text-muted-foreground group-hover:translate-x-1 transition-transform" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="member-shell !min-h-0 max-w-md rounded-3xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-xl">Adjust Nutrition Goals</DialogTitle>
            <DialogDescription>Override the targets calculated from onboarding.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {fields.map(f => (
              <div key={f.key} className="flex items-center gap-3">
                <label htmlFor={`goal-${f.key}`} className="text-[15px] font-medium flex-1">{f.label}</label>
                <input id={`goal-${f.key}`} type="number" min={0} value={vals[f.key]}
                  onChange={e => setVals(v => ({ ...v, [f.key]: Number(e.target.value) }))}
                  className="h-11 w-24 px-3 rounded-xl bg-secondary text-base text-right focus:outline-none focus:ring-2 focus:ring-primary/50" />
                <span className="text-sm text-muted-foreground w-8">{f.unit}</span>
              </div>
            ))}
          </div>
          <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
            <button type="button" onClick={reset} className="min-h-11 text-sm font-semibold text-muted-foreground hover:text-foreground">
              Reset to recommended
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="member-action secondary">Cancel</button>
              <button type="button" onClick={save} disabled={saving} className="member-action disabled:opacity-60">
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ────────────────── RECIPES TAB ────────────────── */
const PLAN_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

function MealPlanTab({ onLog }: { onLog: (recipe: any, meal: string) => Promise<boolean> }) {
  const [opened, setOpened] = useState<any | null>(null);
  const { user, userProfile } = useAuth();
  const uid = user?.uid ?? null;
  const targets = useMemo(() => { const own = computeTargets((userProfile as any) || {}); return { ...own, calorieTarget: Number((userProfile as any)?.calorieTarget) || own.calorieTarget }; }, [userProfile]);
  const [activeDay, setActiveDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [diet, setDiet] = useState("");
  const [intolerances, setIntolerances] = useState("");
  const [typedCalories, setCalories] = useState<number | null>(null);
  const calories = typedCalories ?? targets.calorieTarget;
  const [generating, setGenerating] = useState(false);
  const [plan, setPlan] = useState<any | null>(null);

  // Load saved plan from Firestore
  useEffect(() => {
    if (!uid) return;
    getDoc(doc(db, "users", uid, "mealPlans", "current")).then(snap => {
      if (snap.exists()) setPlan(snap.data().plan);
    });
  }, [uid]);

  const generate = async () => {
    if (!uid) return;
    setGenerating(true);
    try {
      // A typed calorie amount scales protein, carbs and fat with it, keeping the member's own balance.
      const goal = Math.min(6000, Math.max(1000, calories)), scale = goal / targets.calorieTarget;
      const result = await generateMealPlan({ calories: goal, protein: targets.protein * scale, carbs: targets.carbs * scale, fat: targets.fat * scale }, { diet: diet || undefined, intolerances: intolerances.trim() || undefined });
      // Save plan
      await setDoc(doc(db, "users", uid, "mealPlans", "current"), {
        plan: result, generatedAt: Timestamp.now(), calories, diet, intolerances,
      });
      // Sync to calendar entries (mealPlanEntries) — one entry per day
      const week = (result as any).week;
      if (week) {
        const monday = startOfWeek(new Date(), { weekStartsOn: 1 });
        // Clear previous mealPlanEntries
        const prevSnap = await getDocs(collection(db, "users", uid, "mealPlanEntries"));
        await Promise.all(prevSnap.docs.map(d => deleteDoc(d.ref)));
        // Add new ones
        await Promise.all(PLAN_DAYS.map(async (dayName, i) => {
          const day = week[dayName];
          if (!day?.meals?.length) return;
          const dateStr = format(addDays(monday, i), "yyyy-MM-dd");
          await addDoc(collection(db, "users", uid, "mealPlanEntries"), {
            date: dateStr,
            dayName,
            meals: day.meals.map((m: any) => ({ id: m.id, title: m.title, ...(m.image ? { image: m.image } : {}), ...(m.readyInMinutes ? { readyInMinutes: m.readyInMinutes } : {}), portions: m.portions ?? 1, ingredients: m.ingredients ?? [] })),
            nutrients: day.nutrients || null,
            createdAt: Timestamp.now(),
          });
        }));
        // A new plan fills every free slot again. Meals the member typed in the Meal planner stay.
        const typedRef = doc(db, "users", uid, "mealPlan", weekKey(monday)), typed = await getDoc(typedRef);
        const cells = (typed.data()?.cells || {}) as WeekCells;
        if (Object.values(cells).some(cell => cell?.removed)) await setDoc(typedRef, { cells: Object.fromEntries(Object.entries(cells).filter(([, cell]) => !cell?.removed)), updatedAt: Date.now() });
      }
      setPlan(result);
      void logActivity("meal.plan");
      toast.success("Meal plan generated and synced to calendar 🎉");
    } catch (e: any) {
      if (e.message?.startsWith("NOT_UNDERSTOOD:")) {
        toast.error(`We don't know “${e.message.slice(15)}”, so no plan was made. Check the spelling under Intolerances.`);
      } else if (e.message === "NO_RECIPES") {
        toast.error("Not enough recipes match that diet. Try fewer restrictions.");
      } else {
        toast.error("Failed to generate plan");
      }
    } finally {
      setGenerating(false);
    }
  };

  const week = plan?.week;
  const dayName = PLAN_DAYS[activeDay];
  const dayData = week?.[dayName];

  return (
    <div className="space-y-5">
      {/* Generator card */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <Sparkles size={16} className="text-tone-amber" /> Generate Weekly Meal Plan
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">Built from Kilojoy recipes to fit your calorie, protein and fat targets.</p>
          </div>
          <button onClick={generate} disabled={generating}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-bg text-primary-foreground text-sm font-bold shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed">
            {generating ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
            {generating ? "Generating..." : plan ? "Regenerate" : "Generate Plan"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Daily calories</label>
            <input aria-label="Daily calories" type="number" value={calories} min={1000} max={6000} step={50} onChange={e => setCalories(parseInt(e.target.value) || null)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-secondary text-sm font-bold border border-border focus:outline-none focus:ring-1 focus:ring-primary/50" />
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Diet</label>
            <select aria-label="Diet" value={diet} onChange={e => setDiet(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-secondary text-sm font-medium border border-border focus:outline-none focus:ring-1 focus:ring-primary/50">
              {DIETS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Intolerances</label>
            <input aria-label="Intolerances" value={intolerances} onChange={e => setIntolerances(e.target.value)} placeholder="e.g. dairy, peanut"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-secondary text-sm font-medium border border-border focus:outline-none focus:ring-1 focus:ring-primary/50 placeholder:text-muted-foreground/50" />
          </div>
        </div>
      </div>

      {/* Day selector */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {PLAN_DAYS.map((d, i) => (
          <button key={d} onClick={() => setActiveDay(i)}
            className={`flex-shrink-0 px-4 py-2 rounded-2xl text-xs font-bold capitalize transition-all ${activeDay === i ? "gradient-bg text-primary-foreground shadow-lg shadow-primary/20" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>
            {d.slice(0, 3)}
          </button>
        ))}
      </div>

      {/* Day plan */}
      {!plan ? (
        <div className="glass-card p-10 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
            <ChefHat size={28} className="text-primary/60" />
          </div>
          <h3 className="font-bold text-base mb-2">No meal plan yet</h3>
          <p className="text-sm text-muted-foreground max-w-xs">
            Press <strong>Generate Plan</strong> above to get a personalised week of meals based on your goals.
          </p>
        </div>
      ) : !dayData?.meals?.length ? (
        <div className="glass-card p-8 text-center text-muted-foreground text-sm">No meals planned for this day</div>
      ) : (
        <>
          {dayData.meals.some((meal: any) => !meal.portions) && <p role="status" className="rounded-2xl border border-tone-amber/30 bg-tone-amber/10 p-4 text-sm">This plan was made before Kilojoy could match your protein and fat, so it only follows your calories. Press <strong>Regenerate</strong> for one built around all your targets.</p>}
          {dayData.nutrients && (
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: "Calories", value: Math.round(dayData.nutrients.calories || 0), color: "hsl(var(--primary-ink))" },
                { label: `Protein, goal ${MACRO_GOALS.protein}g`,  value: `${Math.round(dayData.nutrients.protein || 0)}g`, color: "hsl(var(--tone-cyan))" },
                { label: "Carbs",    value: `${Math.round(dayData.nutrients.carbohydrates || 0)}g`, color: "hsl(var(--tone-amber))" },
                { label: `Fat, goal ${MACRO_GOALS.fat}g`, value: `${Math.round(dayData.nutrients.fat || 0)}g`, color: "hsl(var(--tone-violet))" },
              ].map(s => (
                <div key={s.label} className="glass-card p-3 text-center">
                  <p className="text-lg font-black" style={{ color: s.color }}>{s.value}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>
          )}

          {dayData.nutrients?.protein < MACRO_GOALS.protein * 0.75 && <p role="status" className="rounded-2xl border border-tone-amber/30 bg-tone-amber/10 p-4 text-sm">This day has less protein than your goal. A protein-rich snack or shake will help close the gap.</p>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {dayData.meals.map((meal: any, idx: number) => (
              <motion.div key={`${dayName}-${idx}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}
                className="glass-card overflow-hidden">
                <button type="button" onClick={() => setOpened(meal)} aria-label={`Open ${meal.title}`} className="block w-full aspect-video bg-secondary overflow-hidden">
                  {isOurs(meal.id) ? <DishArt id={meal.id} /> : meal.image
                    ? <img src={`https://spoonacular.com/recipeImages/${meal.id}-636x393.${meal.imageType || 'jpg'}`} alt={meal.title} className="w-full h-full object-cover" />
                    : <div className="w-full h-full flex items-center justify-center"><ChefHat size={28} className="text-muted-foreground/30" /></div>}
                </button>
                <div className="p-3 space-y-2">
                  <p className="font-bold text-sm line-clamp-2 leading-snug min-h-[2.5rem]">{meal.title}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock size={11} /> {meal.readyInMinutes}m{meal.portions ? ` · eat ${countOf(meal.portions, "serving")}` : ""}{meal.calories ? ` · ${Math.round(meal.calories * (meal.portions ?? 1))} kcal` : ""}
                  </div>
                  <button onClick={() => onLog(meal, idx === 0 ? "breakfast" : idx === 1 ? "lunch" : "dinner")}
                    className="w-full mt-1 py-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors">
                    Log to diary
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
          {opened && <RecipeDetail recipe={opened} onClose={() => setOpened(null)} onLog={onLog} />}
        </>
      )}
    </div>
  );
}

/* ────────────────── MAIN PAGE ────────────────── */
export default function Nutrition() {
  const { getAccess, config } = useFeatureAccess();
  const tabFeature: Record<Tab, FeatureId> = { Diary: "nutrition", Recipes: "recipes", "Meal Plan": "mealPlanner", "Barcode Scan": "barcode" };
  const [params, setParams] = useSearchParams();
  const activeTab = TABS.find(tab => tab.toLowerCase().replace(" ", "-") === params.get("tab")) ?? "Diary";
  const setActiveTab = (tab: Tab) => setParams(tab === "Diary" ? {} : { tab: tab.toLowerCase().replace(" ", "-") }, { replace: true });
  const { user, userProfile } = useAuth();
  const uid = user?.uid ?? null;

  // Personalise calorie/macro targets from the onboarding-derived profile.
  // If the profile doesn't have explicit targets yet (e.g. user just finished onboarding
  // without an explicit nutrition step), compute them on the fly from goal/weight/etc.
  const computed = useMemo(() => computeTargets((userProfile as any) || {}), [userProfile]);
  MACRO_GOALS = {
    calories: (userProfile as any)?.calorieTarget || computed.calorieTarget || DEFAULT_MACRO_GOALS.calories,
    protein:  (userProfile as any)?.protein       || computed.protein       || DEFAULT_MACRO_GOALS.protein,
    carbs:    (userProfile as any)?.carbs         || computed.carbs         || DEFAULT_MACRO_GOALS.carbs,
    fat:      (userProfile as any)?.fat           || computed.fat           || DEFAULT_MACRO_GOALS.fat,
    fiber:    (userProfile as any)?.fiber         || computed.fiber         || DEFAULT_MACRO_GOALS.fiber,
  };


  // Today’s totals for header
  const [headerTotals, setHeaderTotals] = useState({ calories: 0, protein: 0 });
  useEffect(() => {
    if (!uid) return;
    const today = format(new Date(), "yyyy-MM-dd");
    return onSnapshot(doc(db, "users", uid, "foodLogs", today), snap => {
      if (snap.exists()) {
        const d = snap.data() as DayLog;
        const t = (d.foods || []).reduce((acc, f) => ({
          calories: acc.calories + (f.calories || 0),
          protein:  acc.protein  + (f.protein  || 0),
        }), { calories: 0, protein: 0 });
        setHeaderTotals(t);
      } else setHeaderTotals({ calories: 0, protein: 0 });
    }, () => setHeaderTotals({ calories: 0, protein: 0 }));
  }, [uid]);

  // Streak (consecutive days with foods)
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    if (!uid) return;
    (async () => {
      let s = 0;
      for (let i = 0; i < 30; i++) {
        const dateStr = format(subDays(new Date(), i), "yyyy-MM-dd");
        const snap = await getDoc(doc(db, "users", uid, "foodLogs", dateStr));
        if (snap.exists() && (snap.data() as DayLog).foods?.length) s++;
        else if (i > 0) break;
      }
      setStreak(s);
    })();
  }, [uid]);

  const logRecipeToToday = (recipe: any, meal: string) => uid ? logRecipe(uid, recipe, meal) : Promise.resolve(false);

  const TAB_ICONS: Record<Tab, any> = {
    "Diary":        UtensilsCrossed,
    "Recipes":      ChefHat,
    "Meal Plan":    CalendarDays,
    "Barcode Scan": ScanBarcode,
  };

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 pb-24 space-y-6">

        <MemberPageHeader eyebrow="Food that fits your life" title="Fuel your everyday." description="Keep your meals in one place. Find recipes, build a meal plan and follow your daily targets." actions={getAccess("grocery").state !== "disabled" ? <Link to="/grocery-list" className="member-action secondary"><ShoppingCart size={15} />Grocery list</Link> : undefined}>
          <div className={`grid-cols-2 gap-3 sm:grid sm:grid-cols-3 ${activeTab === "Diary" ? "grid" : "hidden"}`}>
            <div className="member-card p-4"><p className="text-[11px] text-muted-foreground mb-2">Calories logged today</p><p className="text-2xl font-semibold tracking-tight">{Math.round(headerTotals.calories)}<span className="text-xs font-normal text-muted-foreground ml-2">/ {MACRO_GOALS.calories.toLocaleString()} kcal</span></p></div>
            <div className="member-card p-4"><p className="text-[11px] text-muted-foreground mb-2">Protein logged today</p><p className="text-2xl font-semibold tracking-tight">{Math.round(headerTotals.protein)}<span className="text-xs font-normal text-muted-foreground ml-2">/ {MACRO_GOALS.protein} g</span></p></div>
            <div className="member-card hidden p-4 sm:block"><p className="text-[11px] text-muted-foreground mb-2">Food diary streak</p><p className="text-2xl font-semibold tracking-tight">{streak}<span className="text-xs font-normal text-muted-foreground ml-2">{plural(streak, "day")} logged</span></p></div>
          </div>
        </MemberPageHeader>

        {/* ── TABS + API USAGE ── */}
        <div className="flex items-center gap-3 justify-between">
          <div className="flex-1 min-w-0 -mx-1 px-1 overflow-x-auto scrollbar-hide">
            <div className="inline-flex items-center gap-1 p-1 bg-secondary rounded-2xl">
              {TABS.filter(tab => getAccess(tabFeature[tab]).state !== "disabled").map(tab => {
                const Icon = TAB_ICONS[tab];

                return (
                  <button key={tab} aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)}
                    className={`relative flex items-center gap-1.5 px-2.5 sm:px-4 min-h-10 rounded-xl text-[13px] sm:text-sm font-bold transition-all whitespace-nowrap ${
                      activeTab === tab
                        ? "gradient-bg text-primary-foreground shadow-lg shadow-primary/20"
                        : "text-muted-foreground hover:text-foreground"
                    }`}>
                    <Icon size={14} className="hidden sm:block" />
                    <span>{config.features[tabFeature[tab]].label || tab}{getAccess(tabFeature[tab]).state === "premium" ? " · Premium" : ""}</span>

                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── TAB CONTENT ── */}
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
            {activeTab === "Diary"        && <DiaryTab />}
            {activeTab === "Recipes"      && <FeatureGate inline feature="recipes"><RecipeFinder onLog={logRecipeToToday} caloriesLeft={MACRO_GOALS.calories - headerTotals.calories} /></FeatureGate>}
            {activeTab === "Meal Plan"    && <FeatureGate inline feature="mealPlanner"><MealPlanTab onLog={logRecipeToToday} /></FeatureGate>}
            {activeTab === "Barcode Scan" && <FeatureGate inline feature="barcode"><section className="member-card mx-auto max-w-lg p-5 sm:p-6" aria-label="Scan a product"><h2 className="text-xl font-bold">Scan a product</h2><p className="mb-5 mt-1 text-sm text-muted-foreground">See what's in it, log it to your diary or put it on your grocery list.</p><ProductScan /></section></FeatureGate>}
          </motion.div>
        </AnimatePresence>

      </div>
    </AppLayout>
  );
}
