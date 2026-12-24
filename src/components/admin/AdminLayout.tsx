import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowUpRight, BarChart3, CalendarCheck, Dumbbell, FileText, Flag, Home, Inbox, LifeBuoy, LogOut, Megaphone, Menu, MessagesSquare, Moon, Palette, Settings, SlidersHorizontal, Sun, Users, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useTheme } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ADMIN_GROUPS, ROLE_META, SECTION_PATH, type AdminRole, type AdminSection } from "@/lib/permissions";
import SyncStatus from "@/components/SyncStatus";
import { memberGreetingName } from "@/lib/member-identity";
import logoFallback from "@/assets/logo-mark.png";

const SECTIONS: Record<AdminSection, [string, LucideIcon]> = {
  overview: ["Home", Home], users: ["Members & team", Users], coaching: ["Coach assignments", Dumbbell], community: ["Community", MessagesSquare], content: ["Plan studio", FileText], activity: ["Activity trail", Activity],
  announcements: ["Announcements", Megaphone], support: ["Support inbox", LifeBuoy], reports: ["Reports", BarChart3], money: ["Money", Wallet], features: ["Feature access", SlidersHorizontal], brand: ["Brand studio", Palette], settings: ["System", Settings],
};
/** The same page can be a different job for a different role. */
const OWN_WORDS: Partial<Record<AdminRole, Partial<Record<AdminSection, [string, LucideIcon]>>>> = {
  moderator: { overview: ["Review queue", Flag], users: ["Member safety", Users] },
  staff: { overview: ["Support inbox", Inbox] },
  coach: { overview: ["Today", CalendarCheck], coaching: ["My members", Dumbbell] },
  readonly: { overview: ["Insights", BarChart3] },
};
/** Five tabs share the width of a phone. */
const SHORT: Record<string, string> = { "Review queue": "Queue", "Member safety": "Members", "Activity trail": "Activity", "Support inbox": "Support", "Plan studio": "Plans" };
const section = (id: AdminSection, role?: string | null) => OWN_WORDS[role as AdminRole]?.[id] ?? SECTIONS[id];
/** One name per page, used by the menu and the page's own heading. */
export const sectionLabel = (id: AdminSection, role?: string | null) => section(id, role)[0];

function useMe() {
  const { user, userProfile, logout } = useAuth(), navigate = useNavigate();
  const name = memberGreetingName(userProfile, user?.displayName) || "Your account";
  const signOut = async () => { try { await logout(); navigate("/", { replace: true }); } catch { toast.error("Could not sign out. Check your connection and try again."); } };
  return { name, signOut };
}
function Tools({ children }: { children?: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  return <div className="flex shrink-0 items-center gap-1.5"><Link to="/dashboard?view=member" aria-label="Member view" className="workspace-member-switch"><Dumbbell size={15} /><span className="hidden sm:inline">Member view</span></Link><SyncStatus compact />
    <Button variant="ghost" size="icon" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onClick={toggleTheme}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</Button>{children}</div>;
}

/** Administrators run the whole gym, so they get a full menu down the side. */
function ControlRoom() {
  const { role } = useAdmin(), brand = useBrand(logoFallback), { name, signOut } = useMe(), { pathname } = useLocation(), [open, setOpen] = useState(false);
  const active = (Object.keys(SECTION_PATH) as AdminSection[]).find(id => SECTION_PATH[id] === pathname) ?? "overview";
  const menu = <>
    <Link to="/admin" onClick={() => setOpen(false)} className="mb-4 flex shrink-0 items-center gap-3 px-2 py-1"><img src={brand.logo || logoFallback} alt="" className="h-10 w-10 rounded-xl object-contain" /><span className="min-w-0"><span className="block truncate font-extrabold tracking-tight">{brand.name}</span><span className="block text-xs text-muted-foreground">{ROLE_META.admin.workspace}</span></span></Link>
    <nav aria-label="Administrator navigation" className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">{ADMIN_GROUPS.map(group => <div key={group.label}>{group.label && <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">{group.label}</p>}
      {group.sections.map(id => { const [label, Icon] = section(id, role); return <NavLink key={id} to={SECTION_PATH[id]} end={id === "overview"} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${isActive ? "workspace-nav-active font-semibold" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Icon size={17} />{label}</NavLink>; })}</div>)}</nav>
    <div className="mt-3 flex shrink-0 items-center gap-3 border-t border-border px-2 pt-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary font-bold workspace-accent">{name[0].toUpperCase()}</span><p className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{name}</span><span className="text-xs text-muted-foreground">Administrator</span></p><Button size="icon" variant="ghost" aria-label="Sign out" onClick={signOut}><LogOut size={16} /></Button></div>
  </>;
  return <div className="workspace-shell min-h-screen bg-background" data-role="admin">
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-border bg-card p-4 lg:flex">{menu}</aside>
    <Sheet open={open} onOpenChange={setOpen}><SheetContent side="left" className="workspace-shell flex w-72 flex-col px-4" data-role="admin"><SheetTitle className="sr-only">Menu</SheetTitle><SheetDescription className="sr-only">Every page you can open.</SheetDescription>{menu}</SheetContent></Sheet>
    <div className="lg:pl-64">
      <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 border-b border-border bg-card/80 px-4 backdrop-blur-xl md:px-8"><div className="flex min-w-0 items-center gap-2"><Button className="shrink-0 lg:hidden" size="icon" variant="ghost" aria-label="Open workspace menu" onClick={() => setOpen(true)}><Menu size={20} /></Button><span className="truncate text-sm font-semibold">{sectionLabel(active, role)}</span></div><Tools /></header>
      <main id="main-content" className="mx-auto max-w-[1440px] p-4 md:p-8"><Outlet /></main>
    </div>
  </div>;
}

