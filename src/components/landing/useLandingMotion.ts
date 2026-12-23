import { useReducedMotion } from "framer-motion";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";

/** True only when both the visitor's device and the Brand studio setting allow full motion. */
export function useLandingMotion() {
  const reduced = useReducedMotion();
  return useSiteSettings().motion === "full" && !reduced;
}
