import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import PlanTable from "@/components/landing/PlanTable";
import { useLandingMotion } from "@/components/landing/useLandingMotion";
import LoadArt from "@/components/training/LoadArt";
import PlanPrices from "@/components/member/PlanPrices";
import RouteArt from "@/components/run/RouteArt";
import { BrandName, useSmallBrand } from "@/components/BrandName";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { advertisedAccess, allAvailableFeaturesFree, paidPlans, trialName, TRIAL_DAYS, type FeatureId } from "@/lib/feature-access";
import { FREE_PLANS } from "@/lib/free-limits";
import { compareFeatures } from "@/lib/plan-pricing";
import athlete from "@/assets/landing-athlete.webp";
import food from "@/assets/landing-nutrition.jpg";
import gym from "@/assets/landing-gym.webp";
import "./app-intro.css";

/** What Free is, in a few words. */
const BASICS: [FeatureId, string][] = [["training", "workout logging"], ["running", "runs on a map"], ["nutrition", "a food diary"], ["progress", "weight tracking"], ["community", "the community"]];
/** A made-up loop, drawn the way a real run is. */
const LOOP = Array.from({ length: 120 }, (_, i) => { const a = i / 119 * Math.PI * 2, r = 1 + .3 * Math.sin(a * 2 + 1) + .16 * Math.cos(a * 3) + .05 * Math.sin(a * 8); return { lat: (1 - Math.cos(a)) * r / 1e2, lng: Math.sin(a) * r * 1.9 / 1e2, d: i * 42, t: i * 14 + 60 * Math.sin(i / 119 * Math.PI * 4) }; });

/**
 * What someone sees when they open the installed app without an account. They may never have been on the website, so this says what
 * Kilojoy does and what it costs, with signing up and signing in always one tap away.
 */
