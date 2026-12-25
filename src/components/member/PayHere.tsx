import { useEffect, useRef, useState } from "react";
import { QrCode, Smartphone, XCircle } from "lucide-react";
import { rand } from "@/lib/money";
import { payments, WAYS, type Direct } from "@/lib/payments";

/** How often Paystack wants to be asked at most. */
const EVERY = 10_000;
export interface Waiting extends Direct { way: "capitec_pay" | "qr"; cents: number; phone?: string; started: number; until: number }
const clock = (ms: number) => { const left = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; };

/** Waits on our own screen while someone approves the payment in their banking app, and moves on by itself once it's paid. */
export function PayHere({ request, online, onPaid, onAgain, onBack }: { request: Waiting; online: boolean; onPaid: (reference: string) => void; onAgain: () => void; onBack: () => void }) {
  const { reference, way, cents, phone, image, started, until } = request, capitec = way === "capitec_pay";
  const [now, setNow] = useState(Date.now()), [failed, setFailed] = useState(false), [broken, setBroken] = useState(false), paid = useRef(onPaid), title = useRef<HTMLHeadingElement>(null), card = useRef<HTMLElement>(null); paid.current = onPaid;
  const left = until - now, late = left <= 0, state = failed ? "failed" : late ? "late" : "waiting";
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { title.current?.focus({ preventScroll: true }); card.current?.scrollIntoView({ block: "start" }); }, [state]);
  useEffect(() => {
    let over = false, asking = false, last = Date.now();
    const look = async () => {
      if (over || asking || document.hidden || Date.now() - last < EVERY - 500 || Date.now() > started + 20 * 60_000) return;
      asking = true; last = Date.now();
      // No answer is no news. The next look or Paystack's own message to us settles it.
      const status = await payments.confirm(reference).then(answer => answer.status, () => "pending"); asking = false;
      if (over || status === "pending") return; over = true; if (status === "paid") paid.current(reference); else setFailed(true);
    };
    // Coming back from the banking app is the moment they want to know.
    const timer = setInterval(() => void look(), 1000), back = () => void look(); document.addEventListener("visibilitychange", back);
    return () => { over = true; clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [reference, started]);

  const Icon = failed ? XCircle : capitec ? Smartphone : QrCode;
  return <section ref={card} aria-label="Payment" className="member-card scroll-mt-24 p-5 text-center sm:p-8">
    {state === "waiting" && capitec ? <div role="timer" aria-label="Time left to approve" className="relative mx-auto grid h-36 w-36 place-items-center">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 -rotate-90"><circle cx="50" cy="50" r="45" fill="none" strokeWidth="6" className="stroke-secondary" /><circle cx="50" cy="50" r="45" fill="none" strokeWidth="6" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - left / (until - started)} className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear" /></svg>
      <span className="text-3xl font-semibold tabular-nums">{clock(left)}</span>
    </div> : state === "waiting" && image && !broken ? <div className="mx-auto w-fit rounded-2xl border border-border bg-white p-4"><img src={image} alt="Payment code to scan" width={232} height={232} className="h-[232px] w-[232px] object-contain" onError={() => setBroken(true)} /></div>
      : <span className="member-tone-icon mx-auto" data-tone={failed ? "rose" : "amber"}><Icon size={22} /></span>}
    <h2 ref={title} tabIndex={-1} className="mt-6 text-2xl font-semibold tracking-tight outline-none">{failed ? "That payment didn't go through" : late ? capitec ? "The request ran out" : "This code has been open for a while" : capitec ? "Approve it in your Capitec app" : broken ? "The code couldn't be shown" : `Scan to pay ${rand(cents)}`}</h2>
    {state !== "waiting" ? <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{failed ? "You weren't charged. Try again, or choose another way to pay." : `We haven't seen your payment. If you ${capitec ? "approved" : "paid"} it, don't pay again. Your plan opens by itself as soon as the bank confirms.`}</p>
      : capitec ? <><p className="mt-2 text-sm text-muted-foreground">We sent a request for {rand(cents)} to {phone?.slice(0, 3)} ••• {phone?.slice(-4)}.</p>
        <ol className="mx-auto mt-6 max-w-sm space-y-3 text-left text-sm">{["Open your Capitec app", `Check that it says ${rand(cents)}, then approve`, "Come back here. Your plan opens by itself"].map((step, i) => <li key={step} className="flex items-center gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">{i + 1}</span>{step}</li>)}</ol></>
        : broken ? <p className="mt-2 text-sm text-muted-foreground">Choose another way to pay. You weren't charged.</p>
          : <><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Open SnapScan or your banking app and scan the code. Standard Bank, FNB, Nedbank, Capitec, Absa and RMB can all do it. Your plan opens by itself once you've paid.</p><p className="mx-auto mt-4 max-w-md rounded-xl bg-tone-amber/10 p-3.5 text-sm sm:hidden">You need a second screen for this one. If you only have this phone, Capitec Pay, Instant EFT or a card is easier.</p></>}
    <p role="status" className="mt-6 text-sm font-semibold">{state === "waiting" && !broken ? online ? "Waiting for your payment…" : "You're offline. We'll check again when you're back." : ""}</p>
    <div className="mt-5 flex flex-wrap justify-center gap-2.5">{(state !== "waiting" || broken) && <button className="member-action" disabled={!online} onClick={onAgain}>{capitec ? "Send it again" : "Get a new code"}</button>}<button className="member-action secondary" onClick={onBack}>Choose another way</button></div>
    {state === "waiting" && !broken && <p className="mt-3 text-xs text-muted-foreground">{capitec ? "Changing your mind? Decline the request in your app first, so you don't pay twice." : `Already paid with ${WAYS.qr}? Stay here while we check.`}</p>}
  </section>;
}
