import { useEffect, useRef, useState } from "react";
import { Laptop, Moon, Smartphone, Sun } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { appRoute } from "@/lib/app-paths";
import { PREVIEW_FRAME, type PreviewMessage } from "@/lib/preview";
import type { SiteSettings } from "@/lib/site-settings";

const PAGES = [["Today", "/dashboard?view=member"], ["Food", "/nutrition"], ["Workouts", "/workout-planner"], ["Plans", "/membership"], ["Front page", "/"], ["Sign in", "/auth"], ["Team", "/admin"]] as const;
const SIZE = { laptop: [1280, 860], phone: [390, 780] } as const;

/** Real pages of the app, wearing the draft. */
export default function BrandPreview({ draft }: { draft: SiteSettings }) {
  const frame = useRef<HTMLIFrameElement>(null), stage = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<string>(PAGES[0][1]), [device, setDevice] = useState<keyof typeof SIZE>(() => window.innerWidth < 700 ? "phone" : "laptop"), [theme, setTheme] = useState<"light" | "dark">(useTheme().theme), [room, setRoom] = useState(600), [ready, setReady] = useState(false);
  const latest = useRef<PreviewMessage>({ type: "fitx-preview", settings: draft, theme }); latest.current = { type: "fitx-preview", settings: draft, theme };
  const send = () => frame.current?.contentWindow?.postMessage(latest.current, window.location.origin);
  useEffect(send, [draft, theme]);
  useEffect(() => {
    const answer = (event: MessageEvent) => { if (event.source === frame.current?.contentWindow && event.origin === window.location.origin && event.data?.type === "fitx-preview-ready") { send(); setReady(true); } };
    window.addEventListener("message", answer); return () => window.removeEventListener("message", answer);
  }, []);
  useEffect(() => { const watch = new ResizeObserver(([box]) => setRoom(box.contentRect.width)); if (stage.current) watch.observe(stage.current); return () => watch.disconnect(); }, []);
  const [width, height] = SIZE[device], scale = Math.min(1, room / width, device === "phone" ? 620 / height : 1);
  const toggle = (on: boolean) => `grid h-9 w-9 place-items-center rounded-lg ${on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`;
  return <section aria-label="Preview" className="workspace-card overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-2.5">
      <div role="group" aria-label="Page to preview" className="flex min-w-0 gap-1 overflow-x-auto scrollbar-hide">{PAGES.map(([label, path]) => <button key={path} aria-pressed={page === path} onClick={() => { setReady(false); setPage(path); }} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${page === path ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
      <div className="flex gap-1"><button aria-label="Laptop preview" aria-pressed={device === "laptop"} className={toggle(device === "laptop")} onClick={() => setDevice("laptop")}><Laptop size={16} /></button><button aria-label="Phone preview" aria-pressed={device === "phone"} className={toggle(device === "phone")} onClick={() => setDevice("phone")}><Smartphone size={16} /></button>
        <button aria-label={theme === "dark" ? "Preview light mode" : "Preview dark mode"} className={toggle(false)} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button></div>
    </div>
    <div ref={stage} className="relative bg-secondary/40" style={{ height: height * scale }}>
      {!ready && <p role="status" className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Opening the page…</p>}
      <iframe ref={frame} key={page} name={PREVIEW_FRAME} src={appRoute(page)} title="Preview of your app with these changes" tabIndex={-1} className="absolute top-0 origin-top-left border-0" style={{ width, height, transform: `scale(${scale})`, left: Math.max(0, (room - width * scale) / 2), opacity: ready ? 1 : 0 }} />
    </div>
    <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">These are your real pages with the draft applied. You can scroll them, but nothing in here can be pressed or saved.</p>
  </section>;
}
