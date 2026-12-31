import { hslToHex, validHsl, type SiteSettings } from "./site-settings";

/**
 * Turns a few brand choices into every colour the app uses, for light and for dark.
 * Text and buttons are nudged lighter or darker until they can be read, whatever colour is picked.
 */
export type Mode = "light" | "dark";
export type BrandLook = Pick<SiteSettings, "primaryHsl" | "accentHsl" | "lightBackgroundHsl" | "darkBackgroundHsl" | "surface" | "tones">;
type Hsl = [number, number, number];

const read = (value: string): Hsl | null => validHsl(value) ? value.split(/\s+/).map(Number.parseFloat) as Hsl : null;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const say = ([h, s, l]: Hsl) => `${Math.round(((h % 360) + 360) % 360)} ${Math.round(clamp(s, 0, 100) * 10) / 10}% ${Math.round(clamp(l, 0, 100) * 10) / 10}%`;
const rgb = (hsl: string) => { const hex = hslToHex(hsl); return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); };
const light = (parts: number[]) => { const [r, g, b] = parts.map(part => (part /= 255) <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const luminance = (hsl: string) => light(rgb(hsl));
const ratio = (a: number, b: number) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
/** How far apart two colours are. Small words need 4.5. A tint is the same colour laid faintly over the background, as badges do. */
export function contrast(words: string, on: string, tint = 0) { const top = rgb(words), under = rgb(on).map((part, i) => part * (1 - tint) + top[i] * tint); return ratio(light(top), light(under)); }
/** The nearest shade of a colour that can be read on a background. */
export function readable([h, s, l]: Hsl, on: string, need = 4.6, tint = 0): Hsl {
  const way = luminance(on) > .18 ? -1 : 1; let shade = l;
  while (contrast(say([h, s, shade]), on, tint) < need && (way > 0 ? shade < 100 : shade > 0)) shade = clamp(shade + way, 0, 100);
  return [h, s, shade];
}
const onTop = (hsl: string) => luminance(hsl) <= .179 ? "0 0% 100%" : contrast("0 0% 6%", hsl) >= 4.5 ? "0 0% 6%" : "0 0% 0%";

/** Empty when nothing was chosen, so the app keeps the look it was designed with. */
export function themeTokens(look: BrandLook, mode: Mode): Record<string, string> {
  const chosen = read(look.primaryHsl), paper = read(mode === "dark" ? look.darkBackgroundHsl : look.lightBackgroundHsl);
  if (!chosen && !paper && look.surface === "tinted" && look.tones === "colour" && !look.accentHsl) return {};
  const brand: Hsl = chosen ?? (mode === "dark" ? [158, 63, 62] : [165, 76, 29]), dark = mode === "dark";
  // How much of the brand colour the greys carry. A grey brand keeps them grey.
  const [hue, tint] = paper ? [paper[0], Math.min(paper[1], 40)] : [brand[0], { neutral: 0, tinted: 13, bold: 34 }[look.surface] * Math.min(1, brand[1] / 60)];
  const base = paper?.[2] ?? (dark ? look.surface === "bold" ? 8 : 6.5 : look.surface === "bold" ? 94 : 97), step = (by: number) => clamp(base + (dark ? by : -by), 0, 100);
  const background = say([hue, tint, base]), card = dark ? say([hue, tint * .9, step(4.2)]) : say([hue, tint, Math.max(base, look.surface === "bold" ? 98.5 : 100)]);
  const foreground = say(readable([hue, Math.min(tint, 18), dark ? 95 : 12], background, 11)), secondary = say([hue, tint, step(dark ? 8.5 : 4)]);
  const muted = say(readable([hue, tint * .55, dark ? 64 : 42], secondary)), border = say([hue, tint * .85, step(dark ? 13 : 9.5)]), input = say([hue, tint * .85, step(dark ? 17 : 11)]);
  // Buttons keep the exact brand colour unless it would vanish into the page. Words in the brand colour use a shade that can be read, even on a tinted badge.
  const second = read(look.accentHsl) ?? [brand[0] + (brand[1] < 8 ? 0 : 24), brand[1] * .92, brand[2]] as Hsl, ink = (colour: Hsl) => say(readable(colour, dark ? secondary : background, 4.6, .16));
  const primary = say(readable(brand, card, 1.8)), accent = say(readable(second, card, 1.8));
  const tokens: Record<string, string> = { background, foreground, card, "card-foreground": foreground, popover: card, "popover-foreground": foreground, secondary, "secondary-foreground": foreground, muted: secondary, "muted-foreground": muted, border, input,
    primary, "primary-ink": ink(brand), "primary-foreground": onTop(primary), ring: primary, accent, "accent-ink": ink(second), "accent-foreground": onTop(accent),
    "sidebar-background": card, "sidebar-foreground": foreground, "sidebar-primary": primary, "sidebar-primary-foreground": onTop(primary), "sidebar-accent": secondary, "sidebar-accent-foreground": foreground, "sidebar-border": border, "sidebar-ring": primary };
  // The big card on Today: the brand at full strength, with words that can be read across both ends of it.
  const words = onTop(say(brand)); Object.assign(tokens, { hero: say(readable(brand, words)), "hero-2": say(readable(read(look.accentHsl) ?? [brand[0] + (brand[1] < 8 ? 0 : 18), brand[1] * .8, brand[2] * .82], words)), "hero-foreground": words });
  if (look.tones === "brand") for (const [index, name] of ["blue", "mint", "violet", "amber", "rose", "cyan"].entries()) tokens[`tone-${name}`] = ink([brand[0] + (brand[1] < 8 ? 0 : [0, 12, -12, 20, -20, 6][index]), brand[1] * [1, .85, .85, .7, .7, .9][index], brand[2]]);
  return tokens;
}
/** Every name the theme can set, so switching back to the defaults clears all of them. */
export const THEME_NAMES = [...Object.keys(themeTokens({ primaryHsl: "0 0% 50%", accentHsl: "", lightBackgroundHsl: "", darkBackgroundHsl: "", surface: "bold", tones: "brand" }, "dark"))];

/** Ready-made looks. Each one sets everything about colour, so trying one never leaves half of another behind. */
export const LOOKS: { name: string; look: BrandLook }[] = ([
  ["Kilojoy green", "", "", "tinted", "colour"], ["Ocean", "221 83% 53%", "187 76% 38%", "tinted", "colour"], ["Graphite", "220 6% 46%", "220 8% 60%", "neutral", "brand"], ["Violet", "262 65% 58%", "316 70% 52%", "tinted", "colour"],
  ["Ember", "18 90% 50%", "346 75% 50%", "tinted", "colour"], ["Crimson", "352 78% 50%", "20 85% 52%", "tinted", "colour"], ["Gold", "42 92% 48%", "28 88% 50%", "neutral", "colour"], ["Ink", "0 0% 14%", "0 0% 40%", "neutral", "brand"],
] as const).map(([name, primaryHsl, accentHsl, surface, tones]) => ({ name, look: { primaryHsl, accentHsl, lightBackgroundHsl: "", darkBackgroundHsl: "", surface, tones } }));

export const FONTS = { inter: ["Inter", "Inter, sans-serif", ""], syne: ["Syne", "Syne, Inter, sans-serif", ""], manrope: ["Manrope", "Manrope, Inter, sans-serif", "Manrope:wght@400..800"], outfit: ["Outfit", "Outfit, Inter, sans-serif", "Outfit:wght@400..800"], barlow: ["Barlow", "Barlow, Inter, sans-serif", "Barlow:wght@400;500;600;700;800"], system: ["The device's own font", "system-ui, sans-serif", ""] } as const satisfies Record<string, readonly [string, string, string]>;
