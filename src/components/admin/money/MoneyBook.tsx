import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download, Plus } from "lucide-react";
import Papa from "papaparse";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { teamError } from "@/hooks/useRows";
import { localDay } from "@/lib/coach-day";
import { KIND, METHOD, money, planName, rand, shortDay, type Entry, type EntryKind, type Method } from "@/lib/money";
import { WAYS, type Way } from "@/lib/payments";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import Choice from "../Choice";
import type { Money } from "./useMoney";

const PAGE = 50, how = (entry: Entry) => entry.provider === "manual" ? METHOD[entry.method as Method] ?? entry.method : `${WAYS[entry.method as Way] ?? "Card"} by Paystack${entry.provider === "paystack-test" ? ", test" : ""}`;
export default function MoneyBook({ data, onRecord }: { data: Money; onRecord: () => void }) {
  const { user } = useAuth(), { config } = useFeatureAccess(), [kind, setKind] = useState<EntryKind | "all">("all"), [cancel, setCancel] = useState<Entry | null>(null), [exporting, setExporting] = useState(false);
  const book = useInfiniteQuery({ queryKey: ["money", user?.uid, "book", kind], queryFn: ({ pageParam }) => money.list({ kind: kind === "all" ? undefined : kind, skip: pageParam, limit: PAGE }), initialPageParam: 0, getNextPageParam: (last, pages) => last.length === PAGE ? pages.length * PAGE : undefined });
  const entries = book.data?.pages.flat() ?? [];
  const what = (entry: Entry) => entry.kind === "cost" ? entry.note || "Cost" : `${entry.name || entry.note || "Not linked to a member"}${entry.plan ? `, ${planName(config, entry.plan)} for ${entry.months} ${entry.months === 1 ? "month" : "months"}` : entry.kind === "payment" && entry.provider !== "manual" && entry.note ? `, ${entry.note}` : ""}`;
  async function download() {
    setExporting(true);
    try {
      const all: Entry[] = []; for (let skip = 0; ; skip += 2000) { const page = await money.list({ kind: kind === "all" ? undefined : kind, skip, limit: 2000 }); all.push(...page); if (page.length < 2000) break; }
      // A leading = + - or @ would run as a formula in a spreadsheet, so those are kept as plain text.
      const csv = Papa.unparse(all.map(entry => ({ Day: entry.day, Type: KIND[entry.kind], Status: entry.status, Amount: ((entry.kind === "payment" ? 1 : -1) * entry.cents / 100).toFixed(2), Name: entry.name, Plan: entry.plan ? planName(config, entry.plan) : "", Months: entry.months ?? "", How: how(entry), Note: entry.note })), { escapeFormulae: /^[=+@\t\r]|^-(?!\d+(\.\d+)?$)/ });
      const link = document.createElement("a"), url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" })); link.href = url; link.download = `money-${localDay()}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) { toast.error(teamError(error, "The file could not be made. Try again.")); } finally { setExporting(false); }
  }
  async function remove() {
    if (!cancel) return;
    try { await money.cancel(cancel.id); toast.success("Entry cancelled"); await data.refresh(); } catch (error) { toast.error(teamError(error, "The entry could not be cancelled. Try again.")); }
    setCancel(null);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="w-full sm:w-96"><Choice<EntryKind | "all"> hideLabel label="Show" value={kind} options={[["all", "Everything"], ["payment", "Payments"], ["refund", "Refunds"], ["cost", "Costs"]]} onChange={setKind} /></div><div className="flex gap-2"><Button variant="outline" className="gap-2" disabled={exporting || !entries.length} onClick={() => void download()}><Download size={15} />{exporting ? "Preparing…" : "Download"}</Button><Button className="gap-2" onClick={onRecord}><Plus size={16} />Record money</Button></div></div>
    {entries.some(entry => entry.provider === "paystack-test") && <p className="rounded-xl bg-tone-amber/10 p-4 text-sm">Test payments aren't real money. They leave your book and totals as soon as you add your live Paystack key.</p>}
    <div className="workspace-card overflow-hidden">{book.isLoading ? <p role="status" className="p-6 text-sm text-muted-foreground">Opening the book…</p> : book.error ? <p role="alert" className="p-6 text-sm text-destructive">The money book could not load. Check your connection.</p> : !entries.length ? <div className="p-12 text-center"><p className="font-semibold">Nothing recorded yet</p><p className="mt-1 text-sm text-muted-foreground">Add cash and EFT payments, refunds and what you spend to run the gym.</p></div>
      : <ul className="divide-y divide-border">{entries.map(entry => { const off = entry.status !== "paid"; return <li key={entry.id} className="flex items-center gap-4 px-4 py-3 sm:px-5"><span className="w-14 shrink-0 text-xs text-muted-foreground">{shortDay(entry.day)}</span><span className="min-w-0 flex-1"><span className={`block truncate text-sm font-semibold ${off ? "text-muted-foreground" : ""}`}>{what(entry)}</span><span className="block truncate text-xs text-muted-foreground">{KIND[entry.kind]}, {how(entry)}{entry.kind !== "cost" && entry.name && entry.note ? `, ${entry.note}` : ""}{off ? `, ${entry.status}` : ""}</span></span>
        <span className={`shrink-0 text-sm font-bold tabular-nums ${off ? "text-muted-foreground line-through" : entry.kind === "payment" ? "text-tone-mint" : ""}`}>{entry.kind === "payment" ? "" : "−"}{rand(entry.cents)}</span>
        {entry.provider === "manual" && !off ? <Button size="sm" variant="ghost" aria-label={`Cancel ${KIND[entry.kind].toLowerCase()} of ${rand(entry.cents)}, ${what(entry)}`} onClick={() => setCancel(entry)}>Cancel</Button> : <span className="hidden w-[70px] sm:block" />}</li>; })}</ul>}
      {book.hasNextPage && <button className="w-full border-t border-border p-3 text-sm font-semibold text-primary" disabled={book.isFetchingNextPage} onClick={() => void book.fetchNextPage()}>{book.isFetchingNextPage ? "Loading…" : "Show older"}</button>}</div>
    <AlertDialog open={!!cancel} onOpenChange={open => !open && setCancel(null)}><AlertDialogContent className="workspace-shell"><AlertDialogHeader><AlertDialogTitle>Cancel this entry?</AlertDialogTitle><AlertDialogDescription>{cancel && `${rand(cancel.cents)}, ${what(cancel)}.`} It stays in the book marked as cancelled and stops counting towards your totals. {cancel?.plan ? "The member keeps their plan until you change it." : ""}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={event => { event.preventDefault(); void remove(); }}>Cancel entry</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
