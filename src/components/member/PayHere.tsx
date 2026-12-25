import { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Clock3, ScanLine, XCircle } from "lucide-react";
import { useSessionMotion } from "@/hooks/useSessionMotion";
import { rand } from "@/lib/money";
import { payments, type Direct } from "@/lib/payments";
import "./pay.css";

/** How often Paystack wants to be asked at most. */
const EVERY = 10_000;
export interface Waiting extends Direct { way: "capitec_pay" | "qr"; cents: number; phone?: string; started: number; until: number }
const clock = (ms: number) => { const left = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; };

/** A weight plate whose rim runs down with the time. Once it's paid, the rim fills and the hub becomes a tick. */
function PlateClock({ share, time, words, paid = false }: { share: number; time?: string; words: string; paid?: boolean }) {
  const id = useId().replace(/:/g, "");
  return <div className={`pay-plate ${!paid && share < .17 ? "is-short" : ""}`}>
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs><radialGradient id={`${id}-rubber`}><stop offset=".55" stopColor="#2b353f" /><stop offset=".8" stopColor="#1a2129" /><stop offset="1" stopColor="#0f1419" /></radialGradient><path id={`${id}-round`} d="M100 100 m-61 0 a61 61 0 1 1 122 0 a61 61 0 1 1 -122 0" /></defs>
      <circle cx="100" cy="100" r="97" fill={`url(#${id}-rubber)`} stroke="rgb(255 255 255 / .12)" /><circle cx="100" cy="100" r="86" fill="none" stroke="rgb(255 255 255 / .09)" strokeWidth="9" />
      <circle className="pay-plate-rim" cx="100" cy="100" r="86" fill="none" stroke="hsl(var(--tone))" strokeWidth="9" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - Math.max(.002, Math.min(1, share))} transform="rotate(-90 100 100)" />
      <g className="pay-plate-turn"><text fontSize="11.5" fontWeight="700" letterSpacing="2.2" fill="rgb(255 255 255 / .62)"><textPath href={`#${id}-round`} textLength="370">{words}</textPath></text></g>
      <circle cx="100" cy="100" r="50" fill="#10161c" stroke="hsl(var(--tone) / .5)" strokeWidth="2" />
    </svg>
    {paid ? <motion.span className="relative text-white" initial={{ scale: .3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 13 }}><Check size={54} strokeWidth={3.4} aria-hidden="true" /></motion.span> : <span className="pay-plate-time relative">{time}</span>}
  </div>;
}
/** Small plates thrown out from behind the big one. */
function Burst() {
  const bits = useState(() => Array.from({ length: 22 }, (_, i) => { const way = i / 22 * Math.PI * 2, far = 130 + Math.random() * 110; return { x: Math.cos(way) * far, y: Math.sin(way) * far, size: 9 + Math.random() * 13, colour: ["#c8202b", "#1c57d6", "#f0b400", "#178a49", "hsl(var(--tone))"][i % 5] }; }))[0];
  return <span aria-hidden="true" className="absolute left-1/2 top-1/2">{bits.map((bit, i) => <motion.i key={i} className="absolute rounded-full" style={{ width: bit.size, height: bit.size, border: `${bit.size / 3.2}px solid ${bit.colour}` }} initial={{ x: 0, y: 0, opacity: 1, scale: .4 }} animate={{ x: bit.x, y: bit.y, opacity: 0, scale: 1 }} transition={{ duration: 1.15, ease: [.15, .75, .3, 1] }} />)}</span>;
}

