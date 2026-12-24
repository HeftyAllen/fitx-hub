import { useReducedMotion } from "framer-motion";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
/** Movement only where both the site and the person's own device allow it. */
export function useSessionMotion() {
  const settings = useSiteSettings(), reduced = useReducedMotion();
  return { motionEnabled: settings.motion === "full" && !reduced };
}
