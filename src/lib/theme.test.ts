import { describe, expect, it } from "vitest";
import { contrast, LOOKS, themeTokens, THEME_NAMES, type BrandLook } from "./theme";
const look = (primaryHsl: string, more: Partial<BrandLook> = {}): BrandLook => ({ primaryHsl, accentHsl: "", lightBackgroundHsl: "", darkBackgroundHsl: "", surface: "tinted", tones: "colour", ...more });
describe("brand colours", () => {
  it("leaves the original look alone until something is chosen", () => { expect(themeTokens(look(""), "light")).toEqual({}); expect(themeTokens(look("0 0% 50%"), "dark").primary).toBe("0 0% 50%"); });
  it("keeps words readable for any colour, in light and dark", () => {
    const shades = [...LOOKS.map(item => item.look), ...Array.from({ length: 12 }, (_, i) => [8, 30, 50, 70, 95].map(l => look(`${i * 30} 90% ${l}%`, { surface: "bold", tones: "brand" }))).flat(), look("60 100% 50%", { accentHsl: "240 100% 50%" }), look("0 0% 0%"), look("0 0% 100%", { surface: "neutral" }), look("200 80% 40%", { lightBackgroundHsl: "50 90% 80%", darkBackgroundHsl: "300 60% 14%" })];
    for (const item of shades) for (const mode of ["light", "dark"] as const) {
      const t = themeTokens(item, mode); if (!t.primary) continue; const name = `${item.primaryHsl} ${item.surface} ${mode}`;
      for (const [words, on] of [["foreground", "background"], ["foreground", "card"], ["muted-foreground", "background"], ["muted-foreground", "card"], ["muted-foreground", "secondary"], ["primary-ink", "background"], ["primary-ink", "card"], ["accent-ink", "card"], ["primary-foreground", "primary"], ["accent-foreground", "accent"], ["hero-foreground", "hero"], ["hero-foreground", "hero-2"]]) expect(contrast(t[words], t[on]), `${name}: ${words} on ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("uses only the one colour when asked", () => { const t = themeTokens(look("220 6% 46%", { tones: "brand", surface: "neutral" }), "dark"); for (const name of THEME_NAMES) expect(Number(t[name].split(" ")[1].replace("%", "")), name).toBeLessThanOrEqual(10); });
});
