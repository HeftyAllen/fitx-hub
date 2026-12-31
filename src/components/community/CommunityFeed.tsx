import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import RunMap from "@/components/run/RunMap";
import { decodeLine } from "@/lib/run/geo";
import { showDistance, SPORTS } from "@/lib/run/stats";
import { ArrowUp, Bell, Flag, Loader2, Map as MapIcon, MessageCircle, MoreHorizontal, PenLine, Play, Search, Send, Trash2, UserMinus, UserPlus, Users, UserX } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { countOf, plural } from "@/lib/units";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { readyWorkout } from "@/lib/ready-workouts";
import ProPrompt from "@/components/member/ProPrompt";
import { useLocked } from "@/hooks/useLocked";
import { ago, deletePostPhotos, leaveCommunity, social, socialError, type Person, type Post, type Reaction } from "@/lib/social";
import "./community.css";
import { Face } from "./Face";
import Pulse, { usePulse } from "./Pulse";
import Reactions from "./Reactions";
import ShareDialog, { JoinForm, Stats, useSocialMe } from "./ShareDialog";

const REASONS = ["Unkind or bullying", "Sexual or shocking", "Spam or a scam", "Dangerous advice", "Something else"];
const problem = (error: unknown) => toast.error(socialError(error));
function Comments({ post, onPerson, onChanged }: { post: Post; onPerson: (uid: string) => void; onChanged: () => void }) {
  const { user } = useAuth(), client = useQueryClient(), key = ["social", user?.uid, "comments", post.id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => social.comments(post.id) });
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), id = useRef(crypto.randomUUID());
  const refresh = () => { void client.invalidateQueries({ queryKey: key }); onChanged(); };
  const send = async (event: React.FormEvent) => { event.preventDefault(); if (!text.trim()) return; setBusy(true); try { await social.comment(id.current, post.id, text); id.current = crypto.randomUUID(); setText(""); refresh(); } catch (failure) { problem(failure); } finally { setBusy(false); } };
  return <div className="space-y-4 border-t border-border p-4 sm:px-5">
    {isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading comments…</p> : error ? <p role="alert" className="text-sm text-destructive">{socialError(error)}</p> : !data?.length ? <p className="text-sm text-muted-foreground">Be the first to say something.</p>
      : <ul className="space-y-4">{data.map(item => <li key={item.id} className="flex gap-3"><button type="button" onClick={() => onPerson(item.by.uid)} aria-label={`View ${item.by.name}`} className="self-start"><Face person={item.by} size={32} /></button><div className="min-w-0 flex-1"><p className="text-sm"><strong>{item.by.name}</strong> <span className="text-xs text-muted-foreground">{ago(item.at)}</span></p><p className="whitespace-pre-wrap break-words text-[15px]">{item.body}</p></div>
        {item.mine || post.mine ? <button type="button" aria-label={`Delete comment by ${item.by.name}`} className="grid h-9 w-9 place-items-center self-start text-muted-foreground hover:text-destructive" onClick={() => void social.remove(post.id, item.id).then(refresh, problem)}><Trash2 size={15} /></button> : <button type="button" aria-label={`Report comment by ${item.by.name}`} className="grid h-9 w-9 place-items-center self-start text-muted-foreground" onClick={() => void social.report(post.id, "Reported comment", item.id).then(() => toast.success("Thanks. A moderator will take a look."), problem)}><Flag size={14} /></button>}</li>)}</ul>}
    <form onSubmit={send} className="flex gap-2"><input value={text} onChange={event => setText(event.target.value)} maxLength={500} aria-label="Write a comment" placeholder="Say something kind" className="min-w-0 flex-1 rounded-full border border-border bg-secondary px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary/50" /><button type="submit" disabled={busy || !text.trim()} aria-label="Send comment" className="member-action !rounded-full !px-3.5">{busy ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}</button></form>
  </div>;
}

