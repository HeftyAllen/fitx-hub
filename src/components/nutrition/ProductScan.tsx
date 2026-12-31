import { useRef, useState } from "react";
import { Check, Minus, Plus, ScanBarcode, ShoppingBasket, Utensils } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { scaleServing, type FsServing } from "@/lib/fatsecret";
import { addOrRaise, listGrocery, type GroceryItem } from "@/lib/grocery";
import { costOf } from "@/lib/grocery-costs";
import { addToToday, MEAL_CHOICES, mealNow } from "@/lib/diary";
import { findProduct, saveMyProduct, type Product } from "@/lib/products";
import { findStaple, rand } from "@/lib/sa-prices";
import BarcodeCamera from "./BarcodeCamera";

const field = "w-full rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";

/** For packs nobody has listed yet. Only the name is needed; the figures are on the back of the pack. */
function NewProduct({ code, onSave, saving }: { code: string; onSave: (product: Product) => void; saving: boolean }) {
  const [form, setForm] = useState({ name: "", brand: "", size: "", calories: "", protein: "", carbs: "", fat: "" }), [error, setError] = useState("");
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm(value => ({ ...value, [key]: event.target.value }));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const read = (text: string) => { const value = Number(text.replace(",", ".")); return text.trim() && Number.isFinite(value) && value >= 0 ? value : undefined; };
    const calories = read(form.calories), others = [form.protein, form.carbs, form.fat].map(read);
    if (!form.name.trim()) { setError("Give the product a name."); return; }
    if ((form.calories.trim() && (calories === undefined || calories > 950)) || others.some(value => value !== undefined && value > 100)) { setError("Check the numbers. They should be for 100 g or 100 ml."); return; }
    const servings: FsServing[] = calories === undefined ? [] : [{ serving_id: "100", serving_description: /l$/i.test(form.size.trim()) ? "100 ml" : "100 g", calories, protein: others[0] ?? 0, carbohydrate: others[1] ?? 0, fat: others[2] ?? 0 }];
    onSave({ code, name: form.name.trim().slice(0, 120), servings, from: "mine", ...(form.brand.trim() ? { brand: form.brand.trim().slice(0, 60) } : {}), ...(form.size.trim() ? { size: form.size.trim().slice(0, 30) } : {}) });
  };
  return <form onSubmit={submit} className="space-y-4">
    <div><h3 className="text-lg font-bold">This one is new to us</h3><p className="mt-1 text-sm text-muted-foreground">Add it once and Kilojoy knows it the next time you scan it.</p></div>
    <label className="block space-y-1.5 text-sm font-medium">Product name<input className={field} value={form.name} onChange={set("name")} maxLength={120} autoFocus /></label>
    <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Brand<input className={field} value={form.brand} onChange={set("brand")} maxLength={60} /></label><label className="space-y-1.5 text-sm font-medium">Size<input className={field} value={form.size} onChange={set("size")} maxLength={30} placeholder="500 g" /></label></div>
    <fieldset><legend className="mb-2 text-sm font-medium">From the label, per 100 g or 100 ml <span className="font-normal text-muted-foreground">(only to log it as food)</span></legend>
      <div className="grid grid-cols-4 gap-2">{(["calories", "protein", "carbs", "fat"] as const).map(key => <label key={key} className="space-y-1 text-xs capitalize text-muted-foreground">{key === "calories" ? "kcal" : key}<input className={`${field} !px-2.5`} inputMode="decimal" value={form[key]} onChange={set(key)} /></label>)}</div></fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <button type="submit" disabled={saving} className="member-action w-full">{saving ? "Saving…" : "Save product"}</button>
  </form>;
}

