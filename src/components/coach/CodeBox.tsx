import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { cleanCode } from "@/lib/coach-codes";

/** Where a member types the code their coach gave them. */
export default function CodeBox({ autoFocus }: { autoFocus?: boolean }) {
  const navigate = useNavigate(), [text, setText] = useState(""), code = cleanCode(text);
  return <form className="mx-auto flex w-full max-w-sm gap-2" onSubmit={event => { event.preventDefault(); if (code.length === 6) navigate(`/join/${code}`); }}>
    <input aria-label="Coach code" value={text} onChange={event => setText(event.target.value.toUpperCase())} autoFocus={autoFocus} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} placeholder="ABC 123" className="min-w-0 flex-1 rounded-2xl border border-border bg-secondary px-4 py-3 text-center text-xl font-bold tracking-[.12em] placeholder:font-medium placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/50" />
    <button type="submit" disabled={code.length !== 6} className="member-action large disabled:opacity-50">Next</button></form>;
}
