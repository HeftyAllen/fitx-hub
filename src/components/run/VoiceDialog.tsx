import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { speakLine } from "@/hooks/useRunner";
import { bestVoice, VOICES } from "@/lib/run/coach";
import type { VoiceSettings } from "@/lib/run/live";

/** Who runs with you. Tapping one plays it, because reading about a voice tells you nothing. */
export default function VoiceDialog({ voice, onChange, onClose }: { voice: VoiceSettings; onChange: (change: Partial<VoiceSettings>) => void; onClose: () => void }) {
  const [list, setList] = useState<SpeechSynthesisVoice[]>([]), able = "speechSynthesis" in window;
  useEffect(() => { if (!able) return; const read = () => setList(window.speechSynthesis.getVoices().filter(item => /^en/i.test(item.lang))); read(); window.speechSynthesis.addEventListener?.("voiceschanged", read); return () => { window.speechSynthesis.removeEventListener?.("voiceschanged", read); window.speechSynthesis.cancel(); }; }, [able]);
  const chosen = bestVoice(list, voice.voice);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="member-shell !min-h-0 max-h-[92vh] max-w-md overflow-y-auto rounded-3xl"><DialogHeader className="text-left"><DialogTitle className="text-xl">Who runs with you?</DialogTitle><DialogDescription>Tells you every kilometre, halfway, the last stretch and what's next. It talks over your music.</DialogDescription></DialogHeader>
    {!able ? <p className="text-[15px]">This browser can't speak. Everything still shows on the screen.</p> : <>
      <div role="radiogroup" aria-label="Coach" className="voice-list">{VOICES.map(item => <button key={item.id} type="button" role="radio" aria-checked={voice.on && voice.style === item.id} onClick={() => { onChange({ on: true, style: item.id }); speakLine(item.sample, { style: item.id, voice: voice.voice }, true); }}><Volume2 size={19} /><span><strong>{item.name}</strong><small>{item.about}</small></span></button>)}
        <button type="button" role="radio" aria-checked={!voice.on} onClick={() => onChange({ on: false })}><span className="voice-off" aria-hidden="true" /><span><strong>Nobody</strong><small>Only the buzz every kilometre</small></span></button></div>
      {voice.on && list.length > 1 && <label className="block space-y-1.5 text-sm font-medium">Voice on this phone<select className="h-12 w-full rounded-xl border border-border bg-secondary px-3 text-base" value={chosen?.name ?? ""} onChange={event => { onChange({ voice: event.target.value }); speakLine("This is me.", { style: voice.style, voice: event.target.value }, true); }}>{list.map(item => <option key={`${item.name}${item.lang}`} value={item.name}>{item.name}</option>)}</select></label>}</>}
    <label className="flex items-center justify-between gap-4 border-t border-border pt-4"><span><strong className="block text-[15px]">Stop the clock when I stop</strong><span className="text-sm text-muted-foreground">For robots, gates and dogs. Counts from your next run.</span></span><Switch checked={voice.auto} onCheckedChange={auto => onChange({ auto })} aria-label="Stop the clock when I stop" /></label>
  </DialogContent></Dialog>;
}
