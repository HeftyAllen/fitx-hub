import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import CodeBox from "@/components/coach/CodeBox";
import LeaveCoach from "@/components/coach/LeaveCoach";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useRows } from "@/hooks/useRows";
import { collection, query, usingPostgres, where } from "@/lib/data/firestore";
import { db } from "@/lib/firebase";
import { cleanCode, coachCodes, dropInvitation, keepInvitation, type Invitation } from "@/lib/coach-codes";
import logoFallback from "@/assets/logo-mark.svg";

const Points = ({ yes, title, items }: { yes: boolean; title: string; items: string[] }) => <div><p className="text-sm font-bold">{title}</p><ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">{items.map(item => <li key={item} className="flex gap-2.5">{yes ? <Check size={17} className="mt-0.5 shrink-0 text-primary" /> : <X size={17} className="mt-0.5 shrink-0" />}{item}</li>)}</ul></div>;
const TROUBLE: Record<Exclude<Invitation["state"], "ready" | "joined">, [string, string]> = {
  unknown: ["That code doesn't work", "Check it with your coach. They may have changed it since they sent it to you."],
  wait: ["Too many tries", "Wait an hour, then try again with the right code from your coach."],
  self: ["This is your own code", "Send it to the people you train. They connect to you with it."],
  team: ["Team accounts can't have a coach", "Sign in with a member account to use this invitation."],
  full: ["You already have five coaches", "Leave one of them first, then open this invitation again."],
};

