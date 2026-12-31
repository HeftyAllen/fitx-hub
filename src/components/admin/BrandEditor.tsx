import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { AlertTriangle, Check, ImagePlus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import logoMark from "@/assets/mascot-small.webp";
import { storage } from "@/lib/firebase";
import { useSettingsEditor } from "@/hooks/useSettingsEditor";
import { DEFAULT_SETTINGS, hexToHsl, hslToHex, normalizeSiteSettings, parseColour, safeAssetUrl, safeExternalUrl, validHsl, type SiteSettings } from "@/lib/site-settings";
import { FONTS, LOOKS, themeTokens } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import BrandPreview from "./BrandPreview";
import Choice from "./Choice";

type AssetKey = "logoUrl" | "darkLogoUrl" | "faviconUrl" | "heroImageUrl";
type ColourKey = "primaryHsl" | "accentHsl" | "lightBackgroundHsl" | "darkBackgroundHsl";
type TextKey = "businessName" | "shortName" | "tagline" | "legalName" | "supportEmail" | "supportUrl" | "heroTitle" | "heroHighlight" | "heroDescription" | "heroCta" | "loginTitle" | "loginDescription" | "dashboardSubtitle" | "welcomeTitle" | "sidebarTitle" | "sidebarDescription" | "footerText" | "announcementBanner" | "maintenanceMessage";
const PARTS = [["look", "Look"], ["identity", "Name and logo"], ["words", "Words"], ["notices", "Notices"], ["versions", "Versions"]] as const;
const COLOUR_NAME: Record<ColourKey, string> = { primaryHsl: "main colour", accentHsl: "second colour", lightBackgroundHsl: "light background", darkBackgroundHsl: "dark background" };
const ASSETS: [AssetKey, string, string][] = [["logoUrl", "Main logo", "Shown in the menu and on sign-in"], ["darkLogoUrl", "Logo for dark mode", "Leave empty to use the main logo"], ["faviconUrl", "Browser and app icon", "Square, at least 192 pixels wide"], ["heroImageUrl", "Front page picture", "Behind the headline on your front page"]];

/** A colour well with a box beside it that takes a name, a hex code or the stored numbers. */
function Colour({ id, label, value, shown, placeholder, disabled, onChange }: { id: ColourKey; label: string; value: string; shown: string; placeholder: string; disabled: boolean; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null), wrong = typed !== null && parseColour(typed) === null;
  return <div className="space-y-2"><Label htmlFor={`brand-${id}`}>{label}</Label>
    <div className="flex gap-2"><input type="color" aria-label={`Pick the ${COLOUR_NAME[id]}`} value={hslToHex(value || shown)} disabled={disabled} onChange={event => { setTyped(null); onChange(hexToHsl(event.target.value)); }} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-border bg-transparent p-1" />
      <Input id={`brand-${id}`} className="h-11" value={typed ?? (value && hslToHex(value))} placeholder={placeholder} disabled={disabled} aria-invalid={wrong} aria-describedby={wrong ? `brand-${id}-wrong` : undefined} onChange={event => { const text = event.target.value, colour = parseColour(text); setTyped(text); if (colour !== null) onChange(colour); }} onBlur={() => !wrong && setTyped(null)} />
      {value && <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Clear the ${COLOUR_NAME[id]}`} disabled={disabled} onClick={() => { setTyped(null); onChange(""); }}><X size={16} /></Button>}</div>
    {wrong && <p id={`brand-${id}-wrong`} role="alert" className="text-xs text-destructive">Type a colour name such as gray, or a code such as #6b7280.</p>}</div>;
}

export default function BrandEditor() {
  const editor = useSettingsEditor("branding", normalizeSiteSettings), { draft, edit, readOnly, loading, saving, dirty } = editor;
  const [params, setParams] = useSearchParams(), part = PARTS.find(([id]) => id === params.get("part"))?.[0] ?? "look", setPart = (id: string) => setParams(id === "look" ? {} : { part: id }, { replace: true });
  const [uploading, setUploading] = useState<AssetKey | null>(null), [exact, setExact] = useState(false);
  const file = useRef<HTMLInputElement>(null), preview = useRef<HTMLDivElement>(null), target = useRef<AssetKey>("logoUrl");
  const text = (key: TextKey, label: string, max = 250, multiline = false, hint = "") => { const Field = multiline ? Textarea : Input; return <div className="space-y-2" key={key}><Label htmlFor={`brand-${key}`}>{label}</Label><Field id={`brand-${key}`} value={draft[key]} maxLength={max} disabled={readOnly} onChange={(event: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => edit({ [key]: event.target.value })} />{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>; };
  const toggle = (key: "maintenanceMode" | "signupEnabled" | "signInLink" | "signInApple" | "signInFacebook" | "signInMicrosoft", label: string, hint: string) => <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4"><div><Label htmlFor={`brand-${key}`}>{label}</Label><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div><Switch id={`brand-${key}`} checked={draft[key]} disabled={readOnly} onCheckedChange={checked => edit({ [key]: checked })} /></div>;
  function problem(value: SiteSettings): [string, string] | null {
    if (!value.businessName.trim()) return ["identity", "Give your app a name."];
    for (const [key, label] of ASSETS) if (!safeAssetUrl(value[key])) return ["identity", `${label}: use a web address starting with https://, or upload a picture.`];
    if (value.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.supportEmail)) return ["identity", "Check the support email address."];
    if (!safeExternalUrl(value.supportUrl)) return ["identity", "The support website must start with https://."];
    for (const key of Object.keys(COLOUR_NAME) as ColourKey[]) if (value[key] && !validHsl(value[key])) return ["look", `Check the ${COLOUR_NAME[key]}.`];
    return null;
  }
  async function publish() { const issue = problem(draft); if (issue) { setPart(issue[0]); toast.error(issue[1]); return; } await editor.publish(normalizeSiteSettings(draft)); }
  async function upload(picture: File) {
    const key = target.current;
    if (!["image/png", "image/jpeg", "image/webp", "image/x-icon", "image/vnd.microsoft.icon"].includes(picture.type) || picture.size > 2 * 1024 * 1024) { toast.error("Choose a PNG, JPEG, WebP or ICO picture under 2 MB."); return; }
    setUploading(key);
    try {
      const asset = ref(storage, `public/branding/${key}-${crypto.randomUUID()}.${picture.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "png"}`);
      await uploadBytes(asset, picture, { contentType: picture.type, cacheControl: "public,max-age=86400" });
      edit({ [key]: await getDownloadURL(asset) }); toast.success("Picture added to your draft. Publish to use it.");
    } catch { toast.error("The picture could not upload. Your published brand hasn't changed."); }
    finally { setUploading(null); }
  }
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Loading your brand…</p>;
  const light = themeTokens(draft, "light"), current = LOOKS.find(item => (Object.keys(item.look) as (keyof typeof item.look)[]).every(key => item.look[key] === draft[key]));
  const usual = light.primary ?? "165 76% 29%";
  return <div className="space-y-5">
    <div className="workspace-card sticky top-[88px] z-20 flex flex-wrap items-center justify-between gap-3 p-3 pl-5">
      <p role="status" className="flex items-center gap-2 text-sm font-semibold">{dirty ? <><span className="h-2 w-2 rounded-full bg-tone-amber" />Draft, not published yet</> : <><Check size={16} className="text-primary" />This is what everyone sees</>}</p>
      <div className="flex flex-wrap gap-2"><Button variant="ghost" className="xl:hidden" onClick={() => preview.current?.scrollIntoView({ behavior: "smooth", block: "end" })}>See it</Button><Button variant="outline" disabled={!dirty || saving} onClick={editor.discard}>Discard</Button><Button disabled={readOnly || saving || !!uploading || editor.conflict || !dirty} onClick={publish}>{saving ? "Publishing…" : "Publish brand"}</Button></div>
    </div>
    {(editor.error || editor.conflict) && <p role="alert" className="flex gap-2 rounded-xl border border-destructive/30 p-4 text-sm"><AlertTriangle size={17} className="shrink-0 text-destructive" />{editor.error || "Someone else published a newer version while you were editing. Discard to load it, then make your changes again."}</p>}
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      <div className="workspace-card min-w-0">
        <div role="tablist" aria-label="Parts of your brand" className="flex gap-1 overflow-x-auto border-b border-border p-2 scrollbar-hide">{PARTS.map(([id, label]) => <button key={id} role="tab" aria-selected={part === id} onClick={() => setPart(id)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${part === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
        <div className="space-y-6 p-5">
          {part === "look" && <>
            <div className="space-y-3"><p className="text-sm font-semibold">Start from a look</p><div className="grid grid-cols-2 gap-2">{LOOKS.map(({ name, look }) => { const shades = themeTokens(look, "light"); return <button key={name} aria-pressed={current?.name === name} disabled={readOnly} onClick={() => edit(look)} className={`flex items-center gap-3 rounded-xl border p-2.5 text-left text-sm font-medium transition-colors ${current?.name === name ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}>
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-border"><span className="w-2/3" style={{ background: `hsl(${shades.primary ?? "165 76% 29%"})` }} /><span className="flex-1" style={{ background: `hsl(${shades.accent ?? "165 70% 31%"})` }} /></span>{name}</button>; })}</div></div>
            <Colour id="primaryHsl" label="Main colour" value={draft.primaryHsl} shown={usual} placeholder="gray, navy, #6b7280…" disabled={readOnly} onChange={primaryHsl => edit({ primaryHsl })} />
            <p className="!mt-2 text-xs text-muted-foreground">Buttons, links, charts, backgrounds and menus on every page follow this one colour. Shades are adjusted so words stay readable in light and dark.</p>
            <Choice label="Backgrounds" value={draft.surface} disabled={readOnly} onChange={surface => edit({ surface })} options={[["neutral", "Plain grey"], ["tinted", "Hint of colour"], ["bold", "Full of colour"]]} />
            <Choice label="Meals, workouts and badges" value={draft.tones} disabled={readOnly} onChange={tones => edit({ tones })} options={[["colour", "Different colours"], ["brand", "Only my colour"]]} />
            <Choice label="Corners" value={String(draft.radius)} disabled={readOnly} onChange={radius => edit({ radius: Number(radius) })} options={[["0", "Square"], ["0.6", "Slight"], ["1.25", "Round"], ["1.8", "Very round"]]} />
            <div className="space-y-2"><p className="text-sm font-medium">Lettering</p><div role="radiogroup" aria-label="Lettering" className="grid grid-cols-2 gap-2">{(Object.keys(FONTS) as (keyof typeof FONTS)[]).map(id => <button key={id} role="radio" aria-checked={draft.fontFamily === id} disabled={readOnly} onClick={() => edit({ fontFamily: id })} className={`rounded-xl border p-3 text-left text-sm font-semibold ${draft.fontFamily === id ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`} style={{ fontFamily: FONTS[id][1] }}>{FONTS[id][0]}</button>)}</div></div>
            <Choice label="Movement" value={draft.motion} disabled={readOnly} onChange={motion => edit({ motion })} options={[["full", "Lively"], ["reduced", "Calm"], ["off", "None"]]} />
            <button className="min-h-9 text-sm font-semibold text-primary" aria-expanded={exact} onClick={() => setExact(!exact)}>{exact ? "Hide exact colours" : "Set exact colours myself"}</button>
            {exact && <div className="space-y-4">{(["accentHsl", "lightBackgroundHsl", "darkBackgroundHsl"] as const).map(id => <Colour key={id} id={id} label={COLOUR_NAME[id][0].toUpperCase() + COLOUR_NAME[id].slice(1)} value={draft[id]} shown={id === "accentHsl" ? light.accent ?? usual : id === "lightBackgroundHsl" ? light.background ?? "150 18% 97%" : themeTokens(draft, "dark").background ?? "160 16% 7%"} placeholder="Chosen for you" disabled={readOnly} onChange={value => edit({ [id]: value })} />)}</div>}
          </>}
          {part === "identity" && <>
            {text("businessName", "App name", 60)}{text("shortName", "Name under the phone icon", 20, false, "Up to 20 letters. Leave empty to use the app name.")}{text("tagline", "Tagline", 160)}
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon" className="hidden" aria-label="Brand picture" onChange={event => { const picture = event.target.files?.[0]; if (picture) void upload(picture); event.target.value = ""; }} />
            {ASSETS.map(([key, label, hint]) => <div key={key} className="space-y-2"><Label htmlFor={`brand-${key}`}>{label}</Label><div className="flex items-center gap-3">
              <button aria-label={`Upload ${label.toLowerCase()}`} disabled={readOnly || !!uploading} onClick={() => { target.current = key; file.current?.click(); }} className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-secondary/50 hover:border-primary">{uploading === key ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : draft[key] && safeAssetUrl(draft[key]) ? <img src={draft[key]} alt="" className="h-full w-full object-contain p-1" /> : key === "logoUrl" ? <img src={logoMark} alt="" className="h-full w-full object-contain p-2 opacity-60" /> : <ImagePlus size={18} className="text-muted-foreground" />}</button>
              <div className="min-w-0 flex-1"><Input id={`brand-${key}`} value={draft[key]} disabled={readOnly} placeholder="Upload, or paste a link" onChange={event => edit({ [key]: event.target.value })} /><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div></div></div>)}
            <div className="space-y-4 border-t border-border pt-5"><p className="text-sm font-semibold">Who runs this app</p>{text("legalName", "Registered business name", 120, false, "Shown on your privacy policy and terms.")}{text("supportEmail", "Support email")}{text("supportUrl", "Support website")}{text("footerText", "Line at the bottom of the front page")}
              {(!draft.legalName || !draft.supportEmail) && <p className="flex gap-2 rounded-xl bg-tone-amber/10 p-3 text-xs"><AlertTriangle size={15} className="shrink-0 text-tone-amber" />Your privacy policy can't tell people who runs the app or how to reach you until both of these are filled in.</p>}</div>
          </>}
          {part === "words" && <>
            <p className="text-sm font-semibold">Front page</p>{text("heroTitle", "Headline", 120)}{text("heroHighlight", "Second line", 120)}{text("heroDescription", "Description", 500, true)}{text("heroCta", "Button", 50)}
            <p className="border-t border-border pt-5 text-sm font-semibold">Sign in</p>{text("loginTitle", "Heading", 100)}{text("loginDescription", "Description")}
            <p className="pt-2 text-sm font-semibold">Ways to sign in</p><p className="!mt-1 text-sm text-muted-foreground">Email with a password and Google are always there. Set each of these up in Firebase first, under Authentication, then Sign-in method. Then switch it on here.</p>
            {toggle("signInLink", "Emailed link", "They type their email and get a link that signs them in. Turn on “Email link” under Email/Password.")}{toggle("signInApple", "Apple", "Needs a paid Apple developer account.")}{toggle("signInFacebook", "Facebook", "Needs an app on Meta for Developers.")}{toggle("signInMicrosoft", "Microsoft", "Needs an app registered with Microsoft Azure.")}
            <p className="border-t border-border pt-5 text-sm font-semibold">Inside the app</p>{text("welcomeTitle", "Welcome on Today", 120)}{text("dashboardSubtitle", "Line under the greeting")}
          </>}
          {part === "notices" && <>{text("announcementBanner", "Banner for members", 300, true, "Shown at the top of every member page. Leave empty for no banner.")}{toggle("maintenanceMode", "Maintenance notice", "Shows the message below. People can keep using the app.")}{text("maintenanceMessage", "Maintenance message", 300, true)}{toggle("signupEnabled", "Let new people sign up", "Turn off to close sign-ups. Members can still sign in.")}</>}
          {part === "versions" && <><p className="text-sm text-muted-foreground">Every time you publish, the version before it is kept here. Loading one puts it in your draft, so you can look before you publish.</p>
            <ul className="divide-y divide-border">{editor.history.map(item => <li key={item.id} className="flex items-center gap-3 py-3"><span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg" style={{ background: `hsl(${themeTokens(item.settings, "light").primary ?? "165 76% 29%"})` }} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.settings.businessName}</span><span className="text-xs text-muted-foreground">Used until {item.date}</span></span><Button size="sm" variant="outline" disabled={readOnly} onClick={() => edit(item.settings)}>Load</Button></li>)}</ul>
            {!editor.history.length && <p className="text-sm">No earlier versions yet.</p>}
            <Button variant="outline" disabled={readOnly} onClick={() => edit({ ...DEFAULT_SETTINGS })}><RotateCcw size={15} className="mr-2" />Start again from the original Kilojoy look</Button></>}
        </div>
      </div>
      <div ref={preview} className="min-w-0 xl:sticky xl:top-[168px]"><BrandPreview draft={draft} /></div>
    </div>
  </div>;
}
