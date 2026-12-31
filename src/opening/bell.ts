/** The Kilojoy logo in parts, so it can move. The files are fixed names in public/live because index.html needs them before anything else is loaded. */
export const PARTS = ["bell", "wind", "leaves", "drops"] as const;
export const bellHtml = (base: string) => {
  const part = (name: typeof PARTS[number]) => `<img class="kj-${name}" src="${base}live/${name}.webp" alt="" decoding="sync" draggable="false">`, arm = (side: string) => `<i class="kj-arm is-${side}"><i>${part("wind")}</i></i>`;
  return `<span class="kj-body">${part("bell")}</span>${arm("left")}${arm("right")}<span class="kj-bits">${part("leaves")}${part("drops")}</span>`;
};
/** KILOJOY in the logo's own lettering, the same shapes as BrandName. */
export const nameHtml = () => `<svg viewBox="0 0 595 100"><linearGradient id="kj-joy" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#45E3CB"/><stop offset="1" stop-color="#2F92D6"/></linearGradient><path fill="#fff" fill-rule="evenodd" d="M0 0H27V37L53 0H85L50 48L88 100H55L27 62V100H0ZM98 0H125V100H98ZM135 0H162V76H207V100H135ZM229 0H285L303 18V82L285 100H229L211 82V18ZM244 24L238 30V70L244 76H270L276 70V30L270 24Z"/><path fill="url(#kj-joy)" fill-rule="evenodd" d="M360 0H387V82L369 100H331L313 82V58H340V70L346 76H354L360 70ZM415 0H471L489 18V82L471 100H415L397 82V18ZM430 24L424 30V70L430 76H456L462 70V30L456 24ZM499 0H530L547 34L564 0H595L560.5 62V100H533.5V62Z"/></svg>`;
