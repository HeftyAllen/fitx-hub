import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import RouteArt from "@/components/run/RouteArt";
import LoadArt from "@/components/training/LoadArt";
import { gearFor } from "@/lib/equipment";
import { memberGreetingName } from "@/lib/member-identity";
import { readyWorkout } from "@/lib/ready-workouts";
import { deletePostPhotos, openers, postStats, social, socialError, uploadPostPhotos, type Me, type PostDetails, type PostKind } from "@/lib/social";

const field = "w-full rounded-xl border border-border bg-secondary px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50";
export const useSocialMe = () => { const { user } = useAuth(); return useQuery({ queryKey: ["social", user?.uid, "me"], queryFn: social.me, enabled: !!user, staleTime: 30_000, retry: 1 }); };

/** Nothing is visible to anyone until this is saved, and it says exactly what will be. */
export function JoinForm({ me, onDone }: { me?: Me; onDone?: () => void }) {
  const { user, userProfile } = useAuth(), client = useQueryClient(), editing = !!me?.joined, photo = userProfile?.photoURL || user?.photoURL || "";
  const [name, setName] = useState(me?.name ?? memberGreetingName(userProfile, user?.displayName) ?? ""), [bio, setBio] = useState(me?.bio ?? ""), [showPhoto, setShowPhoto] = useState(editing ? !!me?.photo : !!photo), [weekly, setWeekly] = useState(me?.weekly ?? false), [live, setLive] = useState(me?.live ?? false), [runs, setRuns] = useState(me?.runs ?? false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try { await social.join(name, bio, showPhoto ? photo : "", weekly, live, me?.routes ? runs : undefined); await client.invalidateQueries({ queryKey: ["social"] }); onDone?.(); }
    catch (failure) { setError(socialError(failure)); } finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="space-y-4 text-left">
    <label className="block space-y-1.5 text-sm font-medium">Name others will see<input className={field} value={name} minLength={2} maxLength={40} required onChange={event => setName(event.target.value)} /></label>
    <label className="block space-y-1.5 text-sm font-medium">About you <span className="font-normal text-muted-foreground">(optional)</span><input className={field} value={bio} maxLength={160} placeholder="Training for my first half marathon" onChange={event => setBio(event.target.value)} /></label>
    {photo && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={showPhoto} onChange={event => setShowPhoto(event.target.checked)} /><img src={photo} alt="" className="h-9 w-9 rounded-full object-cover" />Show my profile photo</label>}
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={weekly} onChange={event => setWeekly(event.target.checked)} /><span>Put me on the weekly board. It shows how many workouts I finished, nothing else.</span></label>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={live} onChange={event => setLive(event.target.checked)} /><span>Show when I'm training, so people can cheer me on. It shows the name of the workout while I'm busy with it.</span></label>
    {me?.routes && <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={runs} onChange={event => setRuns(event.target.checked)} /><span>Put me on the distance board. It shows how far I went on foot this week, never where.</span></label>}
    {!editing && <p className="text-xs leading-relaxed text-muted-foreground">Everyone in the community can see your name, what you post and your comments. Your weight, food and other logs stay private. Be kind, and leave whenever you like.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <button type="submit" disabled={busy} className="member-action w-full">{busy ? "Saving…" : editing ? "Save" : "Join the community"}</button>
  </form>;
}

export function Stats({ kind, details }: { kind: PostKind; details: PostDetails }) {
  const stats = postStats(kind, details);
  if (kind === "post") return null;
  const ready = readyWorkout(details.ready);
  if (kind === "run") return <div className="post-run"><RouteArt line={details.route} metres={details.distanceM} width={480} height={details.route ? 300 : 190} label={details.route ? "The shape of the route" : undefined} /><div><p className="text-lg font-bold leading-snug first-letter:uppercase">{details.title}</p><dl>{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div></div>;
  return <div className="post-win" data-kind={kind}>{kind === "record" && details.weightKg ? <LoadArt gear={gearFor({ equipment: "barbell", name: details.title })} weight={Math.min(400, Math.max(20, details.weightKg))} units="metric" /> : kind === "workout" ? <LoadArt gear={ready ? undefined : details.volumeKg ? "dumbbell" : "body"} equipment={ready?.exercises[0].equipment} name={ready?.exercises[0].name ?? details.title} weight={ready ? 40 : Math.min(50, (details.volumeKg ?? 0) / 100)} units="metric" /> : null}<div className="min-w-0 flex-1"><p className="text-lg font-bold leading-snug first-letter:uppercase">{details.title}</p>{stats.length > 0 && <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-3">{stats.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums">{value}</dd></div>)}</dl>}</div></div>;
}

/** Writes a post. Opened from the feed, or after a workout with the numbers already in it. */
export default function ShareDialog({ onClose, kind = "post", details, text = "", children }: { onClose: () => void; kind?: PostKind; details?: PostDetails; text?: string; children?: ReactNode }) {
  const { user } = useAuth(), client = useQueryClient(), { data: me, isLoading, error: meError } = useSocialMe();
  const [body, setBody] = useState(text), box = useRef<HTMLTextAreaElement>(null), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), picker = useRef<HTMLInputElement>(null), id = useRef(crypto.randomUUID()), uploaded = useRef<string[] | null>(null);
  const previews = useMemo(() => files.map(file => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);
  // Photos already uploaded for a post that never went out.
  const discard = () => { if (uploaded.current?.length) void deletePostPhotos(uploaded.current); uploaded.current = null; };
  const pick = (event: React.ChangeEvent<HTMLInputElement>) => { const chosen = [...event.target.files ?? []].filter(file => file.type.startsWith("image/")); event.target.value = ""; discard(); setFiles(list => [...list, ...chosen].slice(0, 4)); if (files.length + chosen.length > 4) setError("You can add up to 4 photos."); else setError(""); };
  const send = async () => {
    if (!user) return;
    setBusy(true); setError("");
    try {
      // Kept for a retry, so a dropped connection doesn't send the photos twice.
      uploaded.current ??= await uploadPostPhotos(user.uid, id.current, files);
      await social.post(id.current, kind, body, uploaded.current, details ?? {});
      await client.invalidateQueries({ queryKey: ["social"] }); toast.success("Shared with the community"); onClose();
    } catch (failure) { setError(socialError(failure)); } finally { setBusy(false); }
  };
  const open = me?.open && me.joined;
  return <Dialog open onOpenChange={value => { if (!value && !busy) { discard(); onClose(); } }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl">
    <DialogHeader><DialogTitle className="text-xl">{open ? kind === "post" ? "Share something" : "Share this" : "Join the community"}</DialogTitle><DialogDescription>{open ? "Everyone in the community can see your posts." : "Choose how you want to appear first."}</DialogDescription></DialogHeader>
    {isLoading ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading…</p> : meError || !me?.open ? <p role="alert" className="py-4 text-sm">The community can't be reached right now. Please try again later.</p> : !me.joined ? <JoinForm me={me} /> : <div className="space-y-4">
      {kind === "post" && !body && <div className="flex flex-wrap gap-2" aria-label="Ideas" role="group">{openers().map(([label, start]) => <button key={label} type="button" className="min-h-10 rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-primary/15" onClick={() => { setBody(start); requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(start.length, start.length); }); }}>{label}</button>)}</div>}
      <textarea ref={box} aria-label="Your post" autoFocus value={body} maxLength={1000} rows={4} onChange={event => setBody(event.target.value)} placeholder={kind === "workout" || kind === "run" ? "How did it go?" : "What's on your mind?"} className={`${field} resize-none`} />
      {details && <Stats kind={kind} details={details} />}
      {children}
      {previews.length > 0 && <div className="grid grid-cols-4 gap-2">{previews.map((url, index) => <div key={url} className="relative aspect-square overflow-hidden rounded-xl"><img src={url} alt={`Photo ${index + 1}`} className="h-full w-full object-cover" /><button type="button" disabled={busy} aria-label={`Remove photo ${index + 1}`} onClick={() => { discard(); setFiles(list => list.filter((_, at) => at !== index)); }} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white"><X size={14} /></button></div>)}</div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2"><input ref={picker} type="file" accept="image/*" multiple hidden onChange={pick} aria-label="Choose photos" /><button type="button" className="member-action secondary" disabled={busy || files.length >= 4} onClick={() => picker.current?.click()}><ImagePlus size={17} />Photos</button><button type="button" className="member-action flex-1" disabled={busy || (kind === "post" && !body.trim() && !files.length)} onClick={send}>{busy ? <><Loader2 size={16} className="animate-spin" />Sharing…</> : "Share"}</button></div>
    </div>}
  </DialogContent></Dialog>;
}
