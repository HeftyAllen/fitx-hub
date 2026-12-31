import { useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useOnline } from "@/hooks/useOnline";
import { coachCodes } from "@/lib/coach-codes";

export default function LeaveCoach({ assignment, coach }: { assignment: string; coach: string }) {
  const online = useOnline(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const leave = async () => { setBusy(true); try { await coachCodes.end(assignment); toast.success(`You're no longer connected with ${coach}`); } catch { toast.error("That did not save. Check your connection and try again."); setBusy(false); } };
  return <><button type="button" disabled={!online || busy} onClick={() => setOpen(true)} className="min-h-9 shrink-0 rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50">Leave coach</button>
    <ConfirmDialog open={open} onOpenChange={setOpen} title={`Stop training with ${coach}?`} description="Their programmes, recipes and groups close for you. They keep what you already shared with them. You can connect again later with their code." confirm="Leave coach" danger onConfirm={() => void leave()} /></>;
}