/** Opened from a coach's link, or by typing their code. Works on every plan, before and after signing up. */
export default function JoinCoach() {
  const { code: given } = useParams(), code = cleanCode(given ?? ""), navigate = useNavigate(), store = useQueryClient(), brand = useBrand(logoFallback);
  const { user, loading, needsOnboarding, profileError } = useAuth(), { getAccess, config } = useFeatureAccess(), library = getAccess("library");
  const ready = !loading && !!user && !needsOnboarding && !profileError;
  const [goal, setGoal] = useState(""), [busy, setBusy] = useState(false), [answer, setAnswer] = useState<Invitation | null>(null), [failed, setFailed] = useState(false);
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ["coach-invitation", code, user?.uid], queryFn: () => coachCodes.peek(code), enabled: ready && code.length === 6, staleTime: 6e4, gcTime: 0, retry: false });
  const mine = useRows(`join:${ready ? user?.uid : ""}`, () => ready && user ? query(collection(db, "coachAssignments"), where("memberId", "==", user.uid), where("status", "==", "active")) : null);
  useEffect(() => { if (code.length === 6 && !ready) keepInvitation(code); }, [code, ready]);
  const seen = answer ?? data, settled = !!seen && seen.state !== "ready";
  useEffect(() => { if (settled) dropInvitation(); }, [settled]);
  if (!usingPostgres) return <Navigate to="/" replace />;
  if (!loading && user && needsOnboarding) return <Navigate to="/onboarding" replace />;
  const join = async () => { setBusy(true); setFailed(false); try { const result = await coachCodes.join(code, goal); setAnswer(result); void store.invalidateQueries({ queryKey: ["coach-recipes"] }); } catch { setFailed(true); } finally { setBusy(false); } };
  const name = seen?.name || "your coach", locked = library.state !== "allowed" && !library.loading && !library.error, plan = library.policy.requiredPlan === "pro" ? config.membership.proName : config.membership.plusName;
  const home = <Link to="/" className="member-action secondary large w-full">Go to {brand.name}</Link>;
  const body = loading || (ready && code.length === 6 && !seen && !error) ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 size={18} className="animate-spin" />Opening your invitation…</p>
    : !user ? code.length === 6 ? <>
        <h1 className="text-3xl font-black leading-tight tracking-tight">You're invited to train with a coach</h1><p className="mt-3 text-muted-foreground">{brand.name} is where your coach shares your workouts, meals and classes. Create an account to see who invited you and to connect.</p>
        <div className="mt-6 space-y-2"><Link to={`/auth?signup=true&next=${encodeURIComponent(`/join/${code}`)}`} className="member-action large w-full">Create an account</Link><Link to={`/auth?next=${encodeURIComponent(`/join/${code}`)}`} className="member-action secondary large w-full">I have an account</Link></div></>
      : <><h1 className="text-3xl font-black leading-tight tracking-tight">Connect with your coach</h1><p className="mb-6 mt-3 text-muted-foreground">Type the six letters and numbers your coach gave you.</p><CodeBox autoFocus /></>
    : code.length !== 6 ? <>
        <h1 className="text-3xl font-black leading-tight tracking-tight">Connect with your coach</h1><p className="mb-6 mt-3 text-muted-foreground">Type the six letters and numbers your coach gave you.</p><CodeBox autoFocus />
        {mine.rows.length > 0 && <section className="mt-8 border-t border-border pt-5 text-left"><h2 className="text-sm font-bold">Your {mine.rows.length === 1 ? "coach" : "coaches"}</h2><ul className="mt-1 divide-y divide-border">{mine.rows.map(row => <li key={row.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate font-semibold">{row.coachName || "Your coach"}</span><LeaveCoach assignment={row.id} coach={row.coachName || "your coach"} /></li>)}</ul></section>}</>
    : error ? <><h1 className="text-2xl font-black tracking-tight">Your invitation could not open</h1><p className="mt-3 text-muted-foreground">Check your connection and try again.</p><div className="mt-6 space-y-2"><button type="button" disabled={isFetching} onClick={() => void refetch()} className="member-action large w-full">Try again</button>{home}</div></>
    : seen!.state === "joined" ? <>
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/15 text-primary"><Check size={32} /></span><h1 className="mt-4 text-3xl font-black leading-tight tracking-tight">You're connected with {name}</h1>
        <p className="mt-3 text-muted-foreground">{locked ? `${name} can plan for you now. Seeing what they share is part of ${plan}.` : `What ${name} shares with you will be in My coach.`}</p>
        <div className="mt-6 space-y-2">{locked ? <Link to="/membership?feature=library" className="member-action large w-full">See {plan}</Link> : <Link to="/coaching" className="member-action large w-full">Open My coach</Link>}<Link to="/dashboard" className="member-action secondary large w-full">Go to Today</Link></div></>
    : seen!.state !== "ready" ? <><h1 className="text-2xl font-black tracking-tight">{TROUBLE[seen!.state][0]}</h1><p className="mt-3 text-muted-foreground">{TROUBLE[seen!.state][1]}</p><div className="mt-6 space-y-4">{seen!.state === "unknown" && <CodeBox />}{home}</div></>
    : <>
        <h1 className="text-center text-3xl font-black leading-tight tracking-tight">Train with {name}?</h1>
        <div className="mt-6 grid gap-5 rounded-2xl bg-secondary/50 p-5 text-left"><Points yes title={`${name} will see`} items={["Your name and your goal", "Which of their programmes you finish", "The messages you send them"]} /><Points yes={false} title={`${name} won't see`} items={["Your weight, photos and measurements", "What you eat or train, unless you post it", "Your email address and payments"]} /></div>
        <label className="mt-5 block text-left text-sm font-semibold">What do you want to work on? <span className="font-normal text-muted-foreground">You can skip this.</span><input value={goal} onChange={event => setGoal(event.target.value)} maxLength={300} placeholder="Get stronger, run 5 km, lose 6 kg" className="mt-2 w-full rounded-2xl border border-border bg-secondary px-4 py-3 text-base font-normal focus:outline-none focus:ring-2 focus:ring-primary/50" /></label>
        {locked && <p className="mt-4 rounded-2xl border border-border p-4 text-left text-sm text-muted-foreground">You can connect now. Seeing what {name} shares with you is part of {plan}.</p>}
        {failed && <p role="alert" className="mt-4 text-sm text-destructive">That did not work. Check your connection and try again.</p>}
        <div className="mt-6 space-y-2"><button type="button" disabled={busy} onClick={join} className="member-action large w-full">{busy ? "Connecting…" : `Connect with ${name}`}</button><button type="button" onClick={() => { dropInvitation(); navigate("/dashboard", { replace: true }); }} className="member-action secondary large w-full">Not now</button></div></>;
  return <main id="main-content" className="member-shell flex min-h-screen flex-col items-center bg-background px-4 py-8 sm:justify-center">
    <Link to="/" aria-label={brand.name} className="mb-6 flex items-center gap-2.5 text-lg font-extrabold tracking-tight"><img src={brand.logo || logoFallback} alt="" className="h-9 w-9 object-contain" />{brand.name}</Link>
    <div className="member-card w-full max-w-md p-6 text-center sm:p-8">{body}</div></main>;
}
