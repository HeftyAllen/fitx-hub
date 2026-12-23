import { useRef, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useScroll, useSpring, useTransform } from "framer-motion";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import ChalkDust from "./ChalkDust";
import { useLandingMotion } from "./useLandingMotion";
import athleteImg from "@/assets/landing-athlete.webp";
import gymImg from "@/assets/landing-gym.webp";

const SLAM = [.16, 1, .3, 1] as const;
const longestWord = (text: string) => Math.max(...text.split(/\s+/).map(word => word.length), 1);

/**
 * The first line sits behind the athlete and the second in front of him. The h1 creates no stacking context,
 * so its two lines can be layered around the cut-out while staying one heading for readers and search engines.
 */
export default function LandingHero({ startTo, startLabel, onExplore }: { startTo: string; startLabel: string; onExplore: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const settings = useSiteSettings();
  const moving = useLandingMotion();
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end start"] });
  const pointerX = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });
  const pointerY = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });

  const gymX = useTransform(pointerX, value => value * 14);
  const gymScale = useTransform(scrollYProgress, [0, 1], [1.06, 1.2]);
  const backX = useTransform([pointerX, scrollYProgress], ([x, scroll]: number[]) => x * 22 - scroll * 260);
  const frontX = useTransform([pointerX, scrollYProgress], ([x, scroll]: number[]) => x * -30 + scroll * 260);
  const athleteX = useTransform(pointerX, value => value * -16);
  const athleteY = useTransform([pointerY, scrollYProgress], ([y, scroll]: number[]) => y * -8 + scroll * 90);
  const athleteScale = useTransform(scrollYProgress, [0, 1], [1, 1.16]);

  const follow = (event: PointerEvent) => {
    if (!moving || event.pointerType !== "mouse") return;
    pointerX.set(event.clientX / window.innerWidth * 2 - 1);
    pointerY.set(event.clientY / window.innerHeight * 2 - 1);
  };
  const enter = (from: Record<string, number | string>, to: Record<string, number | string>, delay: number, duration = 1) =>
    moving ? { initial: from, animate: to, transition: { delay, duration, ease: SLAM } } : {};

  const title = settings.heroTitle, highlight = settings.heroHighlight;
  const fit = {
    "--line": Math.max(title.length, highlight.length, 8),
    "--word": Math.max(longestWord(title), longestWord(highlight), 6),
  } as CSSProperties;
  const custom = settings.heroImageUrl;

  return (
    <section ref={section} onPointerMove={follow} style={fit} className={`landing-dark landing-hero ${custom ? "has-custom-image" : ""}`}>
      <motion.div className="landing-hero-gym" style={moving ? { x: gymX, scale: gymScale } : undefined}>
        <motion.img src={custom || gymImg} alt="" {...(moving ? { initial: { opacity: 0 }, animate: { opacity: [0, .5, .12, .8, .4, 1] }, transition: { duration: .9, times: [0, .12, .2, .34, .44, 1] } } : {})} />
      </motion.div>

      <h1>
        <motion.span className="landing-hero-line is-back" style={moving ? { x: backX } : undefined}>
          <motion.span {...enter({ opacity: 0, x: "-18%" }, { opacity: 1, x: "0%" }, .25)}>{title}</motion.span>
        </motion.span>{" "}
        <motion.span className="landing-hero-line is-front" style={moving ? { x: frontX } : undefined}>
          <motion.span {...enter({ opacity: 0, x: "18%" }, { opacity: 1, x: "0%" }, .42)}>{highlight}</motion.span>
        </motion.span>
      </h1>

      {!custom && (
        <motion.div className="landing-hero-athlete" style={moving ? { x: athleteX, y: athleteY, scale: athleteScale } : undefined}>
          <motion.img src={athleteImg} alt="Athlete curling a heavy dumbbell" width={1037} height={1578}
            {...{ fetchpriority: "high" }}
            {...enter({ opacity: 0, y: 70, filter: "brightness(0)" }, { opacity: 1, y: 0, filter: "brightness(1.08)" }, .1, 1.3)} />
        </motion.div>
      )}
      <div className="landing-hero-floor" />
      {moving && <ChalkDust className="landing-hero-chalk" />}

      <motion.div className="landing-hero-foot" {...enter({ opacity: 0, y: 24 }, { opacity: 1, y: 0 }, .75, .7)}>
        <p>{settings.heroDescription}</p>
        <div className="flex flex-wrap gap-3">
          <Link to={startTo} className="member-action large landing-press">{startLabel}</Link>
          <a href="#features" onClick={onExplore} className="member-action secondary large landing-press">Explore the app</a>
        </div>
      </motion.div>
    </section>
  );
}