export default function AppIntro() {
  const settings = useSiteSettings(), brand = useSmallBrand(true), { config } = useFeatureAccess(), moving = useLandingMotion(), pager = useRef<HTMLDivElement>(null), [at, setAt] = useState(0), [comparing, setComparing] = useState(false);
  const show = (id: keyof typeof config.features) => config.features[id].mode !== "disabled", free = allAvailableFeaturesFree(config), priced = !free;
  const open = new Set(compareFeatures(advertisedAccess(config)).filter(row => row.free).map(row => row.id)), basics = BASICS.filter(([id]) => open.has(id)).map(([, words]) => words), has = [...basics, open.has("plans") ? "unlimited workout plans" : `${FREE_PLANS} workout plans`];
  const slides = [
    { id: "hello", label: "Welcome" }, ...(show("training") ? [{ id: "train", label: "Training" }] : []), ...(show("nutrition") ? [{ id: "eat", label: "Food" }] : []), { id: "plans", label: priced ? "Plans and prices" : "What it costs" },
  ] as const, last = slides.length - 1;
  const go = (index: number) => pager.current?.scrollTo({ left: index * pager.current.clientWidth, behavior: moving ? "smooth" : "auto" });
  // Words settle in when their screen arrives. Without motion they are simply there.
  const words = (index: number, delay = 0) => moving ? { initial: false as const, animate: at === index ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }, transition: { delay: at === index ? delay : 0, duration: .5, ease: [.16, 1, .3, 1] as const } } : {};
  const body = (id: string, index: number) => {
    if (id === "hello") return <><div className="intro-athlete" aria-hidden="true"><img src={gym} alt="" className="is-gym" /><motion.img src={athlete} alt="" className="is-him" {...(moving ? { initial: { opacity: 0, y: 50 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1.1, ease: [.16, 1, .3, 1] } } : {})} /></div>
      <motion.h1 {...words(index)} className="intro-shout"><span>{settings.heroTitle}</span> <span>{settings.heroHighlight}</span></motion.h1><motion.p {...words(index, .1)}>{settings.heroDescription}</motion.p></>;
    if (id === "train") return <><div className="intro-picture is-train" aria-hidden="true"><LoadArt equipment="barbell" name="barbell back squat" weight={140} units="metric" />{show("running") && <RouteArt points={LOOP} width={420} height={190} draw={at === index} key={at === index ? "on" : "off"} />}</div>
      <motion.h2 {...words(index)}>{show("running") ? "Every set. Every step." : "Every set counts."}</motion.h2><motion.p {...words(index, .08)}>{show("running") ? "Follow a workout set by set, with last time's weights waiting for you. Go outside and Kilojoy draws the way you went." : "Follow a workout set by set, with last time's weights waiting for you."} It works without signal too.</motion.p></>;
    if (id === "eat") return <><div className="intro-picture is-food" aria-hidden="true"><img src={food} alt="" /></div>
      <motion.h2 {...words(index)}>Eat like you mean it.</motion.h2><motion.p {...words(index, .08)}>{show("barcode") ? "Search a food or scan the packet, and see your calories and protein add up." : "Search a food and see your calories and protein add up."}{show("mealPlanner") && " Plan the week, and the grocery list writes itself."}</motion.p></>;
    return <><motion.h2 {...words(index)}>{priced ? `${TRIAL_DAYS} days of ${trialName(config)}, free.` : "Free, all of it."}</motion.h2><motion.p {...words(index, .06)}>{priced ? "Everything is open and no card is needed. After that, you choose." : "Every tool in the app is free right now, and we don't ask for a card."}</motion.p>
      {priced && <motion.div {...words(index, .12)} className="intro-plans">{paidPlans(config).map(plan => <PlanPrices key={plan} config={config} plan={plan} />)}
        <section aria-label="Free plan" className="intro-plan"><div className="flex items-baseline justify-between gap-3"><h3>Free</h3><p className="intro-price">R0<small> always</small></p></div><p className="mt-1.5 text-sm">{`${has.slice(0, -1).join(", ")} and ${has.at(-1)}.`.replace(/^./, first => first.toUpperCase())}</p></section>
        <button type="button" className="intro-compare" onClick={() => setComparing(true)}>Compare everything</button></motion.div>}</>;
  };
  return <main className="member-shell app-intro landing-dark">
    <header><span aria-label="Kilojoy" className="intro-brand"><img src={brand.logo} alt="" /><BrandName className="h-5" /></span>{at < last && <button type="button" onClick={() => go(last)}>{priced ? "See prices" : "Skip"}</button>}</header>
    <div ref={pager} className="intro-pager" role="group" aria-roledescription="carousel" aria-label="What Kilojoy does" onScroll={event => { const box = event.currentTarget; setAt(Math.round(box.scrollLeft / Math.max(1, box.clientWidth))); }}>
      {slides.map((slide, index) => <section key={slide.id} aria-roledescription="slide" aria-label={slide.label} data-slide={slide.id} className="intro-slide">{body(slide.id, index)}</section>)}</div>
    <footer><div className="intro-dots">{slides.map((slide, index) => <button key={slide.id} type="button" aria-label={slide.label} aria-current={at === index ? "step" : undefined} onClick={() => go(index)}><i /></button>)}</div>
      {settings.signupEnabled && <Link to="/auth?signup=true" className="member-action large">{priced ? `Start ${TRIAL_DAYS} days free` : settings.heroCta}</Link>}
      <Link to="/auth" className={settings.signupEnabled ? "intro-second" : "member-action large"}>I already have an account</Link></footer>
    {comparing && <Dialog open onOpenChange={setComparing}><DialogContent className="member-shell !min-h-0 max-h-[88svh] max-w-lg overflow-y-auto rounded-3xl"><DialogHeader className="text-left"><DialogTitle className="text-xl">What you get on each plan</DialogTitle><DialogDescription>You can switch or stop any time.</DialogDescription></DialogHeader><div className="intro-table"><PlanTable config={config} /></div></DialogContent></Dialog>}
  </main>;
}
