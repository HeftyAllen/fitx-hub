import { useEffect } from "react";

declare global { interface Window { kilojoyCurtain?: { /** Covers the page. From sign-in the logo starts where it already is on the page. */ show(kind: "in" | "new" | "unlock", from?: DOMRect | null): void; /** The app is running. */ ready(): void; /** Something is still loading; call what it returns when that is done. */ hold(): () => void; readonly up: boolean } } }
/** What plays when the app opens and after signing in. It is part of index.html, see src/opening. */
export const curtain = () => window.kilojoyCurtain;
/** Keeps the curtain closed for as long as this is on the page. */
export function useCurtainHold() { useEffect(() => curtain()?.hold(), []); }