/** Everyone else has a handful of pages: across the top on a computer, under the thumb on a phone. */
function Desk({ role }: { role: Exclude<AdminRole, "admin"> }) {
  const { sections } = useAdmin(), brand = useBrand(logoFallback), { name, signOut } = useMe(), meta = ROLE_META[role];
  const links = (phone: boolean) => sections.map(id => { const [label, Icon] = section(id, role); return <NavLink key={id} to={SECTION_PATH[id]} end={id === "overview"} className={({ isActive }) => phone ? `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] font-semibold ${isActive ? "workspace-nav-active" : "text-muted-foreground"}` : `flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors ${isActive ? "workspace-nav-active" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Icon size={phone ? 20 : 16} /><span className="max-w-full truncate">{phone ? SHORT[label] ?? label : label}</span></NavLink>; });
  return <div className="workspace-shell min-h-screen bg-background pb-24 md:pb-0" data-role={role}>
    <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-xl"><div className="h-1 bg-[hsl(var(--workspace))]" />
      <div className="mx-auto flex h-[68px] max-w-[1360px] items-center justify-between gap-4 px-4 md:px-6">
        <Link to="/admin" className="flex min-w-0 items-center gap-3"><img src={brand.logo || logoFallback} alt="" className="h-9 w-9 shrink-0 object-contain" /><span className="min-w-0"><span className="block truncate text-sm font-extrabold">{meta.workspace}</span><span className="block truncate text-xs text-muted-foreground">{brand.name}</span></span></Link>
        <nav aria-label={`${meta.label} navigation`} className="hidden min-w-0 gap-1 overflow-x-auto scrollbar-hide md:flex">{links(false)}</nav>
        <Tools><DropdownMenu><DropdownMenuTrigger asChild><button aria-label="Your account" className="ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold workspace-accent">{name[0].toUpperCase()}</button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60"><DropdownMenuLabel><span className="block truncate">{name}</span><span className="block text-xs font-normal text-muted-foreground">{meta.label}{role === "readonly" ? ", view only" : ""}</span></DropdownMenuLabel><DropdownMenuSeparator /><DropdownMenuItem asChild><Link to="/dashboard?view=member" className="gap-2"><ArrowUpRight size={15} />Open my own training</Link></DropdownMenuItem><DropdownMenuItem className="gap-2" onClick={() => void signOut()}><LogOut size={15} />Sign out</DropdownMenuItem></DropdownMenuContent></DropdownMenu></Tools>
      </div></header>
    <main id="main-content" className="mx-auto max-w-[1360px] p-4 md:p-6 lg:py-8"><Outlet /></main>
    <nav aria-label={`${meta.label} navigation`} className="fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-border bg-card/95 px-2 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl md:hidden">{links(true)}</nav>
  </div>;
}
export default function AdminLayout() {
  const { role } = useAdmin();
  return !role || role === "admin" ? <ControlRoom /> : <Desk role={role} />;
}