/** Waits on our own screen while someone approves the payment in their banking app, and moves on by itself once it's paid. */
export function PayHere({ request, plan, online, onPaid, onAgain, onBack }: { request: Waiting; plan: string; online: boolean; onPaid: (reference: string) => void; onAgain: () => void; onBack: () => void }) {
  const { reference, way, cents, phone, image, started, until } = request, capitec = way === "capitec_pay", { motionEnabled } = useSessionMotion();
  const [now, setNow] = useState(Date.now()), [end, setEnd] = useState<"paid" | "failed" | null>(null), [broken, setBroken] = useState(false), title = useRef<HTMLHeadingElement>(null), card = useRef<HTMLElement>(null);
  const left = until - now, state = end ?? (left <= 0 ? "late" : broken ? "broken" : "waiting");
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { title.current?.focus({ preventScroll: true }); card.current?.scrollIntoView({ block: "start" }); }, [state]);
  useEffect(() => {
    let over = false, asking = false, last = Date.now();
    const look = async () => {
      if (over || asking || document.hidden || Date.now() - last < EVERY - 500 || Date.now() > started + 20 * 60_000) return;
      asking = true; last = Date.now();
      // No answer is no news. The next look or Paystack's own message to us settles it.
      const status = await payments.confirm(reference).then(answer => answer.status, () => "pending" as const); asking = false;
      if (over || status === "pending") return; over = true; setEnd(status);
    };
    // Coming back from the banking app is the moment they want to know.
    const timer = setInterval(() => void look(), 1000), back = () => void look(); document.addEventListener("visibilitychange", back);
    return () => { over = true; clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [reference, started]);
  // A moment to enjoy it, then on to the plan.
  const go = useRef(onPaid); go.current = onPaid; useEffect(() => { if (end !== "paid") return; const wait = setTimeout(() => go.current(reference), motionEnabled ? 1900 : 700); return () => clearTimeout(wait); }, [end, reference, motionEnabled]);

  const [head, text] = { paid: ["You're in", `${plan} is open. Taking you there.`], failed: ["That payment didn't go through", "You weren't charged. Try again, or choose another way to pay."], broken: ["The code couldn't be shown", "You weren't charged. Get a new code, or choose another way to pay."],
    late: [capitec ? "The request ran out" : "This code has been open for a while", `We haven't seen your payment. If you ${capitec ? "approved" : "paid"} it, don't pay again. Your plan opens by itself as soon as the bank confirms.`],
    waiting: capitec ? ["Approve it in your Capitec app", `We sent a request for ${rand(cents)} to ${phone?.slice(0, 3)} ••• ${phone?.slice(-4)}.`] : [`Scan to pay ${rand(cents)}`, "SnapScan and most banking apps can read it: Standard Bank, FNB, Nedbank, Capitec, Absa and RMB."] }[state];
  const words = `FITX JOURNEY   ${rand(cents)}   ${plan.toUpperCase()}   `;
  return <section ref={card} aria-label="Payment" className={`pay-wait member-card scroll-mt-24 p-5 text-center sm:p-8 ${state === "failed" ? "pay-tone-rose" : state === "paid" ? "pay-tone-mint" : capitec ? "pay-tone-blue" : "pay-tone-violet"}`}>
    <div className="pay-stage">
      {state === "paid" ? <div className="relative">{motionEnabled && <Burst />}<PlateClock share={1} words={words} paid /></div>
        : state === "waiting" && capitec ? <><div className="pay-phone" aria-hidden="true"><div className="pay-phone-screen"><div className="pay-ask">Payment request<br />FitX Journey<b>{rand(cents)}</b><i>Approve</i></div></div></div><div role="timer" aria-label="Time left to approve"><PlateClock share={left / (until - started)} time={clock(left)} words={words} /></div></>
        : state === "waiting" ? <div className="pay-code"><div className="pay-code-paper"><img src={image} alt="Payment code to scan" width={224} height={224} onError={() => setBroken(true)} /></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M2 18 V8 Q2 2 8 2 H18 M82 2 H92 Q98 2 98 8 V18 M98 82 V92 Q98 98 92 98 H82 M18 98 H8 Q2 98 2 92 V82" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>{motionEnabled && <span className="pay-code-line" aria-hidden="true" />}</div>
        : <span className="pay-way-icon !h-20 !w-20">{state === "failed" ? <XCircle size={38} /> : state === "late" ? <Clock3 size={38} /> : <ScanLine size={38} />}</span>}
    </div>
    <h2 ref={title} tabIndex={-1} className="mt-7 text-balance text-[26px] font-bold leading-tight tracking-tight outline-none sm:text-3xl">{head}</h2>
    <p className="mx-auto mt-2 max-w-md text-[15px] text-muted-foreground">{text}</p>
    {state === "waiting" && capitec && <ol className="pay-steps">{["Open your Capitec app", `Check that it says ${rand(cents)}, then approve`, "Come back here. Your plan opens by itself"].map((step, i) => <li key={step}><span>{i + 1}</span>{step}</li>)}</ol>}
    {state === "waiting" && !capitec && <p className="mx-auto mt-4 max-w-md rounded-xl bg-tone-amber/10 p-3.5 text-sm sm:hidden">You need a second screen for this one. If you only have this phone, Capitec Pay, Instant EFT or a card is easier.</p>}
    <div role="status" className="mt-6">{state === "waiting" && <p className="pay-live">{online ? "Waiting for your payment…" : "You're offline. We'll check again when you're back."}</p>}</div>
    {state !== "paid" && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{state !== "waiting" && <button className="member-action large" disabled={!online} onClick={onAgain}>{capitec ? "Send it again" : "Get a new code"}</button>}<button className={`member-action secondary ${state === "waiting" ? "" : "large"}`} onClick={onBack}>Choose another way</button></div>}
    {state === "waiting" && <p className="mt-3 text-xs text-muted-foreground">{capitec ? "Changing your mind? Decline the request in your app first, so you don't pay twice." : "Already paid? Stay here while we check."}</p>}
  </section>;
}
