import { useEffect, useState } from "react";
import { onSnapshot, query, type DocumentData } from "@/lib/data/firestore";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = DocumentData & { id: string; [field: string]: any };
export interface Rows { rows: Row[]; loading: boolean; error: boolean }
type Query = ReturnType<typeof query>;
/** Follows a list as it changes. Pass null to wait. `name` says which list it is, so it only reconnects when that changes. */
export function useRows(name: string, build: () => Query | null): Rows {
  const [state, setState] = useState<Rows>({ rows: [], loading: true, error: false });
  useEffect(() => {
    setState({ rows: [], loading: true, error: false });
    const wanted = build(); if (!wanted) return;
    return onSnapshot(wanted, snap => setState({ rows: snap.docs.map(item => ({ ...(item.data() as DocumentData), id: item.id })), loading: false, error: false }), () => setState(old => ({ ...old, loading: false, error: true })));
    // The name stands for everything the query depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return state;
}
/** A sentence someone can act on, in place of the database's own wording. */
export const teamError = (error: unknown, fallback: string) => {
  const code = (error as { code?: string })?.code;
  return code === "permission-denied" ? "Your role can't do that. Ask an administrator." : code === "invalid-argument" || code === "not-found" ? (error as Error).message : fallback;
};
