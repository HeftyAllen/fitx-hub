import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronRight, Loader2, Minus, Plus, ScanBarcode, Search, Share2, ShoppingBasket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import ProductScan from "@/components/nutrition/ProductScan";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { doc, getDoc, setDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { addOrRaise, addPlanToGrocery, AISLES, clearChecked, GROCERY_CATEGORIES, listUsual, removeGrocery, toggleGrocery, updateGrocery, watchGrocery, type GroceryItem, type Usual } from "@/lib/grocery";
import { basket, costOf, loadPrices, priceKey, savePrice, type Book } from "@/lib/grocery-costs";
import { about, findStaple, PRICE_MONTH, PRICE_SOURCE, rand } from "@/lib/sa-prices";
import { findProducts, readEntry, type ShopProduct } from "@/lib/sa-products";
import { countOf } from "@/lib/units";

const field = "w-full rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";
const STORES = ["Checkers", "Shoprite", "Pick n Pay", "Woolworths", "SPAR", "Boxer", "Food Lover's", "Makro"];
const title = (item: Pick<GroceryItem, "name" | "brand">) => item.brand && !item.name.toLowerCase().startsWith(item.brand.toLowerCase()) ? `${item.brand} ${item.name}` : item.name;
const failed = () => toast.error("That could not be saved. Check your connection and try again.");
const money = (text: string) => { const value = Number(text.replace(/[^\d.,]/g, "").replace(",", ".")); return Number.isFinite(value) && value > 0 ? value : undefined; };

/** One box for everything: type a few letters, "2 milk" or "500g mince". */
function AddBox({ onAdd, onScan, canScan }: { onAdd: (item: Omit<GroceryItem, "id" | "createdAt">) => void; onScan: () => void; canScan: boolean }) {
  const [text, setText] = useState(""), [picked, setPicked] = useState(-1), [open, setOpen] = useState(false), input = useRef<HTMLInputElement>(null);
  const entry = useMemo(() => readEntry(text), [text]), matches = useMemo(() => entry.name.length > 1 ? findProducts(entry.name) : [], [entry.name]);
  const finish = (item: Omit<GroceryItem, "id" | "createdAt">) => { onAdd(item); setText(""); setPicked(-1); setOpen(false); input.current?.focus(); };
  const choose = (product: ShopProduct) => finish({ name: product.name, brand: product.brand, qty: entry.size ?? product.size, category: product.category, count: entry.count, checked: false, source: "manual" });
  const typed = () => { if (entry.name) finish({ name: entry.name.slice(0, 120), qty: entry.size, category: findStaple(entry.name)?.category ?? matches[0]?.category ?? "other", count: entry.count, checked: false, source: "manual" }); };
  const list = open && entry.name.length > 1;
  return <div className="relative z-20">
    <form onSubmit={event => { event.preventDefault(); if (list && picked >= 0 && matches[picked]) choose(matches[picked]); else typed(); }} className="flex gap-2">
      <div className="relative min-w-0 flex-1"><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input ref={input} value={text} role="combobox" aria-expanded={list && matches.length > 0} aria-controls="grocery-matches" aria-autocomplete="list" aria-activedescendant={list && picked >= 0 ? `grocery-match-${picked}` : undefined} aria-label="Add an item" autoComplete="off" enterKeyHint="done" maxLength={140}
          placeholder="Milk, 2 bread…" className={`${field} !py-3.5 !pl-11`}
          onChange={event => { setText(event.target.value); setPicked(-1); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={event => { if (event.key === "ArrowDown" && matches.length) { event.preventDefault(); setPicked(value => (value + 1) % matches.length); } else if (event.key === "ArrowUp" && matches.length) { event.preventDefault(); setPicked(value => value <= 0 ? matches.length - 1 : value - 1); } else if (event.key === "Escape") setOpen(false); }} /></div>
      <button type="submit" disabled={!entry.name} aria-label="Add" className="member-action !px-4"><Plus size={18} /></button>
      {canScan && <button type="button" onClick={onScan} aria-label="Scan a barcode" className="member-action secondary !px-4"><ScanBarcode size={19} /></button>}
    </form>
    {list && matches.length > 0 && <ul id="grocery-matches" role="listbox" aria-label="Matching products" className="absolute inset-x-0 top-full mt-2 max-h-80 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-2xl">
      {matches.map((product, index) => { const cost = costOf({ ...product, qty: entry.size ?? product.size, checked: false, source: "manual" }); return <li key={`${product.brand}${product.name}${product.size}`} id={`grocery-match-${index}`} role="option" aria-selected={picked === index}>
        <button type="button" tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => choose(product)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${picked === index ? "bg-secondary" : "hover:bg-secondary"}`}>
          <span aria-hidden="true" className="text-xl">{AISLES[product.category]?.emoji}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{title(product)}</span><span className="block text-xs text-muted-foreground">{entry.count > 1 ? `${entry.count} × ` : ""}{entry.size ?? product.size}</span></span>
          {cost && <span className="text-sm tabular-nums text-muted-foreground">~{rand(cost.each * entry.count)}</span>}</button></li>; })}
    </ul>}
  </div>;
}

function ItemSheet({ item, book, onClose, onSave, onRemove }: { item: GroceryItem; book: Book; onClose: () => void; onSave: (change: Partial<GroceryItem>, price?: number, store?: string) => void; onRemove: () => void }) {
  const cost = costOf(item, book), paid = book[priceKey(item)];
  const [count, setCount] = useState(item.count ?? 1), [size, setSize] = useState(item.qty ?? ""), [category, setCategory] = useState(item.category ?? "other"), [price, setPrice] = useState(cost?.from === "you" ? cost.each.toFixed(2) : ""), [store, setStore] = useState(paid?.store ?? ""), [error, setError] = useState("");
  const submit = (event: React.FormEvent) => {
    event.preventDefault(); const value = money(price);
    if (price.trim() && (!value || value < 0.5 || value > 20000)) { setError("Enter the price for one, like 34.99."); return; }
    onSave({ count, qty: size.trim() || undefined, category, price: value }, value, store);
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 max-w-md rounded-3xl">
    <DialogHeader><DialogTitle className="pr-6 text-xl">{title(item)}</DialogTitle><DialogDescription>{cost ? cost.note : "No price yet. Add what you pay and FitX will remember it."}</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-center justify-between"><span className="text-sm font-medium">How many</span><div className="flex items-center rounded-xl border border-border"><button type="button" aria-label="One less" disabled={count <= 1} onClick={() => setCount(value => value - 1)} className="grid h-11 w-12 place-items-center disabled:opacity-30"><Minus size={16} /></button><span aria-live="polite" className="w-8 text-center font-bold tabular-nums">{count}</span><button type="button" aria-label="One more" disabled={count >= 99} onClick={() => setCount(value => value + 1)} className="grid h-11 w-12 place-items-center"><Plus size={16} /></button></div></div>
      <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Size<input className={field} value={size} maxLength={30} placeholder="2 L" onChange={event => setSize(event.target.value)} /></label><label className="space-y-1.5 text-sm font-medium">Aisle<select className={field} value={category} onChange={event => setCategory(event.target.value)}>{GROCERY_CATEGORIES.map(id => <option key={id} value={id}>{AISLES[id].label}</option>)}</select></label></div>
      <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Price for one (R)<input className={field} inputMode="decimal" value={price} placeholder={cost ? cost.each.toFixed(2) : "0.00"} onChange={event => { setPrice(event.target.value); setError(""); }} /></label><label className="space-y-1.5 text-sm font-medium">Shop<input className={field} list="grocery-stores" value={store} maxLength={40} placeholder="Optional" onChange={event => setStore(event.target.value)} /><datalist id="grocery-stores">{STORES.map(name => <option key={name} value={name} />)}</datalist></label></div>
      <p className="text-xs leading-relaxed text-muted-foreground">Prices you add improve the estimates. Other members only see a typical price once three people have added one, never who paid it.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2"><button type="button" onClick={onRemove} className="member-action secondary !text-destructive"><Trash2 size={16} />Remove</button><button type="submit" className="member-action flex-1">Save</button></div>
    </form></DialogContent></Dialog>;
}

export default function GroceryList() {
  const { user } = useAuth(), uid = user?.uid ?? null, { getAccess } = useFeatureAccess();
  const [items, setItems] = useState<GroceryItem[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(false), [book, setBook] = useState<Book>({}), [usual, setUsual] = useState<Usual[]>([]);
  const [budget, setBudget] = useState<number | undefined>(), [budgetText, setBudgetText] = useState<string | null>(null), [editing, setEditing] = useState<GroceryItem | null>(null), [scan, setScan] = useState(false), [adding, setAdding] = useState(false);

  useEffect(() => { if (!uid) return; setLoading(true); return watchGrocery(uid, rows => { setItems(rows); setLoading(false); setError(false); }, () => { setLoading(false); setError(true); }); }, [uid]);
  useEffect(() => { if (!uid) return; void listUsual(uid).then(setUsual).catch(() => {}); void getDoc(doc(db, "users", uid, "groceryUsual", "budget")).then(snap => setBudget(Number(snap.data()?.amount) || undefined)).catch(() => {}); }, [uid]);
  const keys = items.map(priceKey).sort().join("\n");
  const refreshPrices = useCallback(() => { void loadPrices(items).then(setBook).catch(() => { /* Official averages still show. */ }); }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(refreshPrices, [refreshPrices]);

  const open = items.filter(item => !item.checked), done = items.filter(item => item.checked), sums = basket(items, book);
  const aisles = GROCERY_CATEGORIES.map(id => ({ id, rows: open.filter(item => (AISLES[item.category ?? ""] ? item.category : "other") === id).sort((a, b) => a.name.localeCompare(b.name)) })).filter(group => group.rows.length);
  const again = usual.filter(row => !items.some(item => item.name.toLowerCase() === row.name.toLowerCase() && (item.brand ?? "") === (row.brand ?? ""))).slice(0, 10);

  const add = (item: Omit<GroceryItem, "id" | "createdAt">) => { if (uid) void addOrRaise(uid, items, item).catch(failed); };
  const tick = (item: GroceryItem) => { if (uid && item.id) void toggleGrocery(uid, item.id, !item.checked).catch(failed); };
  const remove = (item: GroceryItem) => { if (!uid || !item.id) return; setEditing(null); void removeGrocery(uid, item.id).catch(failed); const { id: _id, createdAt: _at, ...copy } = item; toast(`${title(item)} removed`, { action: { label: "Undo", onClick: () => add(copy) } }); };
  const save = async (item: GroceryItem, change: Partial<GroceryItem>, price?: number, store?: string) => {
    if (!uid || !item.id) return;
    setEditing(null);
    try { await updateGrocery(uid, item.id, change); if (price) { await savePrice({ ...item, ...change }, price, store); refreshPrices(); } } catch { failed(); }
  };
  const addPlan = async () => {
    if (!uid) return;
    setAdding(true);
    try {
      const { added, meals } = await addPlanToGrocery(uid);
      if (!meals) toast.info("No planned meals with ingredients are left this week. Generate a new plan in Nutrition first.");
      else toast.success(`${countOf(added, "item")} added for ${countOf(meals, "meal")}`);
    } catch { toast.error("Your meal plan could not be added. Reconnect and try again."); }
    finally { setAdding(false); }
  };
  const finish = async () => { if (!uid) return; try { await clearChecked(uid); setUsual(await listUsual(uid)); toast.success("Done. Your regular items are saved for next time."); } catch { failed(); } };
  const share = async () => {
    const text = `Shopping list\n${aisles.map(group => `\n${AISLES[group.id].label}\n${group.rows.map(item => `- ${(item.count ?? 1) > 1 ? `${item.count} × ` : ""}${title(item)}${item.qty ? ` (${item.qty})` : ""}`).join("\n")}`).join("\n")}`;
    try { if (navigator.share) await navigator.share({ title: "Shopping list", text }); else { await navigator.clipboard.writeText(text); toast.success("List copied. Paste it into any chat."); } }
    catch (reason) { if ((reason as Error).name !== "AbortError") toast.error("The list could not be shared."); }
  };
  const saveBudget = (event: React.FormEvent) => { event.preventDefault(); if (!uid || budgetText === null) return; const amount = money(budgetText); setBudget(amount); setBudgetText(null); void setDoc(doc(db, "users", uid, "groceryUsual", "budget"), { amount: amount ?? 0 }).catch(failed); };

  const row = (item: GroceryItem) => { const cost = costOf(item, book), count = item.count ?? 1; return <li key={item.id} className="flex items-center">
    <button type="button" onClick={() => tick(item)} aria-pressed={item.checked} aria-label={`${item.checked ? "Untick" : "Tick off"} ${item.name}`} className="grid h-14 w-14 shrink-0 place-items-center"><span className={`grid h-7 w-7 place-items-center rounded-full border-2 transition-colors ${item.checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>{item.checked && <Check size={15} strokeWidth={3} />}</span></button>
    <button type="button" onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pr-3 text-left">
      {item.image && <img src={item.image} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain" />}
      <span className={`min-w-0 flex-1 ${item.checked ? "text-muted-foreground line-through" : ""}`}><span className="block truncate text-[15px] font-semibold">{count > 1 && <span className="text-primary">{count} × </span>}{title(item)}</span>{item.qty && <span className="block text-xs text-muted-foreground">{item.qty}</span>}</span>
      <span className="shrink-0 text-right text-sm tabular-nums">{cost ? <span className={cost.from === "you" ? "font-semibold" : "text-muted-foreground"}>{cost.from === "you" ? "" : "~"}{rand(cost.each * count)}</span> : <span className="text-xs font-medium text-primary">Add price</span>}</span><ChevronRight size={15} className="shrink-0 text-muted-foreground" />
    </button></li>; };

  return <AppLayout><div className="mx-auto max-w-3xl space-y-6 px-4 py-6 pb-28 md:px-6">
    <MemberPageHeader eyebrow="Plan, shop, tick" title="Your grocery list" description="Type a few letters and pick a South African product. FitX sorts it by aisle and estimates the cost." actions={<>
      {getAccess("mealPlanner").state === "allowed" && <button onClick={addPlan} disabled={adding} className="member-action">{adding ? <Loader2 size={15} className="animate-spin" /> : <CalendarDays size={15} />}Add this week's meals</button>}
      {open.length > 0 && <button onClick={share} className="member-action secondary"><Share2 size={15} />Share</button>}</>} />
    <AddBox onAdd={add} onScan={() => setScan(true)} canScan={getAccess("barcode").state === "allowed"} />
    {again.length > 0 && <section aria-label="Buy again"><h2 className="mb-2 text-sm font-semibold text-muted-foreground">Buy again</h2><div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">{again.map(item => <button key={`${item.brand}${item.name}${item.qty}`} type="button" onClick={() => add({ name: item.name, brand: item.brand, qty: item.qty, category: item.category, checked: false, source: "manual" })} className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-sm font-medium hover:border-primary"><Plus size={14} className="text-primary" />{title(item)}</button>)}</div></section>}
    {items.length > 0 && <section aria-label="Estimated cost" className="member-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted-foreground">Your basket</p><p className="mt-1 text-3xl font-extrabold tracking-tight">{about(sums.total).replace("about", "About")}</p></div>
        {budgetText === null ? <button type="button" onClick={() => setBudgetText(budget ? String(budget) : "")} className="min-h-11 text-sm font-semibold text-primary">{budget ? `Budget ${about(budget).replace("about ", "")}` : "Set a budget"}</button>
          : <form onSubmit={saveBudget} className="flex gap-2"><input autoFocus aria-label="Grocery budget in rand" inputMode="decimal" value={budgetText} onChange={event => setBudgetText(event.target.value)} placeholder="1500" className={`${field} !w-28`} /><button className="member-action">Save</button></form>}</div>
      {budget ? <><div role="progressbar" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(sums.total / budget * 100))} className="mt-4 h-2 overflow-hidden rounded-full bg-secondary"><div className={`h-full rounded-full ${sums.total > budget ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.min(100, sums.total / budget * 100)}%` }} /></div><p className="mt-2 text-sm">{sums.total > budget ? `${about(sums.total - budget).replace("about ", "")} over your budget` : `${about(budget - sums.total).replace("about ", "")} left`}</p></> : null}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{sums.unpriced > 0 && `${countOf(sums.unpriced, "item")} without a price ${sums.unpriced === 1 ? "is" : "are"} not included. `}Estimates (~) use your own prices first, then {PRICE_SOURCE} averages for {PRICE_MONTH}. Shops and brands differ.</p>
    </section>}
    {loading ? <div role="status" className="flex justify-center py-12"><Loader2 className="animate-spin text-primary" /><span className="sr-only">Loading your list</span></div>
      : error ? <p role="alert" className="member-card p-6 text-sm">Your list could not load. Check your connection and open this page again.</p>
      : !items.length ? <div className="member-card p-10 text-center"><ShoppingBasket size={34} className="mx-auto mb-4 text-muted-foreground/50" /><h2 className="text-lg font-bold">Nothing on your list yet</h2><p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Type an item above, scan something from your cupboard, or add this week's planned meals.</p></div>
      : <div className="space-y-5">{aisles.map(group => <section key={group.id} aria-label={AISLES[group.id].label}><h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><span aria-hidden="true">{AISLES[group.id].emoji}</span>{AISLES[group.id].label}<span className="font-normal text-muted-foreground">{group.rows.length}</span></h2><ul className="member-card divide-y divide-border overflow-hidden">{group.rows.map(row)}</ul></section>)}
        {!open.length && <p className="member-card p-6 text-center text-sm font-semibold">Everything is in your trolley.</p>}
        {done.length > 0 && <section aria-label="In your trolley"><div className="mb-2 flex items-center justify-between gap-3"><h2 className="text-sm font-bold">In your trolley <span className="font-normal text-muted-foreground">{done.length}, {about(sums.trolley)}</span></h2><button type="button" onClick={finish} className="min-h-11 text-sm font-semibold text-primary">Clear checked</button></div><ul className="member-card divide-y divide-border overflow-hidden opacity-75">{done.map(row)}</ul></section>}</div>}
  </div>
  {editing && <ItemSheet key={editing.id} item={editing} book={book} onClose={() => setEditing(null)} onRemove={() => remove(editing)} onSave={(change, price, store) => void save(editing, change, price, store)} />}
  <Dialog open={scan} onOpenChange={setScan}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader><DialogTitle>Scan a product</DialogTitle><DialogDescription>Point your camera at the barcode on the pack.</DialogDescription></DialogHeader>{scan && <ProductScan autoStart />}</DialogContent></Dialog>
  </AppLayout>;
}
