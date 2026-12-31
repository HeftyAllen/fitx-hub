import { useId } from "react";
import { useBrand } from "@/contexts/SiteSettingsContext";
import { useTheme } from "@/contexts/ThemeContext";
import { DEFAULT_BRAND, MAKER } from "@/lib/site-settings";
import mascot from "@/assets/mascot.webp";
import mascotLight from "@/assets/mascot-light.webp";
import small from "@/assets/mascot-small.webp";
import smallLight from "@/assets/mascot-small-light.webp";

/** The app's name in its own lettering. An app given another name in the brand studio gets that name in plain type. */
export function BrandName({ className = "" }: { className?: string }) {
  const { name } = useBrand(), shade = useId();
  if (name !== DEFAULT_BRAND) return <>{name}</>;
  return <><span className="sr-only">{name}</span><svg viewBox="0 0 595 100" aria-hidden="true" className={`brand-name ${className}`}>
    <linearGradient id={shade} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--joy-top)" /><stop offset="1" stopColor="var(--joy-foot)" /></linearGradient>
    <path fill="currentColor" fillRule="evenodd" d="M0 0H27V37L53 0H85L50 48L88 100H55L27 62V100H0ZM98 0H125V100H98ZM135 0H162V76H207V100H135ZM229 0H285L303 18V82L285 100H229L211 82V18ZM244 24L238 30V70L244 76H270L276 70V30L270 24Z" />
    <path fill={`url(#${shade})`} fillRule="evenodd" d="M360 0H387V82L369 100H331L313 82V58H340V70L346 76H354L360 70ZM415 0H471L489 18V82L471 100H415L397 82V18ZM430 24L424 30V70L430 76H456L462 70V30L456 24ZM499 0H530L547 34L564 0H595L560.5 62V100H533.5V62Z" />
  </svg></>;
}

/** The brand with its logo at the size of a button: in menus, headers and next to the name. `dark` is for places that are dark in either theme. */
export function useSmallBrand(dark = false) { const { theme } = useTheme(), brand = useBrand(dark || theme === "dark" ? small : smallLight); return { ...brand, logo: brand.logo! }; }

/** The laughing kettlebell in full, where there is room for it. An uploaded logo takes its place. */
export function Mascot({ className = "" }: { className?: string }) {
  const { theme } = useTheme(), brand = useBrand(theme === "dark" ? mascot : mascotLight);
  return <img src={brand.logo} alt="" className={className} />;
}

export const BuiltBy = ({ className = "" }: { className?: string }) => <p className={`text-sm text-muted-foreground ${className}`}>Built by <a href={MAKER.url} target="_blank" rel="noopener" className="font-semibold text-foreground underline-offset-4 hover:underline">{MAKER.name}</a></p>;
