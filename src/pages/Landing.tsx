import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { Menu, Moon, Plus, Sun, X } from "lucide-react";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useTheme } from "@/contexts/ThemeContext";
import Barbell, { type Plate } from "@/components/landing/Barbell";
import BarbellStory from "@/components/landing/BarbellStory";
import LandingHero from "@/components/landing/LandingHero";
import PricingSection from "@/components/landing/PricingSection";
import { useLandingMotion } from "@/components/landing/useLandingMotion";
import { allAvailableFeaturesFree, trialName, TRIAL_DAYS } from "@/lib/feature-access";
import logoMark from "@/assets/logo-mark.svg";
import trackImg from "@/assets/landing-track.jpg";
import "@/components/landing/landing.css";
import { BrandName, BuiltBy } from "@/components/BrandName";

const NAV = [["Features", "#features"], ["How it works", "#how"], ["Pricing", "#pricing"], ["Questions", "#questions"]] as const;

const LIFTS = [
  ["Bench press", "Back squat", "Deadlift", "Pull-up", "Overhead press", "Barbell row", "Hip thrust", "Lunge"],
  ["Protein", "Carbs", "Fat", "Water", "Weigh-in", "Rest day", "Leg day", "New record", "Meal prep"],
];

const STEPS = [
  { title: "Set your goal", desc: "Add your height, weight and training days, and say whether you want to lose, maintain or build." },
  { title: "Build your week", desc: "Get calorie and macro targets worked out for you, then make workout plans and put them on your calendar." },
  { title: "Log as you go", desc: "Tick off sets, meals and water. Your streak, charts and targets keep up." },
];

const FULL_BAR: Plate[] = [{ kg: 25, label: "TRAIN" }, { kg: 20, label: "EAT" }, { kg: 15, label: "TRACK" }, { kg: 10, label: "COMPETE" }];

