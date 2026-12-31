import { useState } from "react";
import { DatabaseZap } from "lucide-react";
import { getApp } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { auth, db } from "@/lib/firebase";
import { usingPostgres } from "@/lib/data/firestore";
import { moveEverything, type MoveReport } from "@/lib/data/move";
import { databaseCall } from "@/lib/data/live";

/** Brings over what is still only in Firestore. Goes once nobody uses the old version any more. */
export default function AdminMoveData() {
  const { user } = useAuth();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<MoveReport | null>(null);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setReport(null); setError("");
    try { setReport(await moveEverything(usingPostgres ? getFirestore(getApp()) : db as Firestore, databaseCall(auth), setStatus)); setStatus("Finished."); }
    catch (failure) { setError((failure as { code?: string }).code === "permission-denied" ? "PostgreSQL doesn't recognise this account yet. Send the account ID below to Claude, then try again." : failure instanceof Error ? failure.message : "The copy stopped."); setStatus(""); }
    finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-5">
      <section className="workspace-card space-y-4 p-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><DatabaseZap size={22} />Copy data to PostgreSQL</h1>
        <p className="text-sm text-muted-foreground">Copies every record from Firebase and then compares each one. Firebase is only read, never changed. You can run this again at any time: anything changed in the new version is left alone.</p>
        <p className="text-sm">Your account ID: <code className="select-all rounded bg-secondary px-2 py-1">{user?.uid}</code></p>
        <Button onClick={run} disabled={busy}>{busy ? "Copying…" : report ? "Copy again" : "Start the copy"}</Button>
        {status && <p role="status" className="text-sm">{status}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>
      {report && (
        <section className="workspace-card space-y-4 p-6 text-sm">
          <h2 className="text-lg font-semibold">{report.total.toLocaleString()} records checked, {report.different.length ? `${report.different.length} don't match` : "all of them match"}</h2>
          <p>{report.kept ? `${report.kept} had newer changes in the new version, so they were left alone.` : "Nothing in the new version was newer."} {report.gone ? `${report.gone} had been deleted in the old version, so they were removed here too.` : ""}</p>
          <table className="w-full"><tbody>{Object.entries(report.copied).sort().map(([name, count]) => <tr key={name} className="border-t border-border"><td className="py-2">{name}</td><td className="py-2 text-right tabular-nums">{count.toLocaleString()}</td></tr>)}</tbody></table>
          {report.different.length > 0 && <pre className="overflow-auto rounded bg-secondary p-3 text-xs">{report.different.slice(0, 100).join("\n")}</pre>}
          {report.unreadable.length > 0 && <div><h3 className="font-semibold">Firebase refused or couldn't read these</h3><pre className="mt-2 overflow-auto rounded bg-secondary p-3 text-xs">{report.unreadable.slice(0, 100).map(item => `${item.path}: ${item.reason}`).join("\n")}</pre></div>}
        </section>
      )}
    </div>
  );
}
