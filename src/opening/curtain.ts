import { bellHtml, nameHtml, PARTS } from "./bell";
/**
 * The curtain: Kilojoy's opening, and what covers the screen between signing in and the first page.
 *
 * vite.config.ts builds this into index.html, because it has to be on screen before the app's own code has arrived. The app talks
 * to it through window.kilojoyCurtain (src/lib/curtain.ts). It only moves with transforms and opacity, which phones keep smooth
 * while they are busy loading the rest, apart from the last half second when it opens up through the handle.
 */
type Kind = "open" | "in" | "new" | "unlock";
const NAVY = "#0A1B2A", root = document.documentElement, base = document.currentScript?.getAttribute("data-base") ?? "/";
/** How long each one plays at least, in milliseconds, and how long it may ever keep someone waiting. */
const LEAST: Record<Kind, number> = { open: 1850, in: 1500, new: 1700, unlock: 640 }, MOST = 9000;
let box: HTMLElement | null = null, kind: Kind = "open", began = 0, started = false, holds = 0, ready = false, quiet = 0, leaving = false, timer = 0;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const renamed = () => { try { return localStorage.getItem("fitx-own-brand") === "1"; } catch { return false; } };

function show(which: Kind, from?: DOMRect | null) {
  if (box) { box.remove(); clearInterval(timer); }
  kind = which; leaving = false; quiet = 0; started = false; began = performance.now();
  box = document.createElement("div"); box.className = `kj-curtain is-${which}`; box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<div class="kj-dive"><div class="kj-stage"><i class="kj-shock"></i><div class="kj-box">${bellHtml(base)}</div>${which === "unlock" ? "" : which === "open" ? `<div class="kj-name">${nameHtml()}</div>` : `<p class="kj-words"><b>${which === "new" ? "Welcome to Kilojoy." : "You're in."}</b><span>${which === "new" ? "Let's get you set up." : "Let's go."}</span></p>`}</div></div>`;
  if (still()) box.classList.add("is-still");
  document.body.appendChild(box);
  if (from?.width) { const bell = box.querySelector(".kj-box")!.getBoundingClientRect(), set = (name: string, value: string) => box!.style.setProperty(name, value);
    set("--fx", `${from.left + from.width / 2 - (bell.left + bell.width / 2)}px`); set("--fy", `${from.top + from.height / 2 - (bell.top + bell.height / 2)}px`); set("--fs", `${from.width / bell.width}`);
    set("--cr", `${from.width * .56}px`); set("--cx", `${from.left + from.width / 2}px`); set("--cy", `${from.top + from.height / 2}px`); box.classList.add("is-from"); }
  // It starts moving once the logo is really there. On a first visit with a slow connection the name comes without waiting for it.
  const go = () => { if (started || !box) return; started = true; began = performance.now(); box.classList.add("is-going"); }, images = [...box.querySelectorAll("img")];
  void Promise.all(images.map(image => image.decode().catch(() => undefined))).then(() => requestAnimationFrame(go)); setTimeout(go, which === "open" ? 1600 : 250);
  box.addEventListener("click", () => { if (performance.now() - began > 500) quiet = 99; });
  timer = window.setInterval(look, 50);
}
function look() {
  if (!box || leaving) return; const gone = performance.now() - began; quiet = quiet >= 99 ? 99 : ready && !holds ? quiet + 1 : 0;
  if (started && gone > LEAST[kind]) box.classList.add("is-waiting");
  if ((started && quiet >= 3 && (quiet >= 99 ? ready && !holds : gone > (still() ? 500 : LEAST[kind]))) || gone > MOST) leave();
}
/** Everything flies towards the person and the page appears through the bell's handle. */
function leave() {
  if (!box) return; leaving = true; clearInterval(timer); const old = box, bell = old.querySelector(".kj-hop")!.getBoundingClientRect(), wide = Math.min(bell.width, innerWidth), x = bell.left + bell.width * .496, y = bell.top + bell.height * .275;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), hole = Math.max(wide * .066, 6);
  old.style.setProperty("--hx", `${x}px`); old.style.setProperty("--hy", `${y}px`); old.style.setProperty("--hole", `${hole}px`); old.style.setProperty("--grow", String(Math.ceil(far / hole * 1.35)));
  root.style.background = ""; old.classList.add("is-leaving"); setTimeout(() => { old.remove(); if (box === old) box = null; }, old.classList.contains("is-still") ? 260 : 660);
}
window.kilojoyCurtain = {
  show: (which, from) => { if (!still() && !renamed()) show(which, from); },
  ready: () => { ready = true; }, hold: () => { holds++; return () => { holds = Math.max(0, holds - 1); }; }, get up() { return !!box; },
};
// Only when it is opened as an app, and only for a real start: not after a refresh, or on the way back from paying or signing in elsewhere.
const start = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined, asApp = document.referrer.startsWith("android-app://") || ["standalone", "minimal-ui", "fullscreen"].some(mode => matchMedia(`(display-mode: ${mode})`).matches);
if (asApp && !renamed() && (start?.type ?? "navigate") === "navigate" && !document.referrer.startsWith("http")) {
  root.style.background = NAVY; for (const part of PARTS) { const link = document.createElement("link"); link.rel = "preload"; link.as = "image"; link.href = `${base}live/${part}.webp`; document.head.appendChild(link); }
  show("open");
}
