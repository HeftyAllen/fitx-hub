import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { wordsOf } from "@/lib/match";
import "./suggest.css";

export interface Suggestion { id: string; label: string; note?: string; end?: string; icon?: ReactNode; pick: () => void }
/** What was typed is quiet and what it would add is bold, so the eye lands on the difference. */
function Label({ text, typed }: { text: string; typed: string[] }) {
  return <>{text.split(/(\s+)/).map((word, i) => { const own = wordsOf(word)[0] ?? "", part = own ? typed.filter(item => own.startsWith(item)).sort((a, b) => b.length - a.length)[0] : undefined;
    return part && word.toLowerCase().startsWith(part) ? <span key={i}><span className="is-typed">{word.slice(0, part.length)}</span>{word.slice(part.length)}</span> : <span key={i}>{word}</span>; })}</>;
}
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "list"> & { value: string; onChange: (text: string) => void; options: Suggestion[]; label: string; typed?: string; inputRef?: Ref<HTMLInputElement>; /** Pushes what follows down instead of covering it, for small boxes that would cut the list off. */ inline?: boolean };

/** A text box that finishes what you type. Arrows and Enter pick, Escape closes. The list hangs from the nearest positioned box around it. */
export default function SuggestInput({ value, onChange, options, label, typed = value, inline, inputRef, onFocus, onBlur, onKeyDown, ...input }: Props) {
  const id = useId(), [open, setOpen] = useState(false), [at, setAt] = useState(-1), show = open && options.length > 0, chosen = show ? options[at] : undefined;
  // An inline list pushes the form down. If it closed as soon as the box is left, the button being pressed would jump away and the press would miss.
  const pressed = useRef(false);
  useEffect(() => { if (!inline) return; const down = () => { pressed.current = true; }, up = () => { pressed.current = false; }, stop = new AbortController(), on = { capture: true, signal: stop.signal };
    window.addEventListener("pointerdown", down, on); window.addEventListener("pointerup", up, on); window.addEventListener("pointercancel", up, on); return () => stop.abort(); }, [inline]);
  const leave = () => { const close = () => { setOpen(false); setAt(-1); }; if (!inline) close(); else if (pressed.current) window.addEventListener("pointerup", () => setTimeout(close, 0), { once: true }); else setTimeout(close, 60); };
  const choose = (option: Suggestion) => { setOpen(false); setAt(-1); option.pick(); };
  return <>
    <input {...input} ref={inputRef} value={value} aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls={show ? id : undefined} aria-activedescendant={chosen ? `${id}-${at}` : undefined} autoComplete="off" autoCorrect="off" spellCheck={false}
      onChange={event => { onChange(event.target.value); setOpen(true); setAt(-1); }} onFocus={event => { onFocus?.(event); }} onBlur={event => { onBlur?.(event); leave(); }}
      onKeyDown={event => {
        if (event.key === "ArrowDown" && options.length) { event.preventDefault(); setOpen(true); setAt(show ? (at + 1) % options.length : 0); }
        else if (event.key === "ArrowUp" && show) { event.preventDefault(); setAt(at <= 0 ? options.length - 1 : at - 1); }
        else if (event.key === "Escape" && show) { event.preventDefault(); event.stopPropagation(); setOpen(false); setAt(-1); }
        else if (event.key === "Enter") { if (chosen) { event.preventDefault(); choose(chosen); } else setOpen(false); }
        onKeyDown?.(event);
      }} />
    {show && <ul id={id} role="listbox" aria-label={`Suggestions for ${label.toLowerCase()}`} className={`suggest-list ${inline ? "is-inline" : ""}`}>{options.map((option, i) => <li key={option.id} id={`${id}-${i}`} role="option" aria-selected={i === at}
      onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
      {option.icon && <span aria-hidden="true" className="suggest-icon">{option.icon}</span>}<span className="suggest-text"><strong><Label text={option.label} typed={wordsOf(typed)} /></strong>{option.note && <small>{option.note}</small>}</span>{option.end && <span className="suggest-end">{option.end}</span>}</li>)}</ul>}
  </>;
}
