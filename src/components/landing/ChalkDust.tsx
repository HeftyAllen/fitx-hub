import { useEffect, useRef } from "react";

interface Speck { x: number; y: number; r: number; vx: number; vy: number; life: number; age: number }

/** Lifting chalk hanging in the gym light. Stops drawing when it is off screen or the tab is hidden. */
export default function ChalkDust({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let width = 0, height = 0, frame = 0, visible = false;
    const spawn = (age = 0): Speck => ({
      x: Math.random() * width, y: height * (.35 + Math.random() * .7), r: .4 + Math.random() ** 3 * 2.2,
      vx: (Math.random() - .5) * .22, vy: -.12 - Math.random() * .4, life: 260 + Math.random() * 420, age,
    });
    let specks: Speck[] = [];
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth; height = canvas.clientHeight;
      canvas.width = width * ratio; canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      specks = Array.from({ length: Math.min(90, Math.round(width / 14)) }, () => spawn(Math.random() * 300));
    };
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      specks.forEach((speck, index) => {
        speck.age += 1; speck.x += speck.vx + Math.sin(speck.age / 70) * .12; speck.y += speck.vy;
        if (speck.age > speck.life) { specks[index] = spawn(); return; }
        ctx.globalAlpha = Math.sin((speck.age / speck.life) * Math.PI) * .55;
        ctx.beginPath(); ctx.arc(speck.x, speck.y, speck.r, 0, Math.PI * 2); ctx.fill();
      });
      frame = visible && !document.hidden ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => { ctx.fillStyle = "#dfeaff"; if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    const sizes = new ResizeObserver(() => { resize(); wake(); });
    sizes.observe(canvas); observer.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); sizes.disconnect(); document.removeEventListener("visibilitychange", wake); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
