import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Bookmark, CheckCircle2, Inbox, Search, Send, X } from "lucide-react";
import { toast } from "sonner";
import { addDoc, collection, doc, orderBy, query, serverTimestamp, updateDoc } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import { useOnline } from "@/hooks/useOnline";
import { teamError, useRows, type Row } from "@/hooks/useRows";
import { logActivity } from "@/lib/activity";
import { countOf } from "@/lib/units";
import { timestampMillis } from "@/lib/community";
import { ago } from "@/lib/social";
import { sectionLabel } from "@/components/admin/AdminLayout";
import AdminHeader from "@/components/admin/AdminHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Status = "open" | "pending" | "closed";
const STATUS: Record<Status, { tab: string; tone: string; empty: string }> = {
  open: { tab: "Needs a reply", tone: "amber", empty: "Everyone has been answered." },
  pending: { tab: "Waiting on member", tone: "blue", empty: "No conversations are waiting on a member." },
  closed: { tab: "Closed", tone: "mint", empty: "Nothing has been closed yet." },
};
const STARTERS = ["Thanks for getting in touch. I'm looking into this now and will write back as soon as I know more.", "Could you tell me which phone or computer you're using, and what you see on the screen when it happens?", "That's fixed now. Close the app, open it again, and let me know if anything still looks wrong."];
const KEY = "fitx-saved-replies";
const saved = (): string[] => { try { const list = JSON.parse(localStorage.getItem(KEY) || "null"); return Array.isArray(list) ? list.filter(item => typeof item === "string") : STARTERS; } catch { return STARTERS; } };
const waiting = (ticket: Row) => timestampMillis(ticket.lastMessageAt) || timestampMillis(ticket.createdAt);
const since = (millis: number) => { const text = millis ? ago(new Date(millis).toISOString()) : "just now"; return / (min|h|d)$/.test(text) ? `${text} ago` : text; };
const when = (value: unknown) => timestampMillis(value) ? ago(new Date(timestampMillis(value)).toISOString()) : "just now";

