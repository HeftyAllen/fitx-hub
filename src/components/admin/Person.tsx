import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const initials = (name: string) => { const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean); return `${parts[0]?.[0] ?? "?"}${parts[1]?.[0] ?? ""}`.toUpperCase(); };
/** A member's picture or initials, with a dot when they are in the app right now. */
export default function Person({ name, photo, here, size = "h-10 w-10" }: { name: string; photo?: string; here?: boolean; size?: string }) {
  return <span className="relative shrink-0"><Avatar className={`${size} border border-border`}>{photo && <AvatarImage src={photo} alt="" />}<AvatarFallback className="bg-secondary text-xs font-bold workspace-accent">{initials(name)}</AvatarFallback></Avatar>{here && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-success"><span className="sr-only">In the app now</span></span>}</span>;
}