/** The live site uses hash routing, where a plain "#features" link would be read as a page address. */
function scrollToSection(event: MouseEvent<HTMLAnchorElement>, href: string) {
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

function Lifts() {
  const moving = useLandingMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const left = useTransform(scrollYProgress, [0, 1], ["0%", "-32%"]);
  const right = useTransform(scrollYProgress, [0, 1], ["-34%", "-4%"]);
  return (
    <div ref={ref} aria-hidden="true" className="landing-lifts">
      {LIFTS.map((row, index) => (
        <motion.p key={index} style={moving ? { x: index ? right : left } : undefined}>{[...row, ...row].map((name, item) => <span key={item}>{name}</span>)}</motion.p>
      ))}
    </div>
  );
}

function HowItWorks() {
  const moving = useLandingMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 65%", "end 75%"] });
  const line = useSpring(scrollYProgress, { stiffness: 120, damping: 26 });
  const photo = useScroll({ target: ref, offset: ["start end", "end start"] });
  const zoom = useTransform(photo.scrollYProgress, [0, 1], [1.28, 1.02]);
  return (
    <section ref={ref} id="how" className="scroll-mt-[72px] bg-card py-20 md:py-28">
      <div className="mx-auto grid grid-cols-1 max-w-6xl items-center gap-12 px-5 md:px-8 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="landing-heading">Set up in minutes</h2>
          <ol className="relative mt-12 space-y-10">
            <li aria-hidden="true" className="landing-steps-line !mt-0"><motion.span style={moving ? { scaleY: line } : undefined} /></li>
            {STEPS.map(({ title, desc }, index) => (
              <motion.li key={title} className="relative flex gap-6" initial={moving ? { opacity: .25 } : false} whileInView={{ opacity: 1 }} viewport={{ margin: "0px 0px -35% 0px" }} transition={{ duration: .4 }}>
                <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-primary text-lg font-extrabold text-primary-foreground ring-8 ring-card">{index + 1}</span>
                <div className="pt-1.5"><h3 className="text-xl font-bold">{title}</h3><p className="mt-2 max-w-md leading-relaxed text-muted-foreground">{desc}</p></div>
              </motion.li>
            ))}
          </ol>
        </div>
        <motion.div className="overflow-hidden rounded-[1.75rem]" initial={moving ? { clipPath: "inset(16% 22% 16% 22% round 28px)" } : false} whileInView={{ clipPath: "inset(0% 0% 0% 0% round 28px)" }} viewport={{ once: true, amount: .3 }} transition={{ duration: 1.1, ease: [.16, 1, .3, 1] }}>
          <motion.img src={trackImg} alt="Woman logging a workout on her phone between sets" loading="lazy" width={1200} height={1200} className="aspect-square w-full object-cover" style={moving ? { scale: zoom } : undefined} />
        </motion.div>
      </div>
    </section>
  );
}

function Finale({ startTo, startLabel, plates, trialPlan }: { startTo: string; startLabel: string; plates: Plate[]; trialPlan: string }) {
  const moving = useLandingMotion();
  const [up, setUp] = useState(false);
  return (
    <motion.section className="landing-dark landing-finale" onViewportEnter={() => setUp(true)} onViewportLeave={() => setUp(false)} viewport={{ amount: .45 }}>
      <motion.div className="landing-finale-bar" initial={false} animate={{ y: !moving || up ? 0 : 130 }} transition={{ type: "spring", stiffness: 70, damping: 11 }}>
        <Barbell plates={plates} loaded={plates.length} moving={moving} bend={moving && up ? 2.2 : 0} />
      </motion.div>
      <h2 className="landing-heading mx-auto max-w-4xl">Your first set is free</h2>
      <p className="mx-auto mt-5 max-w-md text-muted-foreground [text-wrap:balance]">{trialPlan ? `Start with ${TRIAL_DAYS} days of ${trialPlan}, then stay on Free for as long as you like.` : "Setting your goal takes about two minutes."} No card needed.</p>
      <Link to={startTo} className="member-action large landing-press mt-8">{startLabel}</Link>
    </motion.section>
  );
}

export default function Landing() {
  const brand = useBrand(logoMark);
  const settings = useSiteSettings();
  const { config } = useFeatureAccess();
  const { theme } = useTheme();
  const showNutrition = config.features.nutrition.mode !== "disabled";
  const { membership } = config;
  const allFree = allAvailableFeaturesFree(config);
  const paidVisible = !allFree || membership.showFuturePlans;
  const [menuOpen, setMenuOpen] = useState(false);
  const [overHero, setOverHero] = useState(true);
  const [atTop, setAtTop] = useState(true);
  const startTo = settings.signupEnabled ? "/auth?signup=true" : "/auth";
  const startLabel = settings.signupEnabled ? settings.heroCta : "Sign in";

  const questions = [
    { q: `Is ${brand.name} free?`, a: "Yes. The Free plan has no time limit and you don't need a card to sign up. The table above shows what paying adds." },
    ...(paidVisible ? [{ q: `What happens after my ${TRIAL_DAYS} days of ${trialName(config)}?`, a: `Your account goes back to the Free plan by itself. You aren't charged, and everything you saved stays on your account. Pick a paid plan if you want the extra tools back.` }] : []),
    ...(allFree && paidVisible ? [{ q: membership.sellPremium ? `When do ${membership.plusName} and ${membership.proName} open?` : `When does ${membership.plusName} open?`, a: `There's no date yet, and nothing is locked until then. Your ${TRIAL_DAYS} days of ${trialName(config)} start when it does. Create a free account and tap Notify me on the plan you want. You won't be charged for doing that.` }] : []),
    { q: "Do I need signal in the gym?", a: "No. Once the app has loaded, your sets are kept on your phone and sync when you're back online." },
    { q: "Do I have to install anything?", a: "No. It runs in your browser on a phone, tablet or computer, and you can add it to your home screen to open it like an app." },
    { q: "Is it for beginners?", a: "Yes. Pick your goal and training days, and use the form guides in the exercise library while you learn the lifts." },
  ];

  useEffect(() => {
    const onScroll = () => { setOverHero(window.scrollY < window.innerHeight - 90); setAtTop(window.scrollY < 24); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);

  useEffect(() => {
    // The site settings write the plain business name as the title, so this waits until they have.
    const timer = window.setTimeout(() => { document.title = `${brand.name} | Workout planner, macro tracker and progress app`; });
    return () => { window.clearTimeout(timer); document.title = brand.name; };
  }, [brand.name, settings, theme]);

  return (
    <div className="member-shell min-h-screen [overflow-x:clip]">
      <header className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300 ${overHero ? "landing-dark" : ""} ${atTop && !menuOpen ? "border-transparent" : "border-border bg-background/90 backdrop-blur-xl"}`}>
        <div className="mx-auto flex h-[72px] max-w-[1400px] items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src={brand.logo} alt="" className="h-9 w-auto shrink-0" />
            <span className="truncate text-[17px] font-extrabold tracking-[-.04em]"><BrandName className="h-[17px]" /></span>
          </Link>
          <nav aria-label="Page sections" className="hidden items-center gap-8 text-sm font-medium text-muted-foreground lg:flex">
            {NAV.map(([label, href]) => (
              <a key={href} href={href} onClick={event => scrollToSection(event, href)} className="py-2 transition-colors hover:text-foreground">{label}</a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/auth" className="hidden px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:block">Sign in</Link>
            {settings.signupEnabled && <Link to={startTo} className="member-action landing-press max-sm:!hidden">{startLabel}</Link>}
            <button type="button" className="member-icon-button lg:hidden" onClick={() => setMenuOpen(open => !open)} aria-expanded={menuOpen} aria-label="Menu">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-border px-5 pb-5 pt-2 lg:hidden">
            {NAV.map(([label, href]) => (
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
        <LandingHero startTo={startTo} startLabel={startLabel} onExplore={event => scrollToSection(event, "#features")} />
        <Lifts />
        <BarbellStory showNutrition={showNutrition} startTo={startTo} startLabel={startLabel} />
        <HowItWorks />
        <PricingSection config={config} startTo={startTo} startLabel={startLabel} />
        <section id="questions" className="landing-faq scroll-mt-[72px] pb-20 md:pb-28">
          <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 md:px-8 lg:grid-cols-[1fr_1.5fr] lg:gap-20">
            <h2 className="text-3xl font-bold leading-tight md:text-5xl">Before you start</h2>
            <div>{questions.map(({ q, a }) => <details key={q}><summary>{q}<Plus size={22} aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
          </div>
        </section>
        <Finale trialPlan={paidVisible ? trialName(config) : ""} startTo={startTo} startLabel={startLabel} plates={showNutrition ? FULL_BAR : FULL_BAR.filter(plate => plate.label !== "EAT")} />
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-sm text-muted-foreground sm:flex-row md:px-8">
          <p className="flex items-center gap-3"><img src={brand.logo} alt="" className="h-6 w-auto" />© {new Date().getFullYear()} {brand.name}{settings.footerText ? `, ${settings.footerText}` : ""}</p>
          <BuiltBy />
          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <a href="#features" onClick={event => scrollToSection(event, "#features")} className="transition-colors hover:text-foreground">Features</a>
            <a href="#pricing" onClick={event => scrollToSection(event, "#pricing")} className="transition-colors hover:text-foreground">Pricing</a>
            <Link to="/privacy" className="transition-colors hover:text-foreground">Privacy</Link>
            <Link to="/terms" className="transition-colors hover:text-foreground">Terms</Link>
            <Link to="/refunds" className="transition-colors hover:text-foreground">Refunds</Link>
            <Link to="/auth" className="transition-colors hover:text-foreground">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
