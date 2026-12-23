import { useEffect, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { Check, Menu, Moon, Sun, X } from "lucide-react";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useTheme } from "@/contexts/ThemeContext";
import SetLoggerDemo from "@/components/landing/SetLoggerDemo";
import logoMark from "@/assets/logo-mark.png";
import heroImg from "@/assets/landing-hero.jpg";
import trackImg from "@/assets/landing-track.jpg";
import nutritionImg from "@/assets/landing-nutrition.jpg";

const NAV = [["Features", "#features"], ["How it works", "#how"], ["Nutrition", "#nutrition"]] as const;

const WEEK = [
  { day: "Mon", plan: "Push", done: true }, { day: "Tue" }, { day: "Wed", plan: "Pull", done: true },
  { day: "Thu" }, { day: "Fri", plan: "Legs" }, { day: "Sat" }, { day: "Sun", plan: "Run" },
];

const MORE = [
  { title: "Exercise library", desc: "Search by name, muscle or equipment, and open a form guide for any move." },
  { title: "Records and badges", desc: "Save your personal bests, join challenges and earn XP as you go." },
  { title: "Works offline", desc: "No signal in the gym? Your sets stay on your phone and sync later." },
  { title: "No ads", desc: "Free to start, with nothing between you and your next set." },
];

const STEPS = [
  { title: "Set your goal", desc: "Add your height, weight and training days, and say whether you want to lose, maintain or build." },
  { title: "Build your week", desc: "Get calorie and macro targets worked out for you, then make workout plans and put them on your calendar." },
  { title: "Log as you go", desc: "Tick off sets, meals and water. Your streak, charts and targets keep up." },
];

const MACROS = [
  { label: "Protein", now: 118, goal: 160, tone: "bg-primary" },
  { label: "Carbs", now: 196, goal: 260, tone: "bg-warning" },
  { label: "Fat", now: 52, goal: 72, tone: "bg-accent" },
];

/**
 * Scroll to a landing section. The hosted site keeps its page address after "#",
 * so letting the browser follow "#features" opens the 404 page instead.
 */
function scrollToSection(event: MouseEvent, href: string) {
  event.preventDefault();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(href)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} className="member-icon-button">
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

function WeekCard() {
  return (
    <article className="member-card flex flex-col p-6 sm:p-8 lg:col-span-3">
      <h3 className="text-xl font-semibold">Plan your week</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Build your own workout plans and send them to your calendar, so you know what today is before you reach the gym.</p>
      <ol className="mt-8 grid flex-1 grid-cols-7 gap-1.5 sm:gap-2.5" aria-label="Example training week">
        {WEEK.map(({ day, plan, done }) => (
          <li key={day} className={`flex min-h-24 flex-col items-center justify-between rounded-xl border py-3 text-xs sm:min-h-28 ${plan ? "border-primary/30 bg-primary/10" : "border-border bg-secondary/40 text-muted-foreground"}`}>
            <span className="text-muted-foreground">{day}</span>
            <span className="font-semibold">{plan || "Rest"}</span>
            <span className={`grid h-5 w-5 place-items-center rounded-full ${done ? "bg-success text-success-foreground" : plan ? "border border-primary/50" : ""}`}>{done && <Check size={12} strokeWidth={3} aria-label="Done" />}</span>
          </li>
        ))}
      </ol>
    </article>
  );
}

function ProgressCard() {
  return (
    <article className="member-card flex flex-col p-6 sm:p-8 lg:col-span-2">
      <h3 className="text-xl font-semibold">See it working</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Weight, measurements and training volume, charted over time.</p>
      <figure className="mt-auto pt-8">
        <svg viewBox="0 0 320 120" className="w-full" role="img" aria-label="Example chart: weight falling from 84 kg to 80 kg over 12 weeks">
          {[20, 60, 100].map(y => <line key={y} x1="0" x2="320" y1={y} y2={y} className="stroke-border" strokeWidth="1" />)}
          <path d="M4 22 L62 34 L120 30 L178 58 L236 76 L312 98 L312 118 L4 118 Z" className="fill-primary/10" />
          <path d="M4 22 L62 34 L120 30 L178 58 L236 76 L312 98" fill="none" className="stroke-primary" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="312" cy="98" r="5" className="fill-primary" />
        </svg>
        <figcaption className="mt-3 flex justify-between text-xs text-muted-foreground"><span>84 kg in week 1</span><span className="font-semibold text-foreground">80 kg in week 12</span></figcaption>
      </figure>
    </article>
  );
}

