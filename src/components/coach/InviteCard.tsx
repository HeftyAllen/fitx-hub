import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Maximize2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import QrCode from "./QrCode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useOnline } from "@/hooks/useOnline";
import { coachCodes, inviteText, joinLink, showCode } from "@/lib/coach-codes";

export async function copyText(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done); } catch { toast.error("Your browser blocked copying. Select the text and copy it yourself."); }
}
/** How a coach brings in their own people: a code to say out loud, a link to send and a square to scan. */
export default function InviteCard() {
  const { user, userProfile } = useAuth(), brand = useBrand(), online = useOnline(), store = useQueryClient(), key = ["coach-code", user?.uid];
  const { data, error, refetch } = useQuery({ queryKey: key, queryFn: () => coachCodes.mine(), enabled: !!user, staleTime: 36e5, retry: 1 });
  const [asking, setAsking] = useState(false), [big, setBig] = useState(false), [busy, setBusy] = useState(false);
  const change = async (action: "new" | "open" | "close", said: string) => { setBusy(true); try { store.setQueryData(key, await coachCodes.mine(action)); toast.success(said); } catch { toast.error("That did not save. Check your connection and try again."); } finally { setBusy(false); } };
  if (error) return <section className="workspace-card p-5"><h2 className="text-lg font-bold">Invite your people</h2><p className="mt-1 text-sm text-muted-foreground">Your invite code could not load.</p><Button variant="outline" className="mt-3" onClick={() => void refetch()}>Try again</Button></section>;
  const code = data?.code ?? "", link = joinLink(code), open = data?.open ?? true;
  return <section aria-label="Invite your people" aria-busy={!data} className="workspace-card overflow-hidden">
    <div className="grid items-center gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] md:p-6">
      <div className="min-w-0"><h2 className="text-lg font-bold">Invite your people</h2><p className="mt-1 max-w-md text-sm text-muted-foreground">{open ? "Send the link or give them the code. They connect to you by themselves, and new people can sign up with it too." : "Your code is switched off, so nobody new can connect to you. The members you have stay."}</p>
        <p aria-label="Your code" className={`mt-4 text-4xl font-black tabular-nums tracking-[.08em] ${open ? "" : "opacity-40 line-through"}`}>{code ? showCode(code) : "··· ···"}</p>
        <div className="mt-4 flex flex-wrap gap-2"><Button className="workspace-button gap-2" disabled={!code || !open} onClick={() => copyText(link, "Link copied")}><Copy size={16} />Copy link</Button>
          <Button variant="outline" className="gap-2" disabled={!code || !open} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(inviteText(brand.name, code, userProfile?.name || undefined))}`, "_blank", "noopener")}><MessageCircle size={16} />WhatsApp</Button></div></div>
      {code && open && <button type="button" onClick={() => setBig(true)} aria-label="Show the code full size" className="group relative mx-auto block w-36 rounded-xl sm:mx-0"><QrCode text={link} label="Square code that opens your invitation" className="w-full" /><span className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground group-hover:text-foreground"><Maximize2 size={12} />Show it bigger</span></button>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-secondary/30 px-5 py-3 md:px-6"><label className="flex cursor-pointer items-center gap-3 text-sm font-medium"><Switch checked={open} disabled={!code || busy || !online} onCheckedChange={on => change(on ? "open" : "close", on ? "People can use your code again" : "Your code is switched off")} />New people can join</label>
      <button type="button" disabled={!code || busy || !online} onClick={() => setAsking(true)} className="flex min-h-9 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"><RefreshCw size={14} />Get a new code</button></div>
    <ConfirmDialog open={asking} onOpenChange={setAsking} title="Get a new code?" description="The old code and link stop working straight away, also on anything you printed or posted. The members you have stay." confirm="Get a new code" onConfirm={() => void change("new", "Here is your new code")} />
    <Dialog open={big} onOpenChange={setBig}><DialogContent className="max-w-sm rounded-3xl text-center"><DialogTitle className="text-xl font-extrabold">Scan to train with {userProfile?.name?.split(" ")[0] || "me"}</DialogTitle><DialogDescription>Point your phone's camera at the square, or type the code in {brand.name}.</DialogDescription><QrCode text={link} label="Square code that opens your invitation" className="mx-auto w-full max-w-72" /><p className="text-4xl font-black tabular-nums tracking-[.08em]">{showCode(code)}</p></DialogContent></Dialog>
  </section>;
}
