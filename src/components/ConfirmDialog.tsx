import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

/** Asks before something that can't be undone. `danger` is for actions that remove saved things. */
export default function ConfirmDialog({ open, title, description, confirm, cancel = "Cancel", danger, onConfirm, onCancel, onOpenChange }: {
  open: boolean; title: string; description: string; confirm: string; cancel?: string; danger?: boolean; onConfirm: () => void; onCancel?: () => void; onOpenChange: (open: boolean) => void;
}) {
  return <AlertDialog open={open} onOpenChange={onOpenChange}>
    <AlertDialogContent className="member-shell max-w-md !min-h-0 rounded-2xl">
      <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel onClick={onCancel}>{cancel}</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm} className={danger ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}>{confirm}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
