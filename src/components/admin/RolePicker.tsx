import { ROLE_META, type AdminRole } from "@/lib/permissions";

export const ROLES = ["admin", "moderator", "staff", "coach", "readonly"] as const satisfies readonly AdminRole[];
export const ROLE_TONE: Record<AdminRole, string> = { admin: "rose", moderator: "blue", staff: "violet", coach: "mint", readonly: "amber" };
/** Every role with what it can do, so nobody has to guess before handing it out. */
export default function RolePicker({ value, disabled, onChange }: { value: AdminRole | ""; disabled?: boolean; onChange: (role: AdminRole) => void }) {
  return <div role="radiogroup" aria-label="Role" className="space-y-2">{ROLES.map(role => <button key={role} type="button" role="radio" aria-checked={value === role} disabled={disabled} data-tone={ROLE_TONE[role]} onClick={() => onChange(role)} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${value === role ? "border-[hsl(var(--tone))] bg-[hsl(var(--tone)/.1)]" : "border-border hover:border-[hsl(var(--tone)/.5)]"}`}><span aria-hidden="true" className={`mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-[hsl(var(--tone))] ${value === role ? "bg-[hsl(var(--tone))]" : ""}`} /><span><span className="block text-sm font-semibold">{ROLE_META[role].label}</span><span className="block text-xs text-muted-foreground">{ROLE_META[role].blurb}</span></span></button>)}</div>;
}
