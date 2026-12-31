/** The Kilojoy logo in parts, so it can move. The files are fixed names in public/live because index.html needs them before anything else is loaded. */
export const PARTS = ["bell", "mouth", "wind", "leaves", "drops"] as const;
export const bellHtml = (base: string) => {
  const part = (name: typeof PARTS[number]) => `<img class="kj-${name}" src="${base}live/${name}.webp" alt="" decoding="sync" draggable="false">`, orbit = (side: string) => `<i class="kj-orbit is-${side}"><i></i></i>`;
  return `<i class="kj-glow"></i>${orbit("back")}<span class="kj-hop"><span class="kj-spin"><span class="kj-body">${part("bell")}${part("mouth")}</span></span></span>${orbit("front")}${part("wind")}${part("leaves")}${part("drops")}`;
};
/** KILOJOY, one drawing per letter. Taken from the logo's lettering: where each starts, how wide it is, and its shape. */
export const LETTERS: [number, number, string][] = [
  [0, 88, "M0 0H27V37L53 0H85L50 48L88 100H55L27 62V100H0Z"], [98, 27, "M98 0H125V100H98Z"], [135, 72, "M135 0H162V76H207V100H135Z"],
  [211, 92, "M229 0H285L303 18V82L285 100H229L211 82V18ZM244 24L238 30V70L244 76H270L276 70V30L270 24Z"],
  [313, 74, "M360 0H387V82L369 100H331L313 82V58H340V70L346 76H354L360 70Z"], [397, 92, "M415 0H471L489 18V82L471 100H415L397 82V18ZM430 24L424 30V70L430 76H456L462 70V30L456 24Z"], [499, 96, "M499 0H530L547 34L564 0H595L560.5 62V100H533.5V62Z"],
];
export const nameHtml = () => `<svg width="0" height="0" style="position:absolute"><linearGradient id="kj-joy" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#45E3CB"/><stop offset="1" stop-color="#2F92D6"/></linearGradient></svg>${LETTERS.map(([x, w, d], i) => `<svg class="kj-letter" viewBox="${x} 0 ${w} 100" style="--i:${i};left:${x / 100}em;width:${w / 100}em"><path fill-rule="evenodd" fill="${i > 3 ? "url(#kj-joy)" : "#fff"}" d="${d}"/></svg>`).join("")}`;
