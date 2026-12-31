import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCheck, SlidersHorizontal, X } from "lucide-react";
import { Mascot } from "@/components/BrandName";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { Inbox } from "@/hooks/useNotifications";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { GROUPS, howLong, type Group } from "@/lib/notices";
import "./notifications.css";

type Item = Inbox["items"][number];
function Row({ item, moving, onOpen, onClear }: { item: Item; moving: boolean; onOpen: () => void; onClear: () => void }) {
  const swiped = useRef(false), inside = <><span className="notice-face" data-tone={item.tone}>{item.face?.photo ? <img src={item.face.photo} alt="" /> : item.face ? <b aria-hidden="true">{item.face.name[0]?.toUpperCase()}</b> : <item.icon size={21} aria-hidden="true" />}{item.face && <i><item.icon size={12} strokeWidth={2.6} aria-hidden="true" /></i>}</span>
    <span className="notice-words">{!item.read && <span className="sr-only">New: </span>}<strong>{item.title}</strong>{item.text && <span>{item.text}</span>}<small>{howLong(item.at)}</small></span></>;
  // Swiping it away is the quick way on a phone. The cross does the same for everyone else.
  return <motion.li layout={moving ? "position" : false} exit={moving ? { opacity: 0, x: -80, transition: { duration: .18 } } : undefined} drag={moving ? "x" : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: .7, right: 0 }} dragSnapToOrigin onPointerDownCapture={() => { swiped.current = false; }} onDragStart={() => { swiped.current = true; }} onDragEnd={(_, info) => { if (info.offset.x < -110) onClear(); }}
    onClickCapture={event => { if (!swiped.current) return; event.preventDefault(); event.stopPropagation(); }} className={`notice ${item.read ? "" : "is-new"}`}>
    {item.to ? <Link to={item.to} draggable={false} onClick={onOpen}>{inside}</Link> : item.out ? <a href={item.out} target="_blank" rel="noopener noreferrer" draggable={false} onClick={onOpen}>{inside}</a> : <button type="button" onClick={onOpen}>{inside}</button>}
    <button type="button" className="notice-clear" aria-label={`Clear: ${item.title}`} onClick={onClear}><X size={17} /></button></motion.li>;
}

export default function NotificationCenter({ open, onClose, inbox }: { open: boolean; onClose: () => void; inbox: Inbox }) {
  const { items, unread, loading, failed, refresh } = inbox, { motionEnabled } = useSessionMotion(), [picked, setPicked] = useState<Group | "all">("all");
  // Whatever happened since the last look should be there when it opens.
  useEffect(() => { if (open) refresh(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the kinds there are. One kind needs no filter.
  const kinds = (Object.keys(GROUPS) as Group[]).filter(group => items.some(item => item.group === group)), group = picked !== "all" && kinds.includes(picked) ? picked : "all", shown = group === "all" ? items : items.filter(item => item.group === group);
  const parts = ([["New", shown.filter(item => !item.read)], ["Earlier", shown.filter(item => item.read)]] as const).filter(([, list]) => list.length);
  // Kept in here, because nothing outside an open panel can be tapped.
  const [undoing, setUndoing] = useState<{ words: string; back: () => void } | null>(null), undo = (words: string, back: () => void) => setUndoing({ words, back });
  useEffect(() => { if (!undoing) return; if (!open) { setUndoing(null); return; } const timer = setTimeout(() => setUndoing(null), 7000); return () => clearTimeout(timer); }, [undoing, open]);
  return <Sheet open={open} onOpenChange={value => { if (!value) onClose(); }}><SheetContent side="right" className="member-shell notices !w-full !max-w-none sm:!max-w-[430px]">
    <header><SheetTitle>Notifications</SheetTitle><SheetDescription>{loading ? "Checking what's new…" : unread ? `${unread} new` : items.length ? "You've seen everything" : "Nothing right now"}</SheetDescription></header>
    {(unread > 0 || kinds.length > 1) && <div className="notices-bar">
      {kinds.length > 1 && <div role="radiogroup" aria-label="Show" className="notices-kinds">{(["all", ...kinds] as const).map(id => <button key={id} type="button" role="radio" aria-checked={group === id} onClick={() => setPicked(id)}>{id === "all" ? "All" : GROUPS[id]}</button>)}</div>}
      {unread > 0 && <button type="button" className="notices-read" onClick={inbox.readAll}><CheckCheck size={17} aria-hidden="true" />Mark all as read</button>}</div>}
    <div className="notices-list">
      {loading ? <div role="status" aria-label="Loading your notifications" className="space-y-3">{[1, 2, 3].map(key => <div key={key} className="h-20 animate-pulse rounded-3xl bg-secondary" />)}</div>
        : failed && !items.length ? <div role="alert" className="notices-empty"><h3>These couldn't load</h3><p>Check your connection and try again.</p><button type="button" className="member-action mt-5" onClick={refresh}>Try again</button></div>
        : !items.length ? <div className="notices-empty"><Mascot className="notices-mascot" /><h3>All quiet</h3><p>You'll hear from us here when someone cheers for you, your coach sends something, or there's a workout planned for today.</p></div>
        : parts.map(([title, list]) => <section key={title} aria-label={title}>{parts.length > 1 && <h3>{title}</h3>}<ul><AnimatePresence initial={false}>{list.map(item => <Row key={item.id} item={item} moving={motionEnabled} onOpen={() => { inbox.read(item.id); if (item.to) onClose(); }} onClear={() => undo("Cleared", inbox.clear(item.id))} />)}</AnimatePresence></ul></section>)}
      {!loading && items.length > 1 && group === "all" && <button type="button" className="notices-clear" onClick={() => undo("All cleared", inbox.clearAll())}>Clear all</button>}</div>
    <footer><div role="status">{undoing && <p className="notices-undo"><span>{undoing.words}</span><button type="button" onClick={() => { undoing.back(); setUndoing(null); }}>Undo</button></p>}</div><Link to="/settings?section=notif" onClick={onClose}><SlidersHorizontal size={17} aria-hidden="true" />Choose what you hear about</Link></footer>
  </SheetContent></Sheet>;
}
