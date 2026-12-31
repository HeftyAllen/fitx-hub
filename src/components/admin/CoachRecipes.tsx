import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, ChefHat, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import Choice from "@/components/admin/Choice";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuggestInput from "@/components/member/SuggestInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useAdmin } from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { teamError } from "@/hooks/useRows";
import { ALLERGENS, coachRecipes, containsOf, dietClash, gramsOf, ingredientOf, perServing, RECIPE_DIETS, RECIPE_TYPES, suggestIngredients, UNITS, type CoachRecipe, type CoachRecipeData, type Unit } from "@/lib/coach-recipes";
import { deleteRecipePhoto, uploadRecipePhoto } from "@/lib/recipe-photo";
import { countOf } from "@/lib/units";

const box = "mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal", capital = (text: string) => text[0].toUpperCase() + text.slice(1), listed = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "";

/** What a coach cooks, for their own members or for everyone. */
export default function CoachRecipes() {
  const { user } = useAuth(), { canManageSystem } = useAdmin(), online = useOnline(), store = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ["my-recipes"], queryFn: () => coachRecipes.list(true), enabled: !!user, staleTime: 3e4, retry: 1 });
  const [editing, setEditing] = useState<CoachRecipe | "new" | null>(null), [removing, setRemoving] = useState<CoachRecipe | null>(null);
  const reload = () => { void store.invalidateQueries({ queryKey: ["my-recipes"] }); void store.invalidateQueries({ queryKey: ["coach-recipes"] }); };
  const remove = async (recipe: CoachRecipe) => { try { await coachRecipes.remove(recipe.id); if (recipe.mine) deleteRecipePhoto(recipe.data.photo); toast.success("Recipe deleted"); reload(); } catch (problem) { toast.error(teamError(problem, "The recipe could not be deleted. Check your connection and try again.")); } };
  if (editing) return <Editor recipe={editing === "new" ? null : editing} onClose={saved => { setEditing(null); if (saved) reload(); }} />;
  if (error) return <div className="workspace-card p-8 text-center"><p className="text-sm text-muted-foreground">Your recipes could not load.</p><Button variant="outline" className="mt-3" onClick={() => void refetch()}>Try again</Button></div>;
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
  const add = <Button className="workspace-button gap-2" disabled={!online} onClick={() => setEditing("new")}><Plus size={16} />New recipe</Button>;
  return <div className="space-y-5">
    {!data.length ? <div className="workspace-card px-6 py-12 text-center"><ChefHat size={32} className="mx-auto workspace-accent" /><p className="mt-3 text-lg font-bold">Share what you cook</p><p className="mx-auto mb-5 mt-1 max-w-sm text-sm text-muted-foreground">Write a recipe the way you make it. The calories, protein and allergens are worked out from the ingredients.</p>{add}</div>
      : <><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{countOf(data.length, "recipe")}</p>{add}</div>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map(recipe => <li key={recipe.id} className="workspace-card flex flex-col overflow-hidden">
          <div className="aspect-[16/9] bg-secondary">{recipe.data.photo ? <img src={recipe.data.photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ChefHat size={34} className="text-muted-foreground/40" /></div>}</div>
          <div className="flex flex-1 flex-col p-4"><p className="break-words font-bold leading-snug">{recipe.data.title}</p><p className="mt-1 text-[13px] text-muted-foreground">{recipe.data.per[0]} kcal, {Math.round(recipe.data.per[1])} g protein, {recipe.data.minutes} min</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{!recipe.published ? "Draft, only you can see it" : recipe.everyone ? "Everyone can see it" : recipe.mine ? "Your members can see it" : "Their members can see it"}{canManageSystem && !recipe.mine ? `. By ${recipe.by}.` : ""}</p>
            <div className="mt-auto flex gap-2 pt-4"><Button size="sm" variant="outline" className="gap-1.5" disabled={!online} onClick={() => setEditing(recipe)}><Pencil size={14} />Edit</Button><Button size="sm" variant="ghost" className="ml-auto" aria-label={`Delete ${recipe.data.title}`} disabled={!online} onClick={() => setRemoving(recipe)}><Trash2 size={16} /></Button></div></div></li>)}</ul></>}
    <ConfirmDialog open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }} title={`Delete “${removing?.data.title}”?`} description="Members can't open it any more, also if they saved it. This can't be undone." confirm="Delete recipe" danger onConfirm={() => { if (removing) void remove(removing); }} />
  </div>;
}

interface Row { id: number; name: string; amount: string; unit: Unit }
let made = 0;
const blank = (): Row => ({ id: ++made, name: "", amount: "", unit: "g" });
const numberOf = (text: string) => { const value = Number(text.replace(",", ".")); return Number.isFinite(value) && value > 0 ? value : 0; };
const MACROS = [["Calories", "kcal"], ["Protein", "g"], ["Carbs", "g"], ["Fat", "g"], ["Fibre", "g"]] as const;

