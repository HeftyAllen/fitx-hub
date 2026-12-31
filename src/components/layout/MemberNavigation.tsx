import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { featureForPath } from "@/lib/feature-access";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useAdmin } from "@/hooks/useAdmin";
import { memberGreetingName } from "@/lib/member-identity";
import { useTheme } from "@/contexts/ThemeContext";
import { useNotifications, type NotifCategory } from "@/hooks/useNotifications";
import NotificationCenter from "@/components/notifications/NotificationCenter";
import { usingPostgres } from "@/lib/data/firestore";
import SyncStatus from "@/components/SyncStatus";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  LayoutDashboard, Dumbbell, UtensilsCrossed, TrendingUp, Trophy, CalendarDays, Award, Settings, LogOut, Bell, ShieldCheck, Sun, Moon, Menu,
  BookOpen, Footprints, ShoppingBasket, LifeBuoy, Library, Crown, LockKeyhole, Users, GraduationCap, MoreHorizontal, ChevronDown, ChevronsUpDown, type LucideIcon,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import logoMark from "@/assets/logo-mark.svg";
import { BrandName } from "@/components/BrandName";

type NavItem = { to: string; label: string; icon: LucideIcon; related?: string[] };
/** The places people go every day. Everything else is one tap away under More, or in the account menu. */
const main: NavItem[] = [
  { to: "/dashboard", label: "Today", icon: LayoutDashboard },
  { to: "/workout-planner", label: "Training", icon: Dumbbell, related: ["/workout-session", "/exercise-library"] },
  { to: "/run", label: "Run", icon: Footprints, related: ["/run/activity"] },
  { to: "/nutrition", label: "Nutrition", icon: UtensilsCrossed, related: ["/recipes", "/meal-planner"] },
  { to: "/grocery-list", label: "Grocery list", icon: ShoppingBasket, related: ["/grocery"] },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/community", label: "Community", icon: Users },
];
const more: NavItem[] = [
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/records", label: "Personal records", icon: Trophy },
  { to: "/rewards", label: "Rewards", icon: Award },
  { to: "/library", label: "Coach library", icon: Library },
  { to: "/coaching", label: "My coach", icon: GraduationCap },
];
const tools: NavItem[] = [
  { to: "/exercise-library", label: "Exercise library", icon: Dumbbell },
  { to: "/recipes", label: "Recipes", icon: BookOpen },
  { to: "/meal-planner", label: "Meal planner", icon: CalendarDays },
];
const accountLinks: NavItem[] = [
  { to: "/settings", label: "Profile & settings", icon: Settings },
  { to: "/membership", label: "Membership", icon: Crown, related: ["/membership/checkout"] },
  { to: "/support", label: "Help & support", icon: LifeBuoy },
];
const BOTTOM = ["/dashboard", "/workout-planner", "/nutrition", "/community"];