export default function Landing() {
  const brand = useBrand(logoMark);
  const settings = useSiteSettings();
  const { config } = useFeatureAccess();
  const nutritionVisible = config.features.nutrition.mode !== "disabled";
  const navItems = NAV.filter(([label]) => label !== "Nutrition" || nutritionVisible);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const startTo = settings.signupEnabled ? "/auth?signup=true" : "/auth";
  const startLabel = settings.signupEnabled ? settings.heroCta : "Sign in";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="member-shell min-h-screen overflow-x-hidden">
      <header className={`fixed inset-x-0 top-0 z-50 border-b transition-colors ${scrolled || menuOpen ? "border-border bg-background/90 backdrop-blur-xl" : "border-transparent"}`}>
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src={brand.logo} alt="" className="h-9 w-auto shrink-0" />
            <span className="truncate text-[17px] font-extrabold tracking-[-.04em]">{brand.name}</span>
          </Link>
          <nav aria-label="Page sections" className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            {navItems.map(([label, href]) => (
              <a key={href} href={href} onClick={event => scrollToSection(event, href)} className="py-2 transition-colors hover:text-foreground">{label}</a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/auth" className="hidden px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:block">Sign in</Link>
            {settings.signupEnabled && <Link to={startTo} className="member-action max-sm:!hidden">{startLabel}</Link>}
            <button type="button" className="member-icon-button md:hidden" onClick={() => setMenuOpen(open => !open)} aria-expanded={menuOpen} aria-label="Menu">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-border px-5 pb-5 pt-2 md:hidden">
            {navItems.map(([label, href]) => (
              <a key={href} href={href} onClick={event => { setMenuOpen(false); scrollToSection(event, href); }} className="block border-b border-border py-3.5 text-sm font-medium">{label}</a>
            ))}
            <div className="mt-4 grid gap-2">
              {settings.signupEnabled && <Link to={startTo} className="member-action large">{startLabel}</Link>}
              <Link to="/auth" className="member-action secondary large">Sign in</Link>
            </div>
          </div>
        )}
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-32 md:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-24 lg:pt-32">
          <div>
            <h1 className="text-[clamp(2.75rem,12vw,4.75rem)] font-extrabold leading-[.98]">
              {settings.heroTitle}
              <span className="block text-primary">{settings.heroHighlight}</span>
            </h1>
            <p className="mt-6 max-w-md text-base leading-relaxed text-muted-foreground md:text-lg">{settings.heroDescription}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link to={startTo} className="member-action large">{startLabel}</Link>
              <a href="#features" onClick={event => scrollToSection(event, "#features")} className="member-action secondary large">Explore the app</a>
            </div>
          </div>
          <div className="relative">
            <div className="h-[300px] overflow-hidden rounded-[1.75rem] sm:h-[400px] lg:h-[600px]">
              <img src={settings.heroImageUrl || heroImg} alt="Athlete curling a dumbbell in a dark gym" width={1408} height={1600} className="h-full w-full object-cover object-[50%_18%] lg:object-[62%_50%]" />
            </div>
            <div className="relative mx-3 -mt-28 sm:mx-8 sm:-mt-40 lg:absolute lg:-bottom-6 lg:-left-20 lg:m-0 lg:w-[350px]">
              <SetLoggerDemo ctaTo={startTo} ctaLabel={startLabel} />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-[72px] pb-20 pt-16 md:pb-28 md:pt-20">
          <div className="mx-auto max-w-6xl px-5 md:px-8">
            <h2 className="max-w-2xl text-3xl font-bold leading-tight [text-wrap:balance] md:text-5xl">Everything you need, nothing you don't</h2>
            <div className="mt-12 grid gap-5 lg:grid-cols-5"><WeekCard /><ProgressCard /></div>
            <dl className="mt-14 grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-8">
              {MORE.map(({ title, desc }) => (
                <div key={title}><dt className="font-semibold tracking-tight">{title}</dt><dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{desc}</dd></div>
              ))}
            </dl>
          </div>
        </section>

        <section id="how" className="scroll-mt-[72px] bg-card py-20 md:py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 md:px-8 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 className="text-3xl font-bold leading-tight [text-wrap:balance] md:text-5xl">Three steps to a plan that fits</h2>
              <ol className="mt-10">
                {STEPS.map(({ title, desc }, index) => (
                  <li key={title} className="relative flex gap-5 pb-9 last:pb-0">
                    {index < STEPS.length - 1 && <span aria-hidden="true" className="absolute left-5 top-12 h-[calc(100%-3.25rem)] w-px bg-border" />}
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-sm font-bold text-primary">{index + 1}</span>
                    <div className="pt-2"><h3 className="font-semibold">{title}</h3><p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{desc}</p></div>
                  </li>
                ))}
              </ol>
            </div>
            <img src={trackImg} alt="Woman logging a workout on her phone between sets" loading="lazy" width={1200} height={1200} className="aspect-square w-full rounded-[1.75rem] object-cover" />
          </div>
        </section>

        {nutritionVisible && (
          <section id="nutrition" className="scroll-mt-[72px] py-20 md:py-28">
            <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 md:px-8 lg:grid-cols-2 lg:gap-20">
              <div className="relative order-2 pb-24 lg:order-1">
                <img src={nutritionImg} alt="Prepared meals next to a kitchen scale" loading="lazy" width={1200} height={1200} className="aspect-[4/3] w-full rounded-[1.75rem] object-cover" />
                <div className="member-card absolute inset-x-4 bottom-0 p-5 sm:left-auto sm:right-6 sm:w-80">
                  <p className="text-sm text-muted-foreground"><strong className="mr-1.5 text-2xl font-semibold tabular-nums text-foreground">{(1724).toLocaleString()}</strong>of {(2330).toLocaleString()} kcal today</p>
                  <ul className="mt-4 space-y-3">
                    {MACROS.map(({ label, now, goal, tone }) => (
                      <li key={label} className="text-xs">
                        <div className="flex justify-between"><span className="font-medium">{label}</span><span className="tabular-nums text-muted-foreground">{now} / {goal} g</span></div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary"><div className={`h-full rounded-full ${tone}`} style={{ width: `${(now / goal) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="order-1 lg:order-2">
                <h2 className="text-3xl font-bold leading-tight [text-wrap:balance] md:text-5xl">Calories that match your goal</h2>
                <p className="mt-5 max-w-md leading-relaxed text-muted-foreground">Your daily target comes from your height, weight and activity, then splits into protein, carbs and fat. Change it whenever you like.</p>
                <ul className="mt-8 space-y-3.5 text-sm font-medium">
                  {["Food search and barcode lookup", "Recipes with full macros", "Weekly meal plans and a grocery list", "Water tracking"].map(item => (
                    <li key={item} className="flex items-center gap-3"><Check size={17} className="shrink-0 text-primary" />{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        <section className="px-5 pb-20 md:px-8 md:pb-28">
          <div className="member-today-hero mx-auto max-w-[68rem] !p-8 md:!p-14">
            <h2 className="max-w-lg text-3xl font-bold leading-tight [text-wrap:balance] md:text-5xl">Start your journey today</h2>
            <p className="member-hero-caption mt-4 max-w-md">Setting your goal takes about two minutes, and it's free to start.</p>
            <Link to={startTo} className="member-action large mt-8">{startLabel}</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-sm text-muted-foreground sm:flex-row md:px-8">
          <p className="flex items-center gap-3"><img src={brand.logo} alt="" className="h-6 w-auto" />© {new Date().getFullYear()} {brand.name}{settings.footerText ? `, ${settings.footerText}` : ""}</p>
          <div className="flex items-center gap-6">
            <a href="#features" onClick={event => scrollToSection(event, "#features")} className="transition-colors hover:text-foreground">Features</a>
            <Link to="/auth" className="transition-colors hover:text-foreground">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
