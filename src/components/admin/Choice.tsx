/** Pick one of a few, all visible at once. */
export default function Choice<T extends string>({ label, value, options, disabled, hideLabel, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; disabled?: boolean; hideLabel?: boolean; onChange: (value: T) => void }) {
  return <div className="min-w-0 space-y-2">{!hideLabel && <p className="text-sm font-medium">{label}</p>}
    <div role="radiogroup" aria-label={label} className="flex rounded-xl border border-border bg-secondary/50 p-1">{options.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={value === id} disabled={disabled} onClick={() => onChange(id)} className={`min-h-9 min-w-0 flex-1 rounded-lg px-1 py-1.5 sm:px-2 text-xs font-semibold leading-tight transition-colors disabled:opacity-60 ${value === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{name}</button>)}</div></div>;
}