/** Only when the person chose to show it. The map loads when someone asks for it, not for every post that scrolls by. */
function SeeMap({ route, title }: { route: string; title: string }) {
  const [open, setOpen] = useState(false), points = useMemo(() => open ? decodeLine(route).map(place => ({ ...place, t: 0, d: 0 })) : [], [open, route]);
  return <><button type="button" className="member-action secondary w-full" onClick={() => setOpen(true)}><MapIcon size={16} />See it on the map</button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent className="member-shell !min-h-0 max-w-2xl rounded-3xl"><DialogHeader className="text-left"><DialogTitle>{title}</DialogTitle><DialogDescription>The start and the finish are left off on purpose.</DialogDescription></DialogHeader><RunMap points={points} ends={false} label={`Map of ${title}`} className="h-[55svh] rounded-2xl" /></DialogContent></Dialog>}</>;
}

function PostCard({ post, onPerson, open = false }: { post: Post; onPerson: (uid: string) => void; open?: boolean }) {
  const { user } = useAuth(), client = useQueryClient(), go = useNavigate(), ready = readyWorkout(post.details.ready), limited = useLocked("ready"), [asking, setAsking] = useState(false), [comments, setComments] = useState(open), [ask, setAsk] = useState<"delete" | "block" | "report" | null>(null);
  /** Shows the change at once everywhere this post is on screen, and puts it back if it failed. */
  const patch = (change: (post: Post) => Post | null) => {
    const apply = (list: Post[]) => list.flatMap(item => { if (item.id !== post.id) return [item]; const next = change(item); return next ? [next] : []; });
    client.setQueriesData<InfiniteData<Post[]>>({ queryKey: ["social", user?.uid, "feed"] }, data => data && { ...data, pages: data.pages.map(apply) });
    client.setQueriesData<Post | null>({ queryKey: ["social", user?.uid, "post", post.id] }, data => data ? change(data) : data);
  };
  const swap = (kind: Reaction | null) => (item: Post): Post => { const was = item.reaction ?? (item.cheered ? "cheer" : null), reactions = { ...(item.reactions ?? (item.cheers ? { cheer: item.cheers } : {})) }; if (was) reactions[was] = Math.max(0, (reactions[was] ?? 1) - 1); if (kind) reactions[kind] = (reactions[kind] ?? 0) + 1; return { ...item, reactions, reaction: kind, cheered: !!kind, cheers: item.cheers + (kind ? 1 : 0) - (was ? 1 : 0) }; };
  const cheer = useMutation({ mutationFn: (kind: Reaction | null) => social.react(post.id, kind), onMutate: kind => { const was = post.reaction ?? (post.cheered ? "cheer" as const : null); patch(swap(kind)); return was; }, onError: (error, _kind, was) => { patch(swap(was ?? null)); problem(error); } });
  const others = post.cheers - (post.cheered ? 1 : 0), names = (post.who ?? []).slice(0, others > 2 ? 1 : 2), more = others - names.length, liked = [...(post.cheered ? ["You"] : []), ...names], thanks = others > 0 && names.length ? `${liked.length > 1 && more <= 0 ? `${liked.slice(0, -1).join(", ")} and ${liked.at(-1)}` : liked.join(", ")}${more > 0 ? ` and ${countOf(more, "other")}` : ""}` : "";
  const follow = async () => { try { await social.follow(post.by.uid, !post.following); await client.invalidateQueries({ queryKey: ["social"] }); } catch (error) { problem(error); } };
  const remove = async () => { try { await social.remove(post.id); patch(() => null); void deletePostPhotos(post.photos); toast.success("Post deleted"); } catch (error) { problem(error); } };
  const block = async () => { try { await social.block(post.by.uid, true); await client.invalidateQueries({ queryKey: ["social"] }); toast.success(`You and ${post.by.name} won't see each other any more`); } catch (error) { problem(error); } };
  const report = async (reason: string) => { setAsk(null); try { await social.report(post.id, reason); toast.success("Thanks. A moderator will take a look."); } catch (error) { problem(error); } };
  return <article aria-label={`Post by ${post.by.name}`} className="member-card overflow-hidden">
    <header className="flex items-center gap-3 p-4 sm:px-5">
      <button type="button" onClick={() => onPerson(post.by.uid)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className={post.training ? "live-ring is-small" : ""}><Face person={post.by} /></span><span className="min-w-0"><strong className="block truncate text-[15px]">{post.by.name}</strong><span className="block text-xs text-muted-foreground">{post.kind === "workout" ? "Finished a workout, " : post.kind === "record" ? "Set a personal record, " : post.kind === "meal" ? "Shared a meal, " : post.kind === "run" ? `${SPORTS[post.details.sport ?? "run"].past}, ` : ""}{ago(post.at)}{post.training && <b className="text-primary">, training now</b>}</span></span></button>
      <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Post options" className="member-icon-button"><MoreHorizontal size={19} /></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="member-shell !min-h-0 w-52 [&_[role=menuitem]]:gap-3 [&_[role=menuitem]]:py-2.5">
        {post.mine ? <DropdownMenuItem className="text-destructive" onSelect={() => setAsk("delete")}><Trash2 size={16} />Delete post</DropdownMenuItem> : <><DropdownMenuItem onSelect={() => void follow()}>{post.following ? <UserMinus size={16} /> : <UserPlus size={16} />}{post.following ? "Unfollow" : "Follow"}</DropdownMenuItem><DropdownMenuItem onSelect={() => setAsk("report")}><Flag size={16} />Report</DropdownMenuItem><DropdownMenuItem className="text-destructive" onSelect={() => setAsk("block")}><UserX size={16} />Block</DropdownMenuItem></>}
      </DropdownMenuContent></DropdownMenu>
    </header>
    {post.photos.length > 0 && <div className="flex snap-x snap-mandatory overflow-x-auto bg-black scrollbar-hide" tabIndex={post.photos.length > 1 ? 0 : undefined} aria-label={post.photos.length > 1 ? `${post.photos.length} photos, scroll sideways` : undefined}>{post.photos.map((url, index) => <img key={url} src={url} loading="lazy" alt={`Photo ${index + 1} from ${post.by.name}`} className="aspect-[4/5] max-h-[640px] w-full shrink-0 snap-center object-cover sm:aspect-square" />)}</div>}
    {(post.body || post.kind !== "post") && <div className={`space-y-4 px-4 sm:px-5 ${post.photos.length ? "pt-4" : ""}`}>{post.body && <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{post.body}</p>}<Stats kind={post.kind} details={post.details} />{post.kind === "run" && post.details.place && post.details.route && <SeeMap route={post.details.route} title={post.details.title ?? "Route"} />}{ready && !post.mine && <button type="button" className="member-action secondary w-full" onClick={() => limited && ready.level !== "easy" ? setAsking(true) : go("/workout-session", { state: { plan: { id: ready.id, name: ready.name, exercises: ready.exercises } } })}><Play size={16} fill="currentColor" />Do this workout</button>}{asking && <ProPrompt feature="ready" title="Ready for something harder?" text="The easy workouts are free for every part of the body. The medium and hard ones come with a paid plan." onClose={() => setAsking(false)} />}</div>}
    {thanks && <p className="px-4 pt-3 text-sm text-muted-foreground sm:px-5">{thanks} liked this</p>}
    <footer className="mt-1 flex flex-wrap items-center justify-between gap-1 p-2 sm:px-3"><Reactions post={post} busy={cheer.isPending} onReact={kind => cheer.mutate(kind)} />
      <button type="button" aria-expanded={comments} onClick={() => setComments(value => !value)} className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary"><MessageCircle size={19} />{post.comments > 0 ? countOf(post.comments, "comment") : "Comment"}</button>
    </footer>
    {!comments && !!post.talk?.length && <button type="button" onClick={() => setComments(true)} aria-label={`Open ${countOf(post.comments, "comment")}`} className="block w-full space-y-1.5 px-4 pb-4 text-left text-[15px] sm:px-5">{post.talk.map(item => <span key={item.id} className="line-clamp-2 break-words"><strong className="mr-1.5">{item.by.name}</strong>{item.body}</span>)}</button>}
    {comments && <Comments post={post} onPerson={onPerson} onChanged={() => void social.one(post.id).then(fresh => { if (fresh) patch(() => fresh); }).catch(() => {})} />}
    <ConfirmDialog open={ask === "delete"} onOpenChange={value => { if (!value) setAsk(null); }} title="Delete this post?" description="Its photos, cheers and comments go too. This can't be undone." confirm="Delete" onConfirm={() => void remove()} />
    <ConfirmDialog open={ask === "block"} onOpenChange={value => { if (!value) setAsk(null); }} title={`Block ${post.by.name}?`} description="Neither of you will see the other's posts or comments. They won't be told. You can undo this in your community profile." confirm="Block" onConfirm={() => void block()} />
    <Dialog open={ask === "report"} onOpenChange={value => { if (!value) setAsk(null); }}><DialogContent className="member-shell !min-h-0 max-w-sm rounded-3xl"><DialogHeader><DialogTitle>What's wrong with this post?</DialogTitle><DialogDescription>Only moderators see your report.</DialogDescription></DialogHeader><div className="space-y-2">{REASONS.map(reason => <button key={reason} type="button" onClick={() => void report(reason)} className="member-action secondary w-full !justify-start">{reason}</button>)}</div></DialogContent></Dialog>
  </article>;
}

/** Tells you when others have posted since the list was loaded, instead of moving things under your finger. */
function FreshPosts({ since, onShow }: { since: string; onShow: () => Promise<unknown> }) {
  const { data } = usePulse(since), [busy, setBusy] = useState(false), count = data?.fresh ?? 0;
  return <AnimatePresence>{count > 0 && <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} className="sticky top-20 z-10 flex h-0 justify-center"><button type="button" disabled={busy} onClick={async () => { setBusy(true); await onShow(); setBusy(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="member-action -mt-1 h-11 !rounded-full shadow-xl"><ArrowUp size={16} />{countOf(count, "new post")}</button></motion.div>}</AnimatePresence>;
}

function PostList({ queryKey, load, onPerson, empty, watch = false }: { queryKey: unknown[]; load: (before?: string) => Promise<Post[]>; onPerson: (uid: string) => void; empty: React.ReactNode; watch?: boolean }) {
  const feed = useInfiniteQuery({ queryKey, queryFn: ({ pageParam }) => load(pageParam), initialPageParam: undefined as string | undefined, getNextPageParam: page => page.length < 15 ? undefined : page.at(-1)!.at, staleTime: 20_000, refetchOnWindowFocus: true });
  const end = useRef<HTMLDivElement>(null), { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  useEffect(() => { if (!hasNextPage || !end.current) return; const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: "600px" }); watch.observe(end.current); return () => watch.disconnect(); }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const posts = [...new Map(feed.data?.pages.flat().map(post => [post.id, post])).values()];
  if (feed.isLoading) return <div role="status" aria-label="Loading posts" className="space-y-5">{[1, 2].map(key => <div key={key} className="member-card space-y-4 p-5"><div className="flex items-center gap-3"><div className="h-11 w-11 animate-pulse rounded-full bg-secondary" /><div className="h-4 w-32 animate-pulse rounded bg-secondary" /></div><div className="h-56 animate-pulse rounded-2xl bg-secondary" /></div>)}</div>;
  if (feed.error) return <div role="alert" className="member-card p-7 text-center"><p className="text-sm">{socialError(feed.error)}</p><button type="button" className="member-action mt-4" onClick={() => void feed.refetch()}>Try again</button></div>;
  const fresh = watch && <FreshPosts since={posts[0]?.at ?? new Date(feed.dataUpdatedAt).toISOString()} onShow={feed.refetch} />;
  if (!posts.length) return <>{fresh}{empty}</>;
  return <div className="space-y-5">{fresh}{posts.map(post => <PostCard key={post.id} post={post} onPerson={onPerson} />)}<div ref={end} />{isFetchingNextPage && <p role="status" className="flex justify-center py-3"><Loader2 className="animate-spin text-primary" /></p>}</div>;
}

function FollowButton({ person, following }: { person: Person; following: boolean }) {
  const { user } = useAuth(), client = useQueryClient(), [busy, setBusy] = useState(false);
  return <button type="button" disabled={busy} aria-label={`${following ? "Unfollow" : "Follow"} ${person.name}`} className={`member-action !px-4 !py-2 ${following ? "secondary" : ""}`} onClick={async () => { setBusy(true); try {
    await social.follow(person.uid, !following);
    // Suggestions leave out people you follow, so a reload would make the person vanish under your finger.
    client.setQueriesData<{ uid: string; following: boolean }[]>({ queryKey: ["social", user?.uid, "people"] }, list => list?.map(item => item.uid === person.uid ? { ...item, following: !following } : item));
    await client.invalidateQueries({ queryKey: ["social"], predicate: query => query.queryKey[2] !== "people" });
  } catch (error) { problem(error); } finally { setBusy(false); } }}>{following ? "Following" : "Follow"}</button>;
}
function PersonDialog({ uid, onClose, onPerson, onEdit }: { uid: string; onClose: () => void; onPerson: (uid: string) => void; onEdit: () => void }) {
  const { user } = useAuth(), { data, isLoading, error } = useQuery({ queryKey: ["social", user?.uid, "person", uid], queryFn: () => social.person(uid) });
  return <Dialog open onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-xl gap-6 overflow-y-auto rounded-3xl">
    {isLoading ? <><DialogTitle className="sr-only">Profile</DialogTitle><DialogDescription>Loading profile…</DialogDescription></> : error || !data ? <><DialogTitle>Profile unavailable</DialogTitle><DialogDescription>{socialError(error)}</DialogDescription></> : <>
      <div className="flex items-start gap-4 pr-8"><Face person={data} size={72} /><div className="min-w-0 flex-1"><DialogTitle className="truncate text-xl">{data.name}</DialogTitle><DialogDescription className="mt-1 break-words">{data.bio || (data.me ? "Add a line about yourself." : "On a Kilojoy journey.")}</DialogDescription><p className="mt-3 flex flex-wrap gap-x-4 text-sm"><span><strong>{data.posts}</strong> {plural(data.posts, "post")}</span><span><strong>{data.followers}</strong> {plural(data.followers, "follower")}</span><span><strong>{data.follows}</strong> following</span></p></div></div>
      {data.me ? <button type="button" onClick={onEdit} className="member-action secondary">Edit profile</button> : <FollowButton person={data} following={data.following} />}
      <PostList queryKey={["social", user?.uid, "feed", "person", uid]} load={before => social.posts(uid, before)} onPerson={next => { if (next !== uid) onPerson(next); }} empty={<p className="rounded-2xl bg-secondary p-6 text-center text-sm text-muted-foreground">Nothing shared yet.</p>} /></>}
  </DialogContent></Dialog>;
}
function EditDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth(), client = useQueryClient(), { data: me } = useSocialMe(), { data: blocked } = useQuery({ queryKey: ["social", user?.uid, "blocked"], queryFn: social.blocked }), [leave, setLeave] = useState(false);
  return <Dialog open onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader><DialogTitle>Your community profile</DialogTitle><DialogDescription>What other members see. Your logs stay private.</DialogDescription></DialogHeader>
    {me?.joined && <JoinForm me={me} onDone={() => { toast.success("Profile saved"); onClose(); }} />}
    {!!blocked?.length && <section className="border-t border-border pt-4"><h3 className="mb-2 text-sm font-bold">Blocked</h3><ul className="space-y-2">{blocked.map(person => <li key={person.uid} className="flex items-center gap-3 text-sm"><Face person={person} size={32} /><span className="flex-1 truncate">{person.name}</span><button type="button" className="font-semibold text-primary" onClick={() => void social.block(person.uid, false).then(() => client.invalidateQueries({ queryKey: ["social"] }), problem)}>Unblock</button></li>)}</ul></section>}
    <button type="button" onClick={() => setLeave(true)} className="border-t border-border pt-4 text-left text-sm font-semibold text-destructive">Leave the community</button>
    <ConfirmDialog open={leave} onOpenChange={setLeave} title="Leave the community?" description="Your posts, photos, comments, cheers and followers are deleted. Your training and food logs are not touched." confirm="Leave and delete" onConfirm={() => void leaveCommunity(user!.uid).then(async () => { onClose(); await client.invalidateQueries({ queryKey: ["social"] }); toast.success("You've left the community"); }, problem)} />
  </DialogContent></Dialog>;
}
function NewsDialog({ onClose, onPerson, onPost }: { onClose: () => void; onPerson: (uid: string) => void; onPost: (id: string) => void }) {
  const { user } = useAuth(), client = useQueryClient(), { data, isLoading, error } = useQuery({ queryKey: ["social", user?.uid, "news"], queryFn: social.news, staleTime: 0, gcTime: 0 });
  useEffect(() => { if (data) void client.invalidateQueries({ queryKey: ["social", user?.uid, "me"] }); }, [data, client, user?.uid]);
  return <Dialog open onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[85vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader><DialogTitle>Activity</DialogTitle><DialogDescription>Cheers, comments and new followers.</DialogDescription></DialogHeader>
    {isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading…</p> : error ? <p role="alert" className="text-sm text-destructive">{socialError(error)}</p> : !data?.length ? <p className="rounded-2xl bg-secondary p-6 text-center text-sm text-muted-foreground">Nothing yet. Share something and it will show up here.</p>
      : <ul className="-mx-2">{data.map((item, index) => <li key={index}><button type="button" onClick={() => item.post ? onPost(item.post) : onPerson(item.by.uid)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-secondary"><Face person={item.by} size={38} /><span className="min-w-0 flex-1 text-sm"><strong>{item.by.name}</strong> {item.what === "cheer" ? "cheered your post" : item.what === "follow" ? "started following you" : item.what === "nudge" ? "cheered you on while you trained" : "commented"}{item.text && <span className="block truncate text-muted-foreground">{item.text}</span>}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(item.at)}</span></button></li>)}</ul>}
  </DialogContent></Dialog>;
}
function OnePost({ id, onClose, onPerson }: { id: string; onClose: () => void; onPerson: (uid: string) => void }) {
  const { user } = useAuth(), { data, isLoading } = useQuery({ queryKey: ["social", user?.uid, "post", id], queryFn: () => social.one(id) });
  return <Dialog open onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-xl overflow-y-auto rounded-3xl pt-12"><DialogTitle className="sr-only">Post</DialogTitle><DialogDescription className="sr-only">One post and its comments</DialogDescription>{isLoading ? <p role="status" className="text-sm">Loading…</p> : data ? <PostCard post={data} onPerson={onPerson} open /> : <p className="text-sm">This post is no longer here.</p>}</DialogContent></Dialog>;
}
/** How far everyone went on foot since Monday, and who went furthest. Distances only, never places. */
function FarBoard({ joined, onPerson }: { joined: boolean; onPerson: (uid: string) => void }) {
  const { user } = useAuth(), client = useQueryClient(), { data } = useQuery({ queryKey: ["social", user?.uid, "runs"], queryFn: social.runs, staleTime: 60_000 }), { data: me } = useSocialMe(), [busy, setBusy] = useState(false); if (!data) return null;
  const join = async () => { if (!me) return; setBusy(true); try { await social.join(me.name!, me.bio ?? "", me.photo ?? "", !!me.weekly, !!me.live, true); await client.invalidateQueries({ queryKey: ["social"] }); toast.success("You're on the board"); } catch (error) { problem(error); } finally { setBusy(false); } }, top = data.list[0]?.metres ?? 1;
  return <section className="member-card p-5" aria-label="Distance this week"><h2 className="font-bold">On foot this week</h2><p className="far-total"><strong>{showDistance(data.metres, "metric", data.metres < 100_000 ? 1 : 0)}</strong> km together</p>
    {data.list.length > 0 && <ol className="far-list">{data.list.map((person, index) => <li key={person.uid}><button type="button" onClick={() => onPerson(person.uid)} aria-label={`${index + 1}. ${person.me ? "You" : person.name}, ${showDistance(person.metres, "metric", 1)} km`}><Face person={person} size={34} /><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><strong className="truncate">{person.me ? "You" : person.name}</strong><span className="shrink-0 tabular-nums">{showDistance(person.metres, "metric", 1)} km</span></span><i style={{ width: `${Math.max(4, person.metres / top * 100)}%` }} /></span></button></li>)}</ol>}
    {!joined && <button type="button" className="member-action secondary mt-4 w-full" disabled={busy} onClick={() => void join()}>Put me on the board</button>}{!joined && <p className="mt-2 text-xs text-muted-foreground">Shows your name and how far you went this week. Never where.</p>}</section>;
}
function Discover({ onPerson }: { onPerson: (uid: string) => void }) {
  const { user } = useAuth(), [text, setText] = useState(""), [query, setQuery] = useState("");
  useEffect(() => { const wait = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(wait); }, [text]);
  const people = useQuery({ queryKey: ["social", user?.uid, "people", query], queryFn: () => social.people(query), staleTime: 60_000 }), week = useQuery({ queryKey: ["social", user?.uid, "week"], queryFn: social.week, staleTime: 60_000 }), { data: me } = useSocialMe();
  return <aside className="space-y-5">
    {me?.routes && <FarBoard joined={!!me.runs} onPerson={onPerson} />}
    {!!week.data?.length && <section className="member-card p-5" aria-label="This week's board"><h2 className="font-bold">Most workouts this week</h2>
      <ol className="podium">{week.data.slice(0, 3).map((person, index) => <li key={person.uid} data-place={index + 1}><button type="button" onClick={() => onPerson(person.uid)} aria-label={`${index + 1}. ${person.me ? "You" : person.name}, ${countOf(person.workouts, "workout")}`}><Face person={person} size={index ? 44 : 56} /><strong>{person.me ? "You" : person.name.split(" ")[0]}</strong><span>{person.workouts}</span></button></li>)}</ol>
      {week.data.length > 3 && <ol start={4} className="mt-3 space-y-1">{week.data.slice(3).map((person, index) => <li key={person.uid}><button type="button" onClick={() => onPerson(person.uid)} className={`-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl p-2 text-left text-sm hover:bg-secondary ${person.me ? "font-bold" : ""}`}><span className="w-4 text-center tabular-nums text-muted-foreground">{index + 4}</span><Face person={person} size={30} /><span className="min-w-0 flex-1 truncate">{person.me ? "You" : person.name}</span><span className="tabular-nums">{countOf(person.workouts, "workout")}</span></button></li>)}</ol>}</section>}
    <section className="member-card p-5"><h2 className="font-bold">Find people</h2><div className="relative mt-3"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" /><input value={text} onChange={event => setText(event.target.value)} aria-label="Find people by name" placeholder="Search by name" maxLength={40} className="w-full rounded-xl border border-border bg-secondary py-2.5 pl-10 pr-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50" /></div>
      {people.data?.length ? <ul className="mt-3 space-y-3">{people.data.slice(0, query ? 20 : 5).map(person => <li key={person.uid} className="flex items-center gap-3"><button type="button" onClick={() => onPerson(person.uid)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Face person={person} size={38} /><span className="min-w-0"><strong className="block truncate text-sm">{person.name}</strong>{person.bio && <span className="block truncate text-xs text-muted-foreground">{person.bio}</span>}</span></button><FollowButton person={person} following={person.following} /></li>)}</ul> : !people.isLoading && <p className="mt-3 text-sm text-muted-foreground">{query ? "Nobody by that name." : "No one new to suggest. More members show up here as they join."}</p>}</section>
  </aside>;
}

export default function CommunityFeed() {
  const { user } = useAuth(), { data: me, isLoading, error, refetch } = useSocialMe();
  const [tab, setTab] = useState<"everyone" | "following" | "people">("everyone"), [share, setShare] = useState(false), [person, setPerson] = useState(""), [edit, setEdit] = useState(false), [news, setNews] = useState(false), [post, setPost] = useState("");
  // Beside the feed there is room to find people. On a phone that gets its own tab, since the feed has no end to scroll past.
  const wide = useMediaQuery("(min-width: 1024px)"), shown = wide && tab === "people" ? "everyone" : tab;
  // A notification opens the post or the person it is about.
  const [params, setParams] = useSearchParams(), askedPost = params.get("post"), askedPerson = params.get("person");
  useEffect(() => { if (!askedPost && !askedPerson) return; if (askedPost) setPost(askedPost); else setPerson(askedPerson!); setParams({}, { replace: true }); }, [askedPost, askedPerson, setParams]);
  const show = (uid: string) => { setNews(false); setPost(""); setPerson(uid); };
  if (isLoading) return <p role="status" className="py-12 text-center text-sm text-muted-foreground">Opening the community…</p>;
  if (error || !me?.open) return <div role="alert" className="member-card p-8 text-center"><p>The community can't be reached right now.</p><button type="button" className="member-action mt-4" onClick={() => void refetch()}>Try again</button></div>;
  if (!me.joined) return <section aria-labelledby="join-title" className="member-card mx-auto max-w-lg p-6 text-center sm:p-9"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><Users size={30} /></span><h2 id="join-title" className="mt-5 text-2xl font-extrabold tracking-tight">Train with company</h2><p className="mb-7 mt-2 text-muted-foreground">Share workouts, photos and wins. Follow people, cheer them on and get cheered back.</p><JoinForm me={me} /></section>;
  return <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div className="mx-auto w-full max-w-xl space-y-5">
      <Pulse weekly={!!me.weekly} live={!!me.live} onPerson={show} onJoinIn={() => setEdit(true)} />
      <div className="member-card flex items-center gap-3 p-3"><button type="button" onClick={() => setPerson(user!.uid)} aria-label="Your community profile"><Face person={{ name: me.name!, photo: me.photo ?? "" }} /></button><button type="button" onClick={() => setShare(true)} className="flex h-11 flex-1 items-center gap-2 rounded-full bg-secondary px-4 text-left text-sm text-muted-foreground hover:text-foreground"><PenLine size={16} />Share something</button><button type="button" onClick={() => setNews(true)} aria-label={me.unseen ? `Activity, ${me.unseen} new` : "Activity"} className="member-icon-button relative"><Bell size={19} />{!!me.unseen && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">{me.unseen > 99 ? "99+" : me.unseen}</span>}</button></div>
      <div role="tablist" aria-label="Posts" className={`grid rounded-2xl bg-secondary p-1 ${wide ? "grid-cols-2" : "grid-cols-3"}`}>{(wide ? ["everyone", "following"] as const : ["everyone", "following", "people"] as const).map(id => <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => setTab(id)} className={`rounded-xl py-2.5 text-sm font-semibold ${shown === id ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{{ everyone: "Everyone", following: "Following", people: "People" }[id]}</button>)}</div>
      {shown === "people" ? <Discover onPerson={show} /> : <PostList watch={shown === "everyone"} key={shown} queryKey={["social", user?.uid, "feed", shown]} load={before => social.feed(shown, before)} onPerson={show} empty={<div className="member-card p-9 text-center"><h2 className="text-lg font-bold">{shown === "following" ? "Follow someone to fill this up" : "Be the first to share"}</h2><p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">{shown === "following" ? "Find people by name, or look through everyone's posts." : "A photo, a win, a question. Someone has to start."}</p><button type="button" className="member-action mt-5" onClick={() => shown === "following" ? setTab("everyone") : setShare(true)}>{shown === "following" ? "See everyone" : "Share something"}</button></div>} />}
    </div>
    {wide && <Discover onPerson={show} />}
    {share && <ShareDialog onClose={() => setShare(false)} />}{person && <PersonDialog key={person} uid={person} onClose={() => setPerson("")} onPerson={setPerson} onEdit={() => { setPerson(""); setEdit(true); }} />}{edit && <EditDialog onClose={() => setEdit(false)} />}
    {news && <NewsDialog onClose={() => setNews(false)} onPerson={show} onPost={id => { setNews(false); setPost(id); }} />}{post && <OnePost id={post} onClose={() => setPost("")} onPerson={show} />}
  </div>;
}

/** For the team: what members reported in the feed. */
export function FeedReports() {
  const client = useQueryClient(), { user } = useAuth(), { data, error } = useQuery({ queryKey: ["social", user?.uid, "reports"], queryFn: social.reports, refetchInterval: 60_000 });
  const resolve = async (id: string, hide: boolean) => { try { await social.resolve(id, hide); toast.success(hide ? "Hidden from everyone" : "Kept. The report is closed."); await client.invalidateQueries({ queryKey: ["social"] }); } catch (failure) { problem(failure); } };
  return <section aria-label="Reported posts" className="member-card p-5"><h2 className="text-lg font-bold">Reported posts {data?.length ? <span className="text-primary">{data.length}</span> : null}</h2>
    {error ? <p role="alert" className="mt-2 text-sm text-destructive">Reports could not load.</p> : !data?.length ? <p className="mt-2 text-sm text-muted-foreground">Nothing to review. Reports from the community feed show up here.</p>
      : <ul className="mt-4 divide-y divide-border">{data.map(item => <li key={item.id} className="flex flex-wrap items-start gap-4 py-4">{item.photos[0] && <img src={item.photos[0]} alt="Reported" className="h-20 w-20 rounded-xl object-cover" />}<div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.reason}</p><p className="mt-1 break-words text-sm">{item.by.name}: {item.body || "(photo)"}</p><p className="mt-1 text-xs text-muted-foreground">{item.comment ? "Comment" : "Post"}, reported {new Date(item.at).toLocaleString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p></div><div className="flex gap-2"><button type="button" className="member-action secondary" onClick={() => void resolve(item.id, false)}>Keep</button><button type="button" className="member-action" onClick={() => void resolve(item.id, true)}>Hide</button></div></li>)}</ul>}</section>;
}
