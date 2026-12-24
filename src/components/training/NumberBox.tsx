import { useState } from "react";
/** A small whole-number box that lets you clear it and type, instead of snapping back to 1 mid-word. */
export default function NumberBox({ label, value, min, max, onChange, showLabel = true }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; showLabel?: boolean }) {
  const [text, setText] = useState<string | null>(null), short = label.split(" for ")[0];
  return <label className="number-box">{showLabel && <span>{short}</span>}<input aria-label={label} inputMode="numeric" autoComplete="off" value={text ?? String(value)} onFocus={event => event.target.select()} onBlur={() => setText(null)}
    onChange={event => { const raw = event.target.value.replace(/\D/g, ""); setText(raw); if (raw) onChange(Math.min(max, Math.max(min, Number(raw)))); }} /></label>;
}
