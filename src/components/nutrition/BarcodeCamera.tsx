import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Flashlight, Loader2, Search } from "lucide-react";
import { validBarcode } from "@/lib/products";

const FORMATS = ["ean_13", "ean_8", "upc_a"];
const problem = (error: any) => error?.name === "NotAllowedError" ? "The camera is blocked. Allow it for this site in your browser settings, or type the number below."
  : error?.name === "NotFoundError" || error?.name === "OverconstrainedError" ? "No camera was found. Type the number under the barcode instead."
  : error?.name === "NotReadableError" ? "Another app is using the camera. Close it and try again." : "The camera could not start. Type the number under the barcode instead.";

/** Finds one barcode with the back camera, or takes it typed. Stops the camera as soon as it has an answer. */
export default function BarcodeCamera({ onCode, busy, autoStart = false }: { onCode: (code: string) => void; busy?: boolean; autoStart?: boolean }) {
  const video = useRef<HTMLVideoElement>(null), stop = useRef<(() => void) | null>(null), found = useRef(onCode);
  const [state, setState] = useState<"off" | "starting" | "on">("off"), [error, setError] = useState(""), [typed, setTyped] = useState(""), [torch, setTorch] = useState<boolean | null>(null);
  found.current = onCode;
  const off = useCallback(() => { stop.current?.(); stop.current = null; setState("off"); setTorch(null); }, []);
  useEffect(() => () => { stop.current?.(); stop.current = null; }, []);

  const start = useCallback(async () => {
    setError(""); setState("starting");
    let live = true, stream: MediaStream | undefined, controls: { stop(): void } | undefined;
    const end = () => { live = false; controls?.stop(); stream?.getTracks().forEach(track => track.stop()); if (video.current) video.current.srcObject = null; };
    stop.current = end;
    const hit = (code: string) => {
      const clean = code.trim();
      // A blurred frame can be read wrongly, so keep looking until the check digit agrees.
      if (!live || !validBarcode(clean)) return;
      navigator.vibrate?.(60); off(); setTyped(clean); found.current(clean);
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NotFoundError" });
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      const view = video.current;
      if (!live || !view) { stream.getTracks().forEach(track => track.stop()); return; }
      view.srcObject = stream; await view.play(); setState("on");
      const track = stream.getVideoTracks()[0]; if ((track.getCapabilities?.() as any)?.torch) setTorch(false);
      const Detector = (window as any).BarcodeDetector, supported: string[] = await Detector?.getSupportedFormats?.().catch(() => []) ?? [];
      if (supported.includes("ean_13")) {
        const detector = new Detector({ formats: FORMATS.filter(format => supported.includes(format)) });
        const look = async () => { if (!live) return; try { for (const code of await detector.detect(view)) hit(code.rawValue); } catch { /* A frame that isn't ready yet. */ } if (live) setTimeout(look, 150); };
        void look();
      } else {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map<any, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]], [DecodeHintType.TRY_HARDER, true]]);
        if (!live) return;
        controls = await new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 }).decodeFromVideoElement(view, result => { if (result) hit(result.getText()); });
        if (!live) controls.stop();
      }
    } catch (failure) { if (live) { end(); stop.current = null; setState("off"); setError(problem(failure)); } }
  }, [off]);
  useEffect(() => { if (autoStart) void start(); }, [autoStart, start]);

  const light = async () => { const next = !torch; try { await (video.current?.srcObject as MediaStream).getVideoTracks()[0].applyConstraints({ advanced: [{ torch: next } as any] }); setTorch(next); } catch { setTorch(null); } };
  const submit = (event: React.FormEvent) => {
    event.preventDefault(); const code = typed.replace(/\D/g, "");
    if (!validBarcode(code)) { setError("That number doesn't look right. Type all the digits printed under the barcode."); return; }
    setError(""); off(); onCode(code);
  };
  return <div className="space-y-3">
    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black sm:aspect-video">
      <video ref={video} muted playsInline aria-label="Camera view" className={`h-full w-full object-cover ${state === "on" ? "" : "invisible"}`} />
      {state === "on" ? <>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-[12%] inset-y-[28%] rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,.45)]" />
        <p className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white">Hold the barcode inside the frame</p>
        {torch !== null && <button type="button" onClick={light} aria-pressed={torch} aria-label="Light" className={`absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full ${torch ? "bg-white text-black" : "bg-black/50 text-white"}`}><Flashlight size={19} /></button>}
      </> : <button type="button" onClick={() => void start()} disabled={state === "starting"} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-white/15">{state === "starting" ? <Loader2 size={26} className="animate-spin" /> : <Camera size={26} />}</span>
        <span className="text-sm font-semibold">{state === "starting" ? "Starting the camera…" : "Tap to scan"}</span></button>}
    </div>
    {state === "on" && <button type="button" className="member-action secondary w-full" onClick={off}>Stop camera</button>}
    <form onSubmit={submit} className="flex gap-2">
      <input value={typed} onChange={event => setTyped(event.target.value)} inputMode="numeric" autoComplete="off" aria-label="Barcode number" placeholder="Or type the number" className="min-w-0 flex-1 rounded-xl border border-border bg-secondary px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/50" />
      <button type="submit" disabled={busy || !typed.trim()} className="member-action">{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}Look up</button>
    </form>
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
  </div>;
}
