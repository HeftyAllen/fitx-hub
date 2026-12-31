import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bookmark, ChefHat, Clock, Globe, Loader2, Minus, Plus, Search, ShoppingBasket, SlidersHorizontal, Utensils, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { getRecipeById, searchOnline } from "@/lib/spoonacular";
import { asRecipe, findOurRecipes, isOurs, readAvoided } from "@/lib/our-recipes";
import { asOurs, coachRecipeId, isCoachRecipe, showCoachRecipe, useCoachRecipes } from "@/lib/coach-recipes";
import DishArt from "@/components/nutrition/DishArt";
import { MEAL_CHOICES, mealNow } from "@/lib/diary";
import { addOrRaise, listGrocery } from "@/lib/grocery";
import { shoppingList, toDish } from "@/lib/meal-builder";
import { activeFilters, NO_FILTERS, QUICK_IDEAS, type RecipeFilters } from "@/lib/recipe-filters";
import { countOf } from "@/lib/units";

export type LogRecipe = (recipe: any, meal: string) => Promise<boolean>;
const amount = (recipe: any, name: string) => Math.round(recipe?.nutrition?.nutrients?.find((item: any) => item.name === name)?.amount || 0);
const DIETS = [["", "Any diet"], ["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["pescetarian", "Pescatarian"], ["gluten free", "Gluten free"], ["dairy free", "Dairy free"], ["ketogenic", "Keto"], ["paleo", "Paleo"]];
const MEALS = [["", "Any meal"], ["breakfast", "Breakfast"], ["main course", "Lunch or dinner"], ["salad", "Salad"], ["soup", "Soup"], ["snack", "Snack"], ["side dish", "Side dish"], ["dessert", "Dessert"]];
const CUISINES = ["", "south african", "cape malay", "durban", "portuguese", "asian", "italian", "mediterranean", "mexican", "everyday"];
const TIMES = [["0", "Any time"], ["15", "15 minutes"], ["30", "30 minutes"], ["45", "45 minutes"], ["60", "1 hour"]];
const field = "w-full rounded-xl border border-border bg-secondary px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";

/** A photo when there is one, and a drawing of the dish for our own recipes. */
const Look = ({ recipe, className = "" }: { recipe: any; className?: string }) => isOurs(recipe.id) ? <DishArt id={recipe.id} /> : recipe.image ? <img src={recipe.image} alt="" loading="lazy" className={`h-full w-full object-cover ${className}`} /> : <div className="grid h-full place-items-center"><ChefHat size={36} className="text-muted-foreground/40" /></div>;
const listed = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

/** Saved recipes live with the member's account, so they follow them to every device. */
function useSavedRecipes() {
  const { user } = useAuth(), [saved, setSaved] = useState<any[] | null>(null);
  useEffect(() => { if (!user) return; return onSnapshot(collection(db, "users", user.uid, "savedRecipes"), snap => setSaved(snap.docs.map(item => item.data()).sort((a, b) => (b.savedAt?.toMillis?.() ?? Date.now()) - (a.savedAt?.toMillis?.() ?? Date.now()))), () => setSaved([])); }, [user]);
  const toggle = async (recipe: any) => {
    if (!user) return;
    const ref = doc(db, "users", user.uid, "savedRecipes", String(recipe.id)), has = saved?.some(item => item.id === recipe.id);
    try {
      const nutrients = (recipe.nutrition?.nutrients ?? []).filter((item: any) => ["Calories", "Protein", "Carbohydrates", "Fat"].includes(item.name)).map((item: any) => ({ name: item.name, amount: item.amount, unit: item.unit ?? "" }));
      const write = has ? deleteDoc(ref) : setDoc(ref, { id: recipe.id, title: recipe.title, image: recipe.image ?? "", readyInMinutes: recipe.readyInMinutes ?? 0, servings: recipe.servings ?? 1, nutrition: { nutrients }, savedAt: serverTimestamp() });
      if (navigator.onLine) await write; else write.catch(() => {});
      toast.success(has ? "Removed from saved recipes" : "Recipe saved");
    } catch { toast.error("That could not be saved. Please try again."); }
  };
  return { saved, toggle };
}

/** A row of recipes to open, for pages other than the finder. */
export function RecipeRow({ recipes, onLog }: { recipes: any[]; onLog: LogRecipe }) {
  const [open, setOpen] = useState<any | null>(null), { saved, toggle } = useSavedRecipes(), has = (recipe: any) => !!saved?.some(item => item.id === recipe.id);
  return <><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{recipes.map(recipe => <Card key={recipe.id} recipe={recipe} saved={has(recipe)} onOpen={() => setOpen(recipe)} onSave={() => void toggle(recipe)} />)}</div>
    {open && <RecipeDetail recipe={open} onClose={() => setOpen(null)} onLog={onLog} saved={has(open)} onSave={() => void toggle(open)} />}</>;
}
export function RecipeDetail({ recipe: first, onClose, onLog, saved, onSave }: { recipe: any; onClose: () => void; onLog: LogRecipe; saved?: boolean; onSave?: () => void }) {
  const { user } = useAuth(), { getAccess } = useFeatureAccess();
  const [meal, setMeal] = useState<string>(mealNow()), [portions, setPortions] = useState(Number(first.portions) || 1), [busy, setBusy] = useState<"" | "log" | "list">("");
  const { data: full, isLoading, error } = useQuery({ queryKey: ["recipe", first.id], queryFn: () => getRecipeById(first.id), staleTime: 864e5, retry: false });
  const recipe = full || first, steps = recipe.analyzedInstructions?.flatMap((part: any) => part.steps ?? []) ?? [], ingredients = recipe.extendedIngredients ?? [];
  const macros = [["kcal", amount(recipe, "Calories") || Math.round(first.calories || 0), ""], ["protein", amount(recipe, "Protein") || Math.round(first.protein || 0), " g"], ["carbs", amount(recipe, "Carbohydrates") || Math.round(first.carbs || 0), " g"], ["fat", amount(recipe, "Fat") || Math.round(first.fat || 0), " g"]] as const;
  const log = async () => { setBusy("log"); const ok = await onLog({ ...recipe, portions, calories: first.calories, protein: first.protein, carbs: first.carbs, fat: first.fat }, meal); setBusy(""); if (ok) onClose(); };
  const shop = async () => {
    const dish = toDish(recipe); if (!user || !dish) return;
    setBusy("list");
    try { const list = await listGrocery(user.uid), lines = shoppingList([{ ingredients: dish.ingredients, portions: Math.max(1, Number(recipe.servings) || 1) }]).filter(line => !list.some(item => !item.checked && item.name.toLowerCase() === line.name.toLowerCase()));
      for (const line of lines) await addOrRaise(user.uid, [], { name: line.name, qty: line.qty, category: line.category, checked: false, source: "recipe" });
      toast.success(lines.length ? `${countOf(lines.length, "ingredient")} added to your grocery list` : "Everything is already on your grocery list"); }
    catch { toast.error("The ingredients could not be added. Please try again."); } finally { setBusy(""); }
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 flex max-h-[92vh] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 [&>button]:z-10 [&>button]:grid [&>button]:h-10 [&>button]:w-10 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-black/60 [&>button]:text-white [&>button]:opacity-100">
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="aspect-[16/9] overflow-hidden bg-secondary"><Look recipe={recipe} /></div>
      <div className="space-y-6 p-5 sm:p-6">
        <div><DialogTitle className="text-2xl font-extrabold leading-tight tracking-tight">{recipe.title}</DialogTitle><DialogDescription className="mt-2">{[recipe.readyInMinutes && `${recipe.readyInMinutes} minutes`, recipe.servings && `makes ${countOf(recipe.servings, "serving")}`, recipe.cost && `about R${recipe.cost} a serving`].filter(Boolean).join(", ") || "Recipe"}</DialogDescription>{recipe.by && <p className="mt-2 text-sm font-semibold text-primary">By {recipe.by}</p>}{recipe.note && <p className="mt-3 rounded-2xl bg-primary/10 px-4 py-3 text-[15px]">{recipe.note}</p>}</div>
        <div className="grid grid-cols-4 gap-2 rounded-2xl bg-secondary/60 p-3 text-center">{macros.map(([label, value, unit]) => <div key={label}><p className="text-lg font-bold tabular-nums">{Math.round(value * portions)}{unit}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
        {(isOurs(recipe.id) || isCoachRecipe(recipe.id)) && recipe.contains && <p className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">{recipe.contains.length ? <><strong>Contains {listed(recipe.contains)}.</strong> </> : recipe.by ? <><strong>{recipe.by} listed no common allergens.</strong> </> : <><strong>Made without the common allergens.</strong> </>}<span className="text-muted-foreground">Shop-bought sauces, spices and stock differ, so check the labels if you have an allergy.</span></p>}
        {isLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={15} className="animate-spin" />Loading the method…</p>}
        {full === null && isCoachRecipe(first.id) && <p role="status" className="text-sm text-muted-foreground">This coach doesn't share this recipe with you any more, so the ingredients and method are gone.</p>}
        {error && !ingredients.length && <p role="alert" className="text-sm text-muted-foreground">The ingredients and method could not load right now. You can still log this recipe.</p>}
        {ingredients.length > 0 && <section><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold">Ingredients</h3>{getAccess("grocery").state === "allowed" && <button type="button" disabled={!!busy} onClick={shop} className="member-action secondary"><ShoppingBasket size={15} />{busy === "list" ? "Adding…" : "Add to grocery list"}</button>}</div><ul className="grid grid-cols-1 gap-x-6 text-[15px] sm:grid-cols-2">{ingredients.map((item: any, index: number) => <li key={index} className="border-b border-border py-2.5">{item.original}</li>)}</ul></section>}
        {steps.length > 0 && <section><h3 className="mb-3 text-lg font-bold">Method</h3><ol className="space-y-4">{steps.map((step: any, index: number) => <li key={index} className="flex gap-3 text-[15px] leading-relaxed"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{index + 1}</span>{step.step}</li>)}</ol></section>}
      </div>
    </div>
    <div className="space-y-3 border-t border-border bg-card p-4">
      <div className="flex gap-2"><div className="flex shrink-0 items-center rounded-xl border border-border"><button type="button" aria-label="Fewer servings" disabled={portions <= 0.5} onClick={() => setPortions(value => value - 0.5)} className="grid h-11 w-10 place-items-center disabled:opacity-30"><Minus size={15} /></button><span aria-live="polite" className="w-9 text-center text-sm font-bold tabular-nums">{portions}</span><button type="button" aria-label="More servings" disabled={portions >= 10} onClick={() => setPortions(value => value + 0.5)} className="grid h-11 w-10 place-items-center"><Plus size={15} /></button></div>
        <select aria-label="Meal" value={meal} onChange={event => setMeal(event.target.value)} className={field}>{MEAL_CHOICES.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></div>
      <div className="flex gap-2">{onSave && <button type="button" onClick={onSave} aria-pressed={saved} className="member-action secondary"><Bookmark size={16} className={saved ? "fill-current text-primary" : ""} />{saved ? "Saved" : "Save"}</button>}<button type="button" onClick={log} disabled={!!busy} className="member-action flex-1"><Utensils size={16} />{busy === "log" ? "Saving…" : `Log ${countOf(portions, "serving")}`}</button></div>
    </div></DialogContent></Dialog>;
}

function Card({ recipe, saved, onOpen, onSave }: { recipe: any; saved: boolean; onOpen: () => void; onSave: () => void }) {
  return <article className="member-card group relative overflow-hidden">
    <button type="button" onClick={onOpen} className="block w-full text-left">
      <div className="aspect-[4/3] overflow-hidden bg-secondary"><Look recipe={recipe} className="transition-transform duration-500 group-hover:scale-[1.03]" /></div>
      <div className="p-4"><h3 className="line-clamp-2 min-h-[2.6em] text-[15px] font-bold leading-snug">{recipe.title}</h3>{recipe.by && <p className="mt-1 truncate text-sm font-semibold text-primary">By {recipe.by}</p>}<p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground"><span><strong className="text-foreground">{amount(recipe, "Calories")}</strong> kcal</span><span><strong className="text-foreground">{amount(recipe, "Protein")} g</strong> protein</span>{recipe.readyInMinutes > 0 && <span className="inline-flex items-center gap-1"><Clock size={13} />{recipe.readyInMinutes} min</span>}{recipe.cost > 0 && <span>about R{recipe.cost}</span>}</p></div>
    </button>
    <button type="button" onClick={onSave} aria-pressed={saved} aria-label={`${saved ? "Remove" : "Save"} ${recipe.title}`} className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm"><Bookmark size={18} className={saved ? "fill-current" : ""} /></button>
  </article>;
}

export default function RecipeFinder({ onLog, caloriesLeft }: { onLog: LogRecipe; caloriesLeft?: number }) {
  const [text, setText] = useState(""), [filters, setFilters] = useState<RecipeFilters>(NO_FILTERS), [view, setView] = useState<"find" | "saved">("find"), [panel, setPanel] = useState(false), [selected, setSelected] = useState<any | null>(null), [count, setCount] = useState(12);
  const { user } = useAuth(), { data: coaches } = useCoachRecipes(user?.uid), theirs = useMemo(() => new Map((coaches ?? []).map(recipe => [recipe.id, recipe])), [coaches]);
  const { saved, toggle } = useSavedRecipes(), avoid = useMemo(() => readAvoided(filters.avoid), [filters.avoid]);
  const found = useMemo(() => { const hits = findOurRecipes(filters.query, { ...filters, avoid }, [...theirs.values()].map(asOurs)), later = !filters.query && mealNow() !== "breakfast";
    // Past breakfast time, porridge waits its turn.
    return (later ? [...hits.filter(recipe => recipe.type !== "breakfast"), ...hits.filter(recipe => recipe.type === "breakfast")] : hits).map(recipe => isCoachRecipe(recipe.id) ? showCoachRecipe(theirs.get(coachRecipeId(recipe.id))!) : asRecipe(recipe)); }, [filters, avoid, theirs]);
  // The outside service answers only so many times a day, so it is asked when a member wants to look wider, never by itself.
  const [wide, setWide] = useState(""), asked = JSON.stringify(filters);
  const { data, isFetching, error } = useQuery({ queryKey: ["recipes-online", asked], queryFn: () => searchOnline(filters.query, filters), staleTime: 36e5, gcTime: 36e5, retry: false, enabled: wide === asked && !!filters.query });
  const change = (next: Partial<RecipeFilters>) => { setFilters(value => ({ ...value, ...next })); setCount(12); setView("find"); };
  const chips = activeFilters(filters), ideas = useMemo(() => caloriesLeft && caloriesLeft >= 200 ? [{ id: "fits", label: "Fits today", filters: { maxCalories: Math.min(1200, Math.floor(caloriesLeft / 50) * 50) } }, ...QUICK_IDEAS] : QUICK_IDEAS, [caloriesLeft]);
  const matches = (idea: Partial<RecipeFilters>) => Object.entries(idea).every(([key, value]) => filters[key as keyof RecipeFilters] === value);
  const list: any[] = view === "saved" ? saved ?? [] : found.slice(0, count), online: any[] = wide === asked ? data?.results ?? [] : [], limited = (error as Error | null)?.message === "DAILY_LIMIT_REACHED";
  const isSaved = (recipe: any) => !!saved?.some(item => item.id === recipe.id);
  useEffect(() => { const typed = text.trim(); if (typed.toLowerCase() === filters.query.toLowerCase()) return; const wait = setTimeout(() => change({ query: typed.length > 1 ? typed : "" }), 180); return () => clearTimeout(wait); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="space-y-5">
    <form role="search" onSubmit={event => { event.preventDefault(); change({ query: text.trim() }); (document.activeElement as HTMLElement)?.blur(); }} className="flex gap-2">
      <div className="relative z-20 min-w-0 flex-1"><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" aria-label="Search recipes" value={text} onChange={event => setText(event.target.value)} autoComplete="off" enterKeyHint="search" placeholder="What do you feel like?" className={`${field} !rounded-2xl !py-3.5 !pl-11 !pr-11 [&::-webkit-search-cancel-button]:hidden`} />
        {text && <button type="button" aria-label="Clear search" onClick={() => { setText(""); change({ query: "" }); }} className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center text-muted-foreground"><X size={17} /></button>}</div>
      <button type="button" aria-expanded={panel} aria-controls="recipe-filters" aria-label="Filters" onClick={() => setPanel(open => !open)} className="member-action secondary"><SlidersHorizontal size={16} /><span className="hidden sm:inline">Filters</span>{chips.length > 0 && <span aria-label={`${chips.length} on`} className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs text-primary-foreground">{chips.length}</span>}</button>
    </form>
    {panel && <div id="recipe-filters" className="member-card grid grid-cols-2 gap-4 p-4 sm:p-5 lg:grid-cols-4">
      <label className="space-y-1.5 text-sm font-medium">Diet<select className={field} value={filters.diet} onChange={event => change({ diet: event.target.value })}>{DIETS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-sm font-medium">Meal<select className={field} value={filters.type} onChange={event => change({ type: event.target.value })}>{MEALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-sm font-medium">Ready in<select className={field} value={filters.maxReadyTime} onChange={event => change({ maxReadyTime: Number(event.target.value) })}>{TIMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-sm font-medium">Style<select className={`${field} capitalize`} value={filters.cuisine} onChange={event => change({ cuisine: event.target.value })}>{CUISINES.map(value => <option key={value} value={value}>{value || "Any style"}</option>)}</select></label>
      <label className="col-span-2 space-y-1.5 text-sm font-medium lg:col-span-4">Leave out<input className={field} value={filters.avoid} onChange={event => change({ avoid: event.target.value })} placeholder="Allergies or things you don't eat, like peanuts, milk" />{avoid.unknown.length > 0 && <span role="alert" className="block text-sm font-normal text-tone-amber">We don't know “{avoid.unknown.join(", ")}”, so nothing was left out for it. Check the spelling.</span>}</label>
    </div>}
    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
      <button type="button" aria-pressed={view === "saved"} onClick={() => setView(value => value === "saved" ? "find" : "saved")} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium ${view === "saved" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}><Bookmark size={14} />Saved{saved?.length ? ` ${saved.length}` : ""}</button>
      <span aria-hidden="true" className="h-6 w-px shrink-0 bg-border" />
      {ideas.map(idea => { const on = view === "find" && matches(idea.filters); return <button key={idea.id} type="button" aria-pressed={on} onClick={() => change(on ? Object.fromEntries(Object.keys(idea.filters).map(key => [key, NO_FILTERS[key as keyof RecipeFilters]])) : idea.filters)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>{idea.label}</button>; })}
    </div>
    <div className="flex min-h-9 flex-wrap items-center gap-2" aria-live="polite">
      <p className="text-sm text-muted-foreground">{view === "saved" ? saved ? countOf(saved.length, "saved recipe") : "Loading…" : `${countOf(found.length, "recipe")}${filters.query ? ` for “${filters.query}”` : ""}`}</p>
      {view === "find" && chips.map(chip => <button key={chip.key} type="button" onClick={() => change({ [chip.key]: NO_FILTERS[chip.key] })} aria-label={`Remove ${chip.label}`} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm">{chip.label}<X size={13} /></button>)}
      {view === "find" && chips.length > 1 && <button type="button" className="text-sm font-semibold text-primary" onClick={() => { setText(""); change(NO_FILTERS); }}>Clear all</button>}
    </div>
    {!list.length && (view === "find" || saved) ? <div className="member-card p-8 text-center"><h3 className="text-lg font-bold">{view === "saved" ? "No saved recipes yet" : "Nothing matched"}</h3><p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{view === "saved" ? "Tap the bookmark on any recipe to keep it here." : "Try one simple word, like beef or pasta, or remove a filter."}</p><button type="button" className="member-action secondary mt-5" onClick={() => { setText(""); change(NO_FILTERS); }}>{view === "saved" ? "Find recipes" : "Start again"}</button></div>
      : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map(recipe => <Card key={recipe.id} recipe={recipe} saved={isSaved(recipe)} onOpen={() => setSelected(recipe)} onSave={() => void toggle(recipe)} />)}</div>}
    {view === "find" && found.length > count && <div className="text-center"><button type="button" className="member-action secondary" onClick={() => setCount(value => value + 12)}>Show more</button></div>}
    {view === "find" && filters.query && found.length <= count && (wide !== asked || isFetching) && <div className="text-center"><button type="button" disabled={isFetching} className="member-action secondary" onClick={() => setWide(asked)}>{isFetching ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />}{isFetching ? "Looking online…" : `Look for more “${filters.query}” online`}</button></div>}
    {view === "find" && wide === asked && !isFetching && (error ? <p role="alert" className="text-center text-sm text-muted-foreground">{limited ? "That's all the online recipe searches for today. Kilojoy's own recipes always work." : "Online recipes could not load. Check your connection and try again later."}</p>
      : <section className="space-y-4"><h2 className="text-xl font-bold">From the web</h2>{online.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{online.map(recipe => <Card key={recipe.id} recipe={recipe} saved={isSaved(recipe)} onOpen={() => setSelected(recipe)} onSave={() => void toggle(recipe)} />)}</div> : <p className="text-sm text-muted-foreground">Nothing online matched either.</p>}</section>)}
    {selected && <RecipeDetail recipe={selected} onClose={() => setSelected(null)} onLog={onLog} saved={isSaved(selected)} onSave={() => void toggle(selected)} />}
  </div>;
}
