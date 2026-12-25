import { useState } from "react";
import { motion } from "framer-motion";
import { BicepsFlexed, Flame, HandHeart, PartyPopper, type LucideIcon } from "lucide-react";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import type { Post, Reaction } from "@/lib/social";

const LOOK: [Reaction, string, LucideIcon, string][] = [["cheer", "Cheer", PartyPopper, "var(--tone-mint)"], ["fire", "Fire", Flame, "var(--tone-amber)"], ["strong", "Strong", BicepsFlexed, "var(--tone-rose)"], ["respect", "Respect", HandHeart, "var(--tone-violet)"]];
/** Four ways to say well done. The one you tap throws a few of itself in the air. */
export default function Reactions({ post, busy, onReact }: { post: Post; busy: boolean; onReact: (kind: Reaction | null) => void }) {
  const { motionEnabled } = useSessionMotion(), [burst, setBurst] = useState<{ kind: Reaction; key: number } | null>(null), counts = post.reactions ?? { cheer: post.cheers }, mine = post.reaction ?? (post.cheered ? "cheer" : null);
  return <div className="reactions" role="group" aria-label="React">{LOOK.map(([kind, label, Icon, tone]) => { const on = mine === kind, count = counts[kind] ?? 0;
    return <button key={kind} type="button" aria-pressed={on} aria-label={`${label}, ${count}`} disabled={busy} style={{ ["--tone" as string]: tone }} onClick={() => { if (!on && motionEnabled) setBurst({ kind, key: Date.now() }); onReact(on ? null : kind); }}>
      <motion.span key={String(on)} initial={motionEnabled && on ? { scale: .5, rotate: -22 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 11 }}><Icon size={20} aria-hidden="true" /></motion.span>{count > 0 && <b>{count}</b>}
      {burst?.kind === kind && <span key={burst.key} className="reaction-burst" aria-hidden="true">{[-26, -11, 6, 22, 34].map((x, index) => <motion.i key={x} initial={{ x: 0, y: 0, opacity: 1, scale: .5 }} animate={{ x, y: -44 - index % 3 * 16, opacity: 0, scale: 1.1, rotate: x * 2 }} transition={{ duration: .85 + index * .06, ease: "easeOut" }}><Icon size={17} /></motion.i>)}</span>}
    </button>; })}</div>;
}