function ProductCard({ product, onDone, onWrong }: { product: Product; onDone: () => void; onWrong: () => void }) {
  const { user } = useAuth(), { getAccess } = useFeatureAccess();
  const [serving, setServing] = useState(0), [amount, setAmount] = useState("1"), [meal, setMeal] = useState<string>(mealNow()), [saving, setSaving] = useState<"" | "food" | "list">(""), [listed, setListed] = useState(false);
  const chosen = product.servings[serving], quantity = Math.max(0, parseFloat(amount.replace(",", ".")) || 0), macros = chosen ? scaleServing(chosen, quantity) : null;
  const item: GroceryItem = { name: product.name, brand: product.brand, qty: product.size, barcode: product.code, image: product.image, category: findStaple(product.name)?.category ?? "pantry", checked: false, source: "barcode" };
  const cost = costOf(item), canList = getAccess("grocery").state === "allowed", canLog = getAccess("nutrition").state === "allowed";
  const step = (by: number) => setAmount(String(Math.max(0.5, Math.round((quantity + by) * 2) / 2)));
  const log = async () => {
    if (!user || !macros || !quantity) return;
    setSaving("food");
    try {
      await addToToday(user.uid, { id: `scan_${product.code}_${Date.now()}`, name: product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase()) ? `${product.name} (${product.brand})` : product.name, meal, amount: quantity, unit: chosen.serving_description, calories: macros.calories, protein: macros.protein, carbs: macros.carbs, fat: macros.fat, ...(product.image ? { image: product.image } : {}) }, () => toast.error(`${product.name} could not sync. Please log it again.`));
      toast.success(`${product.name} logged to ${MEAL_CHOICES.find(choice => choice.id === meal)?.label.toLowerCase()}`); onDone();
    } catch { toast.error(`${product.name} could not be logged. Please try again.`); } finally { setSaving(""); }
  };
  const list = async () => {
    if (!user) return;
    setSaving("list");
    try { await addOrRaise(user.uid, await listGrocery(user.uid), item); setListed(true); toast.success(`${product.name} is on your grocery list`); }
    catch { toast.error("That could not be added to your list. Please try again."); } finally { setSaving(""); }
  };
  return <div className="space-y-5">
    <div className="flex items-center gap-4">
      <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white">{product.image ? <img src={product.image} alt="" className="h-full w-full object-contain" /> : <ShoppingBasket size={26} className="text-slate-400" />}</div>
      <div className="min-w-0"><h3 className="text-lg font-bold leading-snug">{product.name}</h3><p className="text-sm text-muted-foreground">{[product.brand, product.size].filter(Boolean).join(", ") || "No brand listed"}</p>{cost && <p className="mt-1 text-sm"><strong>{rand(cost.each)}</strong> <span className="text-muted-foreground">estimate</span></p>}</div>
    </div>
    {product.unsure && <p className="rounded-xl bg-tone-amber/10 p-3 text-sm">We're not certain about this one. If it doesn't match your pack, <button type="button" onClick={onWrong} className="font-semibold text-primary underline">add the right product</button>.</p>}
    {macros && canLog ? <div className="space-y-4 rounded-2xl border border-border p-4">
      <div className="grid grid-cols-4 gap-2 text-center">{[["kcal", macros.calories], ["protein", `${macros.protein} g`], ["carbs", `${macros.carbs} g`], ["fat", `${macros.fat} g`]].map(([label, value]) => <div key={label}><p className="text-lg font-bold tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
      <div className="flex gap-2">
        <div className="flex items-center rounded-xl border border-border"><button type="button" aria-label="Less" onClick={() => step(-0.5)} className="grid h-11 w-10 place-items-center"><Minus size={15} /></button><input aria-label="Amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} className="w-11 bg-transparent text-center font-semibold focus:outline-none" /><button type="button" aria-label="More" onClick={() => step(0.5)} className="grid h-11 w-10 place-items-center"><Plus size={15} /></button></div>
        <select aria-label="Serving" value={serving} onChange={event => setServing(Number(event.target.value))} className={field}>{product.servings.map((option, index) => <option key={option.serving_id} value={index}>{option.serving_description}</option>)}</select>
      </div>
      <div role="group" aria-label="Meal" className="grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1">{MEAL_CHOICES.map(choice => <button key={choice.id} type="button" aria-pressed={meal === choice.id} onClick={() => setMeal(choice.id)} className={`rounded-lg py-2 text-xs font-semibold ${meal === choice.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>{choice.label}</button>)}</div>
      <button type="button" className="member-action w-full" disabled={!!saving || !quantity} onClick={log}><Utensils size={16} />{saving === "food" ? "Saving…" : "Log to diary"}</button>
    </div> : !product.servings.length && <p className="text-sm text-muted-foreground">There are no nutrition figures for this product yet, so it can't be logged as food. <button type="button" onClick={onWrong} className="font-semibold text-primary underline">Add them from the label</button>.</p>}
    <div className="grid grid-cols-2 gap-2">{canList && <button type="button" className="member-action secondary" disabled={!!saving || listed} onClick={list}>{listed ? <Check size={16} /> : <ShoppingBasket size={16} />}{listed ? "On your list" : saving === "list" ? "Adding…" : "Add to grocery list"}</button>}<button type="button" className="member-action secondary" onClick={onDone}><ScanBarcode size={16} />Scan another</button></div>
    {product.from === "openfoodfacts" && <p className="text-xs text-muted-foreground">Product details from <a href={`https://world.openfoodfacts.org/product/${product.code}`} target="_blank" rel="noreferrer" className="underline">Open Food Facts</a>.</p>}
  </div>;
}

/** Scan, see what it is, then log it or put it on the shopping list. Used in Nutrition and in the grocery list. */
export default function ProductScan({ autoStart }: { autoStart?: boolean }) {
  const { user } = useAuth();
  const [code, setCode] = useState(""), [product, setProduct] = useState<Product | null>(null), [phase, setPhase] = useState<"scan" | "looking" | "found" | "new">("scan"), [error, setError] = useState(""), [saving, setSaving] = useState(false), [round, setRound] = useState(0);
  const latest = useRef("");
  const look = async (next: string) => {
    if (!user) return;
    latest.current = next; setCode(next); setError(""); setPhase("looking");
    try { const found = await findProduct(user.uid, next); if (latest.current !== next) return; setProduct(found); setPhase(found ? "found" : "new"); }
    catch (failure) { if (latest.current === next) { setError((failure as Error).message); setPhase("scan"); } }
  };
  const again = () => { latest.current = ""; setProduct(null); setPhase("scan"); setRound(value => value + 1); };
  const keep = async (made: Product) => {
    if (!user) return;
    setSaving(true);
    try { const save = saveMyProduct(user.uid, made); if (navigator.onLine) await save; else save.catch(() => {}); setProduct(made); setPhase("found"); }
    catch { toast.error("The product could not be saved. Please try again."); } finally { setSaving(false); }
  };
  if (phase === "found" && product) return <ProductCard key={product.code + product.from + product.servings.length} product={product} onDone={again} onWrong={() => setPhase("new")} />;
  if (phase === "new") return <div className="space-y-4"><NewProduct code={code} onSave={keep} saving={saving} /><button type="button" className="member-action secondary w-full" onClick={again}>Scan something else</button></div>;
  return <div className="space-y-3"><BarcodeCamera key={round} autoStart={autoStart} busy={phase === "looking"} onCode={look} />{phase === "looking" && <p role="status" className="text-center text-sm text-muted-foreground">Looking up {code}…</p>}{error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}</div>;
}
