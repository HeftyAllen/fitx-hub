import type { SiteSettings } from "./site-settings";
import type { Theme } from "@/contexts/ThemeContext";

/** The brand studio shows real pages of the app in a frame. In that frame nothing can be clicked or saved, and the draft is used instead of the published brand. */
export const PREVIEW_FRAME = "fitx-brand-preview";
export const previewing = (() => { try { return window.name === PREVIEW_FRAME && window.parent !== window && !!window.parent.location.origin; } catch { return false; } })();
export type PreviewMessage = { type: "fitx-preview"; settings: SiteSettings; theme: Theme };
/** Calls back with every draft the studio sends. Only a window of this same site is listened to. */
export function onPreview(use: (message: PreviewMessage) => void) {
  if (!previewing) return () => {};
  const listen = (event: MessageEvent) => { if (event.source === window.parent && event.origin === window.location.origin && event.data?.type === "fitx-preview") use(event.data); };
  window.addEventListener("message", listen);
  window.parent.postMessage({ type: "fitx-preview-ready" }, window.location.origin);
  return () => window.removeEventListener("message", listen);
}