export default function MemberNavigation() {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const { user, userProfile, logout } = useAuth();
  const { isAdmin } = useAdmin();
  const brand = useBrand(logoMark);
  const { getAccess, config } = useFeatureAccess();
  const visible = (item: NavItem) => { const id = featureForPath(item.to); return !id || getAccess(id).state !== "disabled"; };
  // The community feed is open to everyone; only its coach groups follow a plan.
  const premium = (item: NavItem) => { const id = ["/community", "/coaching"].includes(item.to) && usingPostgres ? undefined : featureForPath(item.to); return !!id && getAccess(id).state === "premium"; };
  const label = (item: NavItem) => { const id = featureForPath(item.to); return item.to === "/coaching" ? item.label : id ? config.features[id].label || item.label : item.label; };
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<NotifCategory | "all">("all");
  const prefs = userProfile?.notifications;
  const { notifications, unreadCount, markRead, markAllRead, dismiss, dismissAll, formatTime } = useNotifications(prefs);
  if (!user) return null;
  const name = memberGreetingName(userProfile, user.displayName) || "Your profile";
  const destination = (item: NavItem) => item.to === "/dashboard" && isAdmin ? "/dashboard?view=member" : item.to;
  const avatar = userProfile?.photoURL || user.photoURL;
  const active = (item: NavItem) => pathname === item.to || !!item.related?.includes(pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const showMore = moreOpen || more.some(active);
  const everyItem = [...main, ...more, ...tools, ...accountLinks], currentItem = everyItem.find(item => item.to === pathname) ?? everyItem.find(active);
  const section = currentItem ? label(currentItem) : "Your journey";
  const brandLink = <Link to={isAdmin ? "/dashboard?view=member" : "/dashboard"} className="member-brand" aria-label={`${brand.name} home`} onClick={() => setMenuOpen(false)}>
    <span className="member-brand-mark"><img src={brand.logo} alt="" /></span>
    <span><strong><BrandName className="h-4" /></strong><small>{brand.tagline}</small></span>
  </Link>;
  // Recipes lives under Nutrition, but in a list that shows both only the page itself lights up.
  const row = (item: NavItem, only = false) => { const active = (item: NavItem) => only ? item === currentItem : pathname === item.to || !!item.related?.includes(pathname); return <Link key={item.to} to={destination(item)} data-section={item.to.slice(1)} onClick={() => setMenuOpen(false)} aria-current={active(item) ? "page" : undefined} className={`member-nav-link ${active(item) ? "is-active" : ""}`}>
    <item.icon size={18} /><span>{label(item)}</span>{premium(item) && <LockKeyhole size={13} className="ml-auto" aria-label="Premium feature" />}
  </Link>; };
  const extra = more.filter(visible);
  // Someone without Community still gets four useful shortcuts.
  const bottom = [...main.filter(item => BOTTOM.includes(item.to)), main.find(item => item.to === "/progress")!].filter(visible).slice(0, 4);
  const nav = <nav aria-label="Member navigation">
    <div className="space-y-1">{main.filter(visible).map(item => row(item))}</div>
    {extra.length > 0 && <div className="mt-2">
      <button type="button" className="member-nav-link w-full" aria-expanded={showMore} onClick={() => setMoreOpen(open => !open)}>
        <MoreHorizontal size={18} /><span>More</span><ChevronDown size={15} className={`ml-auto transition-transform ${showMore ? "rotate-180" : ""}`} />
      </button>
      {showMore && <div className="mt-1 space-y-1 border-l border-border pl-2 ml-5">{extra.map(item => row(item))}</div>}
    </div>}
  </nav>;
  const face = <><span className="member-avatar">{avatar ? <img src={avatar} alt="" /> : name[0].toUpperCase()}</span>
    <span className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-muted-foreground">Account and help</span></span></>;
  return <>
    <aside className="member-sidebar hidden lg:flex">
      {brandLink}
      <div className="flex-1 overflow-y-auto py-7">{nav}</div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" aria-label="Account menu" className="-mx-2 flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-secondary">{face}<ChevronsUpDown size={15} className="shrink-0 text-muted-foreground" /></button></DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="member-shell !min-h-0 w-56 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:gap-3 [&_[role=menuitem]]:py-2.5">
          {accountLinks.filter(visible).map(item => <DropdownMenuItem key={item.to} asChild><Link to={item.to}><item.icon size={16} />{label(item)}</Link></DropdownMenuItem>)}
          {isAdmin && <DropdownMenuItem asChild><Link to="/admin"><ShieldCheck size={16} />Team workspace</Link></DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void logout()}><LogOut size={16} />Log out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </aside>
    <header className="member-topbar">
      <div className="flex items-center gap-3 min-w-0">
        <div className="min-w-0"><p className="truncate text-base font-bold">{section}</p></div>
      </div>
      <div className="flex items-center gap-1 sm:gap-3">
        <div className="hidden md:block"><SyncStatus compact /></div>
        <button onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} className="member-icon-button">{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button onClick={() => setNotifOpen(o => !o)} aria-label="Notifications" className="member-icon-button relative"><Bell size={18} />{unreadCount > 0 && <span className="absolute right-1 top-1 h-2 w-2 bg-primary rounded-full" />}</button>
        <Link to="/settings" className="member-avatar !w-8 !h-8 sm:!w-9 sm:!h-9" aria-label="Profile & settings">{avatar ? <img src={avatar} alt="" /> : name[0].toUpperCase()}</Link>
      </div>
    </header>
    <nav aria-label="Mobile member navigation" className="member-bottom-nav lg:hidden">
      {bottom.map(item => <Link key={item.to} to={destination(item)} aria-current={active(item) ? "page" : undefined} className={active(item) ? "is-active" : ""}><item.icon size={20} /><span>{label(item)}{premium(item) && <LockKeyhole size={10} className="inline ml-1" aria-label="Premium feature" />}</span></Link>)}
      <button onClick={() => setMenuOpen(true)} aria-label="More member features" aria-expanded={menuOpen} aria-haspopup="dialog" className={!bottom.some(active) ? "is-active" : ""}><Menu size={20} /><span>More</span></button>
    </nav>
    <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
      <SheetContent side="left" className="member-shell member-menu !w-[min(92vw,370px)]">
        <SheetTitle className="sr-only">{brand.name}</SheetTitle><SheetDescription className="sr-only">Member features and account navigation</SheetDescription>
        <div className="pr-6">{brandLink}</div>
        <nav aria-label="All member features"><div className="menu-tiles">{main.filter(visible).map(item => row(item, true))}</div>
          {([["Plan and cook", [...tools, more[0]]], ["Your progress", more.slice(1)]] as const).map(([title, items]) => items.some(visible) && <section key={title} aria-label={title}><h2>{title}</h2><div className="menu-pairs">{items.filter(visible).map(item => row(item, true))}</div></section>)}</nav>
        <div className="menu-pairs menu-account">{accountLinks.filter(visible).map(item => row(item, true))}
          {isAdmin && <Link to="/admin" className="member-nav-link" onClick={() => setMenuOpen(false)}><ShieldCheck size={18} />Team workspace</Link>}
          <button type="button" onClick={() => void logout()} className="member-nav-link w-full"><LogOut size={18} />Log out</button></div>
      </SheetContent>
    </Sheet>
    <NotificationCenter open={notifOpen} onClose={() => setNotifOpen(false)} notifications={notifications} unreadCount={unreadCount} activeFilter={activeFilter} onFilterChange={setActiveFilter} onMarkRead={markRead} onMarkAllRead={markAllRead} onDismiss={dismiss} onDismissAll={dismissAll} formatTime={formatTime} />
  </>;
}