function Editor({ recipe, onClose }: { recipe: CoachRecipe | null; onClose: (saved: boolean) => void }) {
  const { user } = useAuth(), online = useOnline(), first = recipe?.data;
  const [id] = useState(() => recipe?.id ?? crypto.randomUUID()), [title, setTitle] = useState(first?.title ?? ""), [note, setNote] = useState(first?.note ?? ""), [type, setType] = useState(first?.type ?? "main course"), [minutes, setMinutes] = useState(String(first?.minutes ?? 30)), [serves, setServes] = useState(String(first?.servings ?? 2)), [method, setMethod] = useState(first?.steps.join("\n") ?? "");
  const [rows, setRows] = useState<Row[]>(() => first ? first.ingredients.map(item => ({ id: ++made, name: item.n, amount: item.q ? String(item.q) : "", unit: item.u })) : [blank(), blank(), blank()]);
  const names = useMemo(() => rows.map(row => row.name.trim()).filter(Boolean), [rows]), servings = Math.max(1, Math.round(numberOf(serves)) || 1);
  const worked = useMemo(() => perServing(rows.map(row => ({ n: row.name, g: gramsOf(row.name, numberOf(row.amount), row.unit) })), servings), [rows, servings]), seen = useMemo(() => containsOf(names), [names]);
  // What the coach typed over our sums, or null to keep following the ingredients.
  const [own, setOwn] = useState<string[] | null>(() => { if (!first) return null; const sums = perServing(first.ingredients, first.servings).per; return first.per.every((value, i) => Math.abs(value - sums[i]) < (i ? .2 : 2)) ? null : first.per.map(String); });
  const [extra, setExtra] = useState<string[]>(() => first ? first.contains.filter(name => !containsOf(first.ingredients.map(item => item.n)).includes(name as (typeof ALLERGENS)[number])) : []), [without, setWithout] = useState<string[]>(() => first ? containsOf(first.ingredients.map(item => item.n)).filter(name => !first.contains.includes(name)) : []);
  const contains = ALLERGENS.filter(name => (seen.includes(name) && !without.includes(name)) || extra.includes(name)), denied = seen.filter(name => without.includes(name));
  const [wanted, setWanted] = useState<string[]>(first?.diets ?? []), diets = wanted.filter(diet => !dietClash(diet, contains, names));
  const [file, setFile] = useState<File | null>(null), [photo, setPhoto] = useState(first?.photo ?? ""), [view, setView] = useState(first?.photo ?? ""), [everyone, setEveryone] = useState(recipe?.everyone ?? false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [leaving, setLeaving] = useState(false), [dirty, setDirty] = useState(false);
  useEffect(() => { if (!file) { setView(photo); return; } const url = URL.createObjectURL(file); setView(url); return () => URL.revokeObjectURL(url); }, [file, photo]);
  const put = (rowId: number, next: Partial<Row>) => setRows(list => list.map(row => row.id === rowId ? { ...row, ...next } : row));
  const flip = (name: (typeof ALLERGENS)[number]) => { setDirty(true); if (contains.includes(name)) { setExtra(list => list.filter(item => item !== name)); if (seen.includes(name)) setWithout(list => [...list, name]); } else if (seen.includes(name)) setWithout(list => list.filter(item => item !== name)); else setExtra(list => [...list, name]); };
  const per = own ? own.map(numberOf) : worked.per;
  const save = async (published: boolean) => {
    const steps = method.split("\n").map(line => line.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean), ingredients = rows.filter(row => row.name.trim()).map(row => ingredientOf(row.name, numberOf(row.amount), row.unit));
    const wrong = title.trim().length < 2 ? "Give the recipe a name." : !ingredients.length ? "Add at least one ingredient." : !steps.length ? "Write how to make it." : steps.length > 30 ? "Keep it to 30 steps." : steps.some(step => step.length > 800) ? "One of the steps is very long. Split it in two." : !numberOf(minutes) ? "Say how many minutes it takes." : published && !per[0] ? "The calories are still 0. Add amounts to the ingredients, or type the numbers in yourself." : "";
    if (wrong) { setError(wrong); return; } if (!user) return;
    setBusy(true); setError("");
    try {
      const url = file ? await uploadRecipePhoto(user.uid, id, file) : photo;
      const data: CoachRecipeData = { title: title.trim(), note: note.trim(), type, minutes: Math.min(1440, Math.max(1, Math.round(numberOf(minutes)))), servings: Math.min(50, servings), ingredients, steps, per: per.map(value => Math.min(5000, Math.round(value * 10) / 10)), diets, contains, photo: url };
      try { await coachRecipes.save(id, data, everyone, published); } catch (problem) { if (file) deleteRecipePhoto(url); throw problem; }
      if (first?.photo && first.photo !== url && recipe?.mine) deleteRecipePhoto(first.photo);
      toast.success(!published ? "Draft saved" : everyone ? "Everyone can see your recipe now" : "Your members can see your recipe now"); onClose(true);
    } catch (problem) { setError(teamError(problem, "The recipe could not be saved. Check your connection and try again.")); setBusy(false); }
  };
  return <form className="space-y-5" onChange={() => setDirty(true)} onSubmit={event => { event.preventDefault(); void save(true); }}>
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">{recipe ? "Edit recipe" : "New recipe"}</h2><Button type="button" variant="ghost" className="gap-2" onClick={() => dirty ? setLeaving(true) : onClose(false)}><X size={16} />Close</Button></div>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        <section aria-label="About" className="workspace-card grid gap-4 p-5 sm:grid-cols-3 md:p-6">
          <label className="text-sm font-semibold sm:col-span-3">Name<input className={box} value={title} maxLength={120} placeholder="Chicken and pap, Sunday style" onChange={event => setTitle(event.target.value)} /></label>
          <label className="text-sm font-semibold">Meal<select className={box} value={type} onChange={event => setType(event.target.value)}>{RECIPE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-sm font-semibold">Minutes<input className={box} inputMode="numeric" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
          <label className="text-sm font-semibold">Servings<input className={box} inputMode="numeric" value={serves} onChange={event => setServes(event.target.value)} /></label>
          <label className="text-sm font-semibold sm:col-span-3">A tip from you <span className="font-normal text-muted-foreground">(optional)</span><input className={box} value={note} maxLength={500} placeholder="Best within an hour of training" onChange={event => setNote(event.target.value)} /></label></section>
        <section aria-label="Ingredients" className="workspace-card p-5 md:p-6"><h3 className="text-lg font-bold">Ingredients</h3><p className="mt-1 text-sm text-muted-foreground">Pick from the list as you type and we work out the numbers. Leave the amount empty for things like salt.</p>
          <ul className="mt-4 space-y-2.5">{rows.map((row, i) => { const amount = numberOf(row.amount), grams = gramsOf(row.name, amount, row.unit), uncounted = row.name.trim() && amount > 0 && worked.missing.includes(row.name);
            return <li key={row.id} className="grid grid-cols-[4.5rem_5.5rem_minmax(0,1fr)_2.5rem] items-start gap-2 max-sm:grid-cols-[4.5rem_minmax(0,1fr)_2.5rem]">
              <input aria-label={`Amount ${i + 1}`} inputMode="decimal" className={`${box} !mt-0 text-center`} value={row.amount} placeholder="200" onChange={event => put(row.id, { amount: event.target.value })} />
              <select aria-label={`Unit ${i + 1}`} className={`${box} !mt-0`} value={row.unit} onChange={event => put(row.id, { unit: event.target.value as Unit })}>{UNITS.map(([value, label]) => <option key={label} value={value}>{label}</option>)}</select>
              <div className="min-w-0 max-sm:order-last max-sm:col-span-3"><SuggestInput inline label={`Ingredient ${i + 1}`} className={`${box} !mt-0`} value={row.name} maxLength={110} placeholder={["Chicken breast fillets", "Maize meal", "Onion, finely chopped"][i] ?? "Another ingredient"} onChange={name => put(row.id, { name })}
                options={suggestIngredients(row.name, 6).filter(food => food.name.toLowerCase() !== row.name.trim().toLowerCase()).map(food => ({ id: food.name, label: food.name, note: `${food.per100[0]} kcal in 100 ${food.unit === "ml" && !food.contains ? "ml" : "g"}`, pick: () => { setDirty(true); put(row.id, { name: food.name, ...(row.amount ? {} : { unit: food.unit === "each" ? "" : food.unit === "ml" ? "ml" : "g" }) }); } }))} />
                {uncounted ? <p className="mt-1 text-[13px] text-tone-amber">{grams ? "We don't know this one, so it isn't in the numbers." : "Use g, ml or cups so we can count it."}</p> : grams > 0 && row.unit !== "g" ? <p className="mt-1 text-[13px] text-muted-foreground">About {Math.round(grams)} g</p> : null}</div>
              <Button type="button" size="icon" variant="ghost" className="h-11 w-10 max-sm:order-none" aria-label={`Remove ingredient ${i + 1}`} onClick={() => { setDirty(true); setRows(list => list.length > 1 ? list.filter(item => item.id !== row.id) : [blank()]); }}><X size={16} /></Button></li>; })}</ul>
          {rows.length < 40 && <Button type="button" variant="outline" className="mt-3 gap-2" onClick={() => setRows(list => [...list, blank()])}><Plus size={15} />Add an ingredient</Button>}</section>
        <section aria-label="Method" className="workspace-card p-5 md:p-6"><label className="block text-lg font-bold">Method<Textarea className="mt-3 min-h-44 text-[15px] font-normal leading-relaxed" value={method} maxLength={12000} placeholder={"Put each step on its own line.\nFry the onion until it is soft.\nAdd the chicken and brown it on both sides."} onChange={event => setMethod(event.target.value)} /></label></section>
      </div>
      <div className="space-y-5 lg:sticky lg:top-24">
        <section aria-label="Photo" className="workspace-card overflow-hidden"><label className="group relative block cursor-pointer"><span className="block aspect-[16/9] bg-secondary">{view ? <img src={view} alt="The dish" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center content-center gap-2 text-sm font-semibold text-muted-foreground"><Camera size={26} />Add a photo</span>}</span>{view && <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-lg bg-black/65 px-3 py-1.5 text-sm font-semibold text-white"><Camera size={15} />Change</span>}<input type="file" accept="image/*" aria-label="Photo of the dish" className="sr-only" onChange={event => { const next = event.target.files?.[0]; if (next) setFile(next); }} /></label>{view && <button type="button" className="min-h-10 w-full text-sm font-semibold text-muted-foreground hover:text-foreground" onClick={() => { setDirty(true); setFile(null); setPhoto(""); }}>Remove photo</button>}</section>
        <section aria-label="In one serving" className="workspace-card p-5"><div className="flex items-baseline justify-between gap-2"><h3 className="font-bold">In one serving</h3>{own && <button type="button" className="min-h-8 text-sm font-semibold workspace-accent" onClick={() => setOwn(null)}>Use our numbers</button>}</div>
          <div className="mt-3 grid grid-cols-5 gap-1.5">{MACROS.map(([label, unit], i) => <label key={label} className="text-center text-xs text-muted-foreground"><input aria-label={`${label} in one serving`} inputMode="decimal" className="mb-1 h-11 w-full rounded-lg border border-border bg-background px-0.5 text-center text-[15px] font-bold tabular-nums text-foreground" value={own ? own[i] : String(worked.per[i])} onChange={event => setOwn((own ?? worked.per.map(String)).map((value, j) => j === i ? event.target.value : value))} />{label}<span className="sr-only"> in {unit}</span></label>)}</div>
          <p className="mt-3 text-[13px] text-muted-foreground">{own ? "These are your own numbers." : !worked.counted ? "Fills in as you add ingredients." : worked.missing.length ? `Not counted: ${listed(worked.missing)}.` : "Worked out from your ingredients."}</p></section>
        <section aria-label="Allergens" className="workspace-card p-5"><h3 className="font-bold">Contains</h3><p className="mt-1 text-[13px] text-muted-foreground">We tick what we see. Check it, because people with allergies rely on this.</p><Chips options={ALLERGENS.map(name => [name, capital(name)])} on={contains} onFlip={name => flip(name as (typeof ALLERGENS)[number])} />{denied.length > 0 && <p role="alert" className="mt-3 text-[13px] font-medium text-tone-amber">Your ingredients look like they have {listed(denied)} in them. Only untick this if you're sure.</p>}</section>
        <section aria-label="Suits" className="workspace-card p-5"><h3 className="font-bold">Suits people who are</h3><Chips options={RECIPE_DIETS} on={diets} blocked={Object.fromEntries(RECIPE_DIETS.map(([diet]) => [diet, dietClash(diet, contains, names)]))} onFlip={diet => { setDirty(true); setWanted(list => list.includes(diet) ? list.filter(item => item !== diet) : [...list, diet]); }} /></section>
        <section className="workspace-card p-5"><Choice label="Who can see it" value={everyone ? "everyone" : "mine"} options={[["mine", "My members"], ["everyone", "Everyone"]] as const} onChange={value => { setDirty(true); setEveryone(value === "everyone"); }} /></section>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={!online || busy} onClick={() => void save(false)}>Save as draft</Button><Button type="submit" className="workspace-button" disabled={!online || busy}>{busy ? "Saving…" : "Publish recipe"}</Button></div>
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Close without saving?" description="What you changed here is lost." confirm="Close" cancel="Keep editing" danger onConfirm={() => onClose(false)} />
  </form>;
}

function Chips({ options, on, blocked = {}, onFlip }: { options: readonly (readonly [string, string])[]; on: readonly string[]; blocked?: Record<string, string>; onFlip: (value: string) => void }) {
  return <div className="mt-3 flex flex-wrap gap-2">{options.map(([value, label]) => { const active = on.includes(value), why = blocked[value]; return <button key={value} type="button" aria-pressed={active} disabled={!!why} title={why ? `It has ${why} in it` : undefined} onClick={() => onFlip(value)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold disabled:opacity-40 ${active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>{active && <Check size={13} />}{label}</button>; })}</div>;
}