export default function AdminSupport() {
  const { user } = useAuth(), { role, canPerform } = useAdmin(), online = useOnline(), canReply = online && canPerform("reply-support");
  const tickets = useRows("tickets", () => query(collection(db, "supportTickets"), orderBy("createdAt", "desc")));
  const [params, setParams] = useSearchParams(), activeId = params.get("ticket") ?? "", open = (id: string) => setParams(id ? { ticket: id } : {}, { replace: !!activeId });
  const messages = useRows(`messages:${activeId}`, () => activeId ? query(collection(db, "supportTickets", activeId, "messages"), orderBy("createdAt", "asc")) : null);
  const [tab, setTab] = useState<Status>("open"), [search, setSearch] = useState(""), [reply, setReply] = useState(""), [busy, setBusy] = useState(false), [replies, setReplies] = useState(saved), [picking, setPicking] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const active = tickets.rows.find(ticket => ticket.id === activeId);
  useEffect(() => setReply(""), [activeId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.rows.length, activeId]);
  const count = (status: Status) => tickets.rows.filter(ticket => ticket.status === status).length;
  // Whoever has waited longest is first. Finished conversations show the newest first.
  const list = tickets.rows.filter(ticket => search ? `${ticket.subject} ${ticket.userEmail ?? ""}`.toLowerCase().includes(search.toLowerCase()) : ticket.status === tab).sort((a, b) => tab === "closed" || search ? waiting(b) - waiting(a) : waiting(a) - waiting(b));
  const keep = (next: string[]) => { setReplies(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* kept until this page closes */ } };

  async function send(close = false) {
    if (!reply.trim() || !active || !user || !canReply || busy) return;
    const words = reply.trim(); setBusy(true); setReply("");
    try {
      await addDoc(collection(db, "supportTickets", active.id, "messages"), { authorId: user.uid, authorRole: "admin", body: words, createdAt: serverTimestamp() }).catch(error => { setReply(old => old || words); throw error; });
      await updateDoc(doc(db, "supportTickets", active.id), { lastMessageAt: serverTimestamp(), status: close ? "closed" : "pending" });
      void logActivity("support.ticket.reply", { ticketId: active.id });
      toast.success(close ? "Reply sent and ticket closed" : "Reply sent");
    } catch (error) { toast.error(teamError(error, "Your reply could not be sent. Check your connection and try again.")); }
    finally { setBusy(false); }
  }
  async function move(status: Status) {
    if (!active || !canReply) return;
    try { await updateDoc(doc(db, "supportTickets", active.id), { status }); toast.success(status === "closed" ? "Ticket closed" : "Ticket reopened"); } catch (error) { toast.error(teamError(error, "The ticket could not be updated. Try again.")); }
  }
  const longest = tickets.rows.filter(ticket => ticket.status === "open").sort((a, b) => waiting(a) - waiting(b))[0];
  return <div className="space-y-5">
    <div className={active ? "hidden lg:block" : ""}><AdminHeader title={sectionLabel(role === "staff" ? "overview" : "support", role)}>{tickets.loading ? "Loading tickets…" : longest ? `${countOf(count("open"), "member")} ${count("open") === 1 ? "needs" : "need"} a reply. The first in line wrote ${since(waiting(longest))}.` : "Nobody is waiting for a reply."}</AdminHeader></div>
    {tickets.error && <p role="alert" className="text-sm text-destructive">Tickets could not load. Check your connection.</p>}
    <div className="grid grid-cols-1 gap-4 lg:h-[calc(100vh-230px)] lg:min-h-[480px] lg:grid-cols-[360px_minmax(0,1fr)]">
      <section aria-label="Tickets" className={`workspace-card min-h-0 flex-col overflow-hidden ${active ? "hidden lg:flex" : "flex"}`}>
        <div className="space-y-3 border-b border-border p-3">
          <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search tickets" className="pl-9" placeholder="Search subject or email" value={search} onChange={event => setSearch(event.target.value)} /></div>
          {!search && <div role="tablist" aria-label="Ticket status" className="flex gap-1">{(Object.keys(STATUS) as Status[]).map(id => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded-lg px-1 py-2 text-xs font-semibold ${tab === id ? "workspace-nav-active" : "text-muted-foreground hover:bg-secondary"}`}>{STATUS[id].tab} <span className="tabular-nums">{count(id)}</span></button>)}</div>}
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {list.map(ticket => <li key={ticket.id}><button onClick={() => open(ticket.id)} aria-current={ticket.id === activeId || undefined} data-tone={STATUS[ticket.status as Status]?.tone} className={`flex w-full gap-3 p-4 text-left transition-colors hover:bg-secondary/60 ${ticket.id === activeId ? "bg-secondary" : ""}`}>
            <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[hsl(var(--tone))]" /><span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><span className="truncate text-sm font-semibold">{ticket.subject}</span><span className="shrink-0 text-xs text-muted-foreground">{when(ticket.lastMessageAt ?? ticket.createdAt)}</span></span><span className="block truncate text-xs text-muted-foreground">{ticket.userEmail ?? "Member"}{search ? `, ${STATUS[ticket.status as Status]?.tab.toLowerCase()}` : ""}</span></span></button></li>)}
          {!tickets.loading && !list.length && <li className="px-6 py-14 text-center"><CheckCircle2 size={28} className="mx-auto workspace-accent" /><p className="mt-3 text-sm text-muted-foreground">{search ? "No tickets match that search." : STATUS[tab].empty}</p></li>}
        </ul>
      </section>
      <section aria-label="Conversation" className={`workspace-card min-h-0 flex-col overflow-hidden ${active ? "flex h-[calc(100vh-190px)] lg:h-auto" : "hidden lg:flex"}`}>
        {!active ? <div className="m-auto p-8 text-center"><Inbox size={30} className="mx-auto text-muted-foreground" /><p className="mt-3 text-sm text-muted-foreground">Choose a ticket to read it and reply.</p></div> : <>
          <div className="flex items-center gap-3 border-b border-border p-4"><Button size="icon" variant="ghost" className="shrink-0 lg:hidden" aria-label="Back to tickets" onClick={() => open("")}><ArrowLeft size={18} /></Button><div className="min-w-0 flex-1"><h2 className="truncate text-base font-bold">{active.subject}</h2><p className="truncate text-xs text-muted-foreground">{active.userEmail ?? "Member"}{active.category ? `, about ${String(active.category).toLowerCase()}` : ""}</p></div>
            <Button size="sm" variant="outline" disabled={!canReply} onClick={() => move(active.status === "closed" ? "open" : "closed")}>{active.status === "closed" ? "Reopen" : "Close"}</Button></div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {messages.loading ? <p role="status" className="text-sm text-muted-foreground">Loading messages…</p> : messages.error ? <p role="alert" className="text-sm text-destructive">Messages could not load. Check your connection.</p> : !messages.rows.length ? <p className="text-sm text-muted-foreground">No messages in this ticket yet.</p> : null}
            {messages.rows.map(message => { const team = message.authorRole === "admin"; return <div key={message.id} className={`flex ${team ? "justify-end" : ""}`}><div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm md:max-w-[70%] ${team ? "bg-primary text-primary-foreground" : "bg-secondary"}`}><p className="whitespace-pre-wrap break-words">{message.body}</p>{/^https:\/\//.test(message.attachmentURL ?? "") && <a href={message.attachmentURL} target="_blank" rel="noreferrer" className="mt-2 block"><img src={message.attachmentURL} alt="Attached by the member" className="max-h-56 rounded-xl object-contain" /></a>}<p className="mt-1 text-[11px] opacity-80">{message.createdAt?.toDate?.()?.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) ?? "Sending…"}</p></div></div>; })}
            <div ref={end} />
          </div>
          <form className="space-y-2 border-t border-border p-3" onSubmit={event => { event.preventDefault(); void send(); }}>
            <Textarea aria-label="Your reply" value={reply} disabled={!canReply} rows={3} maxLength={4000} placeholder={online ? "Write your reply" : "Reconnect to reply"} className="resize-none" onChange={event => setReply(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send(); } }} />
            <div className="flex flex-wrap items-center gap-2">
              <Popover open={picking} onOpenChange={setPicking}><PopoverTrigger asChild><Button type="button" size="sm" variant="ghost" className="gap-2"><Bookmark size={15} />Saved replies</Button></PopoverTrigger><PopoverContent align="start" className="workspace-shell w-[min(380px,90vw)] p-2" data-role={role}>
                <ul className="max-h-72 overflow-y-auto">{replies.map(text => <li key={text} className="flex items-start gap-1"><button type="button" className="min-w-0 flex-1 rounded-lg p-2.5 text-left text-sm hover:bg-secondary" onClick={() => { setReply(old => old.trim() ? `${old.trimEnd()}\n\n${text}` : text); setPicking(false); }}>{text}</button><Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`Delete saved reply: ${text.slice(0, 30)}`} onClick={() => keep(replies.filter(item => item !== text))}><X size={14} /></Button></li>)}</ul>
                <Button type="button" size="sm" variant="outline" className="mt-2 w-full" disabled={!reply.trim() || replies.includes(reply.trim())} onClick={() => { keep([...replies, reply.trim()]); toast.success("Reply saved on this device"); }}>Save what I've written</Button></PopoverContent></Popover>
              <span className="flex-1" /><Button type="button" size="sm" variant="outline" disabled={!canReply || busy || !reply.trim()} onClick={() => void send(true)}>Send and close</Button><Button type="submit" size="sm" className="gap-2" disabled={!canReply || busy || !reply.trim()}><Send size={14} />{busy ? "Sending…" : "Send"}</Button>
            </div></form></>}
      </section>
    </div>
  </div>;
}
