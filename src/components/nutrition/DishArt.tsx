import { memo } from "react";
import { ourRecipe } from "@/lib/our-recipes";

/** A drawing of the dish, made from its own ingredients. The same recipe always gets the same picture. */
type Bit = "leaf" | "herb" | "tomato" | "cherry" | "coin" | "sprout" | "bean" | "darkbean" | "pea" | "corn" | "ring" | "egg" | "avo" | "banana" | "berry" | "mushroom" | "meat" | "chicken" | "drum" | "sausage" | "fish" | "prawn" | "pepper" | "greenpepper" | "crumble" | "orange" | "pale" | "purple" | "wedge" | "nut" | "raisin" | "patty" | "roll" | "wrap" | "greenbean" | "marrow" | "biltong" | "ball" | "slice" | "cob" | "apple" | "squash" | "cake";
const BITS: Record<string, Bit> = { spinach: "leaf", morogo: "leaf", lettuce: "leaf", cabbage: "leaf", coriander: "herb", parsley: "herb", spring: "herb", tomato: "tomato", cherrytom: "cherry", carrot: "coin", broccoli: "sprout", cauliflower: "sprout", sugarbeans: "bean", bakedbeans: "bean", butterbeans: "pale", kidneybeans: "darkbean", chickpeas: "nut", peas: "pea", mixedveg: "pea", corn: "corn", mealie: "cob", onion: "ring", redonion: "ring",
  egg: "egg", avocado: "avo", banana: "banana", berries: "berry", mushroom: "mushroom", stewbeef: "meat", shin: "meat", lambstew: "meat", rump: "meat", lambchop: "meat", porkchop: "chicken", mince: "meat", leanmince: "meat", livers: "meat", tripe: "pale", chickenbreast: "chicken", chickenthigh: "chicken", chickenpieces: "drum", drumsticks: "drum", boerewors: "sausage", bacon: "berry", hake: "fish", salmon: "fish", pilchards: "fish", snoek: "fish", tuna: "crumble", prawns: "prawn", redpepper: "pepper", greenpepper: "greenpepper", chilli: "pepper",
  feta: "crumble", butternut: "orange", pumpkin: "orange", sweetpotato: "orange", pawpaw: "orange", mango: "orange", pineapple: "corn", potato: "pale", beetroot: "purple", brinjal: "purple", lemon: "wedge", orange: "wedge", peanuts: "nut", almonds: "nut", raisins: "raisin", roll: "roll", wrap: "wrap", greenbeans: "greenbean", marrow: "marrow", cucumber: "marrow", biltong: "biltong", gemsquash: "squash", apple: "apple" };
/** Drawn big and first, because it is what the dish is about. */
const HERO = new Set<Bit>(["egg", "drum", "chicken", "fish", "sausage", "patty", "roll", "wrap", "avo", "slice", "ball", "squash", "cob", "cake"]);
const TONES: Record<string, [food: string, shade: string, ground: string]> = { cream: ["#ead9b8", "#d9c197", "#31523f"], gold: ["#e3ab45", "#c98a28", "#254a4a"], red: ["#c4492c", "#9f3420", "#2c4a3a"], green: ["#7da052", "#5f8340", "#4a3527"], brown: ["#93592f", "#754221", "#2b4a47"], orange: ["#df7f2c", "#bf6219", "#24483f"], white: ["#f2ece0", "#dcd3c1", "#2d5560"], pink: ["#d9718a", "#bb5270", "#2c4a4a"] };

/** One piece at 0,0, about 20 across. */
function Piece({ bit }: { bit: Bit }) {
  switch (bit) {
    case "leaf": return <><path d="M-15 2C-13-10 2-15 15-7 13 7 0 14-15 2Z" fill="#4d8c3b" /><path d="M-13 2C-4-2 5-5 13-6" stroke="#8fc072" strokeWidth="1.6" fill="none" /></>;
    case "herb": return <><circle cx="-4" r="4" fill="#5fa044" /><circle cx="3" cy="-3" r="4" fill="#6fb350" /><circle cx="2" cy="4" r="3.4" fill="#4d8c3b" /></>;
    case "tomato": return <><circle r="13" fill="#d23f2a" /><circle r="10" fill="#e8654a" />{[0, 90, 180, 270].map(turn => <ellipse key={turn} cx="5" rx="3.6" ry="2.6" fill="#f4b25e" transform={`rotate(${turn})`} />)}</>;
    case "cherry": return <><circle r="8.5" fill="#d23f2a" /><circle cx="-2.6" cy="-2.8" r="2.4" fill="#f2937f" /></>;
    case "coin": return <><circle r="8" fill="#e8812a" /><circle r="4.4" fill="#f2a152" /></>;
    case "sprout": return <><path d="M-3 2h6l1.500 9h-9Z" fill="#a9c97c" /><circle cx="-6" cy="-1" r="6" fill="#4d8c3b" /><circle cx="6" cy="-1" r="6" fill="#57984a" /><circle cy="-6" r="7" fill="#64a653" /></>;
    case "bean": return <path d="M-8 0C-9-7 9-7 8 0 8 6 3 5 0 3-3 5-8 6-8 0Z" fill="#b0683f" stroke="#8d4c2a" />;
    case "darkbean": return <path d="M-8 0C-9-7 9-7 8 0 8 6 3 5 0 3-3 5-8 6-8 0Z" fill="#7c2430" stroke="#5b1721" />;
    case "pea": return <><circle cx="-5" cy="-1" r="4.200" fill="#74a93f" /><circle cx="4" cy="-4" r="4.200" fill="#86ba4c" /><rect x="0" y="2" width="7" height="7" rx="1.500" fill="#e8812a" /></>;
    case "corn": return <><rect x="-7" y="-5" width="7" height="8" rx="2.500" fill="#f3c53c" /><rect x="1" y="-3" width="7" height="8" rx="2.500" fill="#f7d566" /></>;
    case "ring": return <circle r="8.500" fill="none" stroke="#b77aa0" strokeWidth="2.600" />;
    case "egg": return <><path d="M-24-3C-26-19-6-26 8-22 25-18 27-2 21 11 14 24-9 25-18 16-24 11-23 5-24-3Z" fill="#fbf8f0" /><circle cx="1" cy="-1" r="10" fill="#f4b02f" /><circle cx="-2" cy="-4" r="3" fill="#fbd377" /></>;
    case "avo": return <><path d="M-24 9C-20-15 14-21 25-3 14-7-6-2-13 13Z" fill="#a9c95c" /><path d="M-24 9C-20-15 14-21 25-3" fill="none" stroke="#3f6a2c" strokeWidth="3" /></>;
    case "banana": return <><circle r="9" fill="#f6e3a1" stroke="#e2c065" strokeWidth="1.600" /><circle r="2.600" fill="#c9a24c" /></>;
    case "berry": return <><path d="M0 11C-11 3-11-8 0-8S11 3 0 11Z" fill="#d23348" /><path d="M-6-7 0-11 6-7 0-5Z" fill="#5fa044" /><g fill="#f7c3a5"><circle cx="-3" r="1" /><circle cx="3" cy="2" r="1" /><circle cx="0" cy="5" r="1" /></g></>;
    case "mushroom": return <><path d="M-10 0C-10-12 10-12 10 0Z" fill="#d9c0a0" /><rect x="-3.500" y="0" width="7" height="8" rx="2" fill="#efe1cb" /></>;
    case "meat": return <><path d="M-13-4C-9-13 9-12 13-3 15 7 5 12-5 11-14 9-16 3-13-4Z" fill="#6f3b22" /><path d="M-8-4C-3-8 5-7 8-4" stroke="#9c6040" strokeWidth="2.400" fill="none" strokeLinecap="round" /></>;
    case "chicken": return <><path d="M-24-6C-16-18 12-19 23-6 28 6 14 17-4 16-20 15-29 5-24-6Z" fill="#d6964c" /><g stroke="#8b4f1f" strokeWidth="3" strokeLinecap="round"><path d="M-14-9-7 10M-1-13 6 12M12-11 17 6" /></g></>;
    case "drum": return <><path d="M12 5 27 15" stroke="#f3e7cf" strokeWidth="7" strokeLinecap="round" /><path d="M-22-8C-14-22 8-18 14-3 18 9 10 14 0 13-16 12-28 2-22-8Z" fill="#b96a29" /><path d="M-15-8C-9-14 0-13 5-8" stroke="#dc9850" strokeWidth="3" fill="none" strokeLinecap="round" /></>;
    case "sausage": return <><path d="M-28 6C-20-14 16-18 28 3" stroke="#7a3a22" strokeWidth="13" fill="none" strokeLinecap="round" /><path d="M-22 1C-14-11 12-14 22-1" stroke="#a65a37" strokeWidth="3" fill="none" strokeLinecap="round" /></>;
    case "fish": return <><path d="M-30 2C-20-15 14-15 30-2 18 14-16 16-30 2Z" fill="#e9b48a" /><g stroke="#f7dcc3" strokeWidth="2.400" fill="none"><path d="M-14-7C-9 0-9 4-13 9M-1-10C4-1 4 4 0 10M12-8C16-2 16 2 13 7" /></g></>;
    case "prawn": return <path d="M9-7C-3-14-14-5-10 5-7 12 3 12 7 7 1 9-3 5-2 1-1-4 5-4 9-1Z" fill="#ee8a62" stroke="#cf6340" strokeWidth="1.200" />;
    case "pepper": return <path d="M-11 4C-8-9 7-10 12 0" stroke="#d6352b" strokeWidth="5" fill="none" strokeLinecap="round" />;
    case "greenpepper": return <path d="M-11 4C-8-9 7-10 12 0" stroke="#5b9a3c" strokeWidth="5" fill="none" strokeLinecap="round" />;
    case "crumble": return <g fill="#fbf7ee"><rect x="-8" y="-5" width="8" height="7" rx="2" transform="rotate(12)" /><rect x="2" y="-2" width="7" height="7" rx="2" transform="rotate(-20)" /><rect x="-3" y="4" width="6" height="5" rx="2" /></g>;
    case "orange": return <><rect x="-9" y="-9" width="18" height="18" rx="4" fill="#e78a2d" /><path d="M-5-5H5" stroke="#f6b268" strokeWidth="2.400" strokeLinecap="round" /></>;
    case "pale": return <><rect x="-9" y="-8" width="18" height="16" rx="5" fill="#f0dca0" /><path d="M-4-4H4" stroke="#fbf0cc" strokeWidth="2.400" strokeLinecap="round" /></>;
    case "purple": return <><rect x="-9" y="-8" width="18" height="16" rx="5" fill="#8c2350" /><path d="M-4-4H4" stroke="#bd5a86" strokeWidth="2.400" strokeLinecap="round" /></>;
    case "wedge": return <><path d="M-15 2A15 15 0 0 1 15 2Z" fill="#f2c02f" transform="rotate(12)" /><path d="M-11.500 1A11.500 11.500 0 0 1 11.500 1Z" fill="#fbe48d" transform="rotate(12)" /></>;
    case "nut": return <circle r="5.400" fill="#d5a55c" stroke="#b18138" />;
    case "raisin": return <ellipse rx="5" ry="3.800" fill="#4a2a2f" />;
    case "patty": return <><circle r="24" fill="#6f3b22" /><circle r="17" fill="none" stroke="#90583a" strokeWidth="2.400" strokeDasharray="6 7" /></>;
    case "cake": return <><circle r="24" fill="#c07c2c" /><circle cx="-2" cy="-2" r="20" fill="#dba04a" /><path d="M-11-6C-5-13 6-13 11-7M-9 7C-2 12 6 11 10 6" stroke="#b8742a" strokeWidth="2.400" fill="none" strokeLinecap="round" /></>;
    case "roll": return <><circle r="31" fill="#c98236" /><circle cx="-4" cy="-5" r="24" fill="#dd9c4d" /><g fill="#f8e6bd"><ellipse cx="-10" cy="-10" rx="2.600" ry="1.700" /><ellipse cx="3" cy="-14" rx="2.600" ry="1.700" /><ellipse cx="6" cy="1" rx="2.600" ry="1.700" /><ellipse cx="-9" cy="5" rx="2.600" ry="1.700" /></g></>;
    case "wrap": return <><rect x="-40" y="-16" width="80" height="32" rx="15" fill="#ecd5a5" /><path d="M-24-15C-14-2-14 5-22 15M8-16C16-3 16 5 10 16" stroke="#cda864" strokeWidth="2.400" fill="none" /><ellipse cx="33" rx="7" ry="13" fill="#6b9a45" /><circle cx="33" cy="2" r="4" fill="#d23f2a" /></>;
    case "greenbean": return <path d="M-15 4C-6-5 6-6 15 0" stroke="#5b9a3c" strokeWidth="5" fill="none" strokeLinecap="round" />;
    case "marrow": return <><circle r="9.500" fill="#4d8c3b" /><circle r="7" fill="#dbe8ae" /><circle r="2" fill="#bfd382" /></>;
    case "biltong": return <><path d="M-17-5C-7-11 9-10 17-3L14 6C4 1-8 2-16 6Z" fill="#54241c" /><path d="M-10-3C-3-6 5-6 11-2" stroke="#8b4336" strokeWidth="2" fill="none" /></>;
    case "ball": return <><circle r="17" fill="#8a5a33" /><circle cx="-5" cy="-6" r="5" fill="#ad7a4c" /><circle cx="6" cy="4" r="2" fill="#f0dca0" /><circle cx="-3" cy="7" r="2" fill="#4a2a2f" /></>;
    case "slice": return <><path d="M-26 17V-6C-34-22 34-22 26-6V17Z" fill="#b7762f" /><path d="M-21 13V-4C-27-16 27-16 21-4V13Z" fill="#e9c181" /><circle cx="-8" cy="0" r="2" fill="#a06a2b" /><circle cx="7" cy="-3" r="2" fill="#a06a2b" /><circle cx="3" cy="7" r="2" fill="#a06a2b" /></>;
    case "cob": return <><rect x="-27" y="-10" width="54" height="20" rx="10" fill="#f3c53c" /><g stroke="#d9a51f" strokeWidth="1.600"><path d="M-17-9V9M-8-10V10M1-10V10M10-10V10M19-8V8M-26 0H26" /></g></>;
    case "apple": return <><path d="M-12 5A12 12 0 0 1 12 5C6 9-6 9-12 5Z" fill="#f7efd3" /><path d="M-12 5A12 12 0 0 1 12 5" fill="none" stroke="#c43a35" strokeWidth="3" /></>;
    case "squash": return <><circle r="30" fill="#3f6b35" /><circle r="24" fill="#f0b24a" /><circle r="16" fill="#7a4526" /></>;
  }
}
const seeded = (text: string) => { let state = 7; for (const letter of text) state = Math.imul(state ^ letter.charCodeAt(0), 2654435761) >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; };

const pieces = (bits: Bit[]) => bits.map(bit => HERO.has(bit) ? bit === "roll" || bit === "wrap" || bit === "squash" ? 40 : 31 : bit === "meat" || bit === "tomato" || bit === "leaf" ? 17 : 13);
function place(id: string, bits: Bit[], reach: number, wide = 1, scale = 1.32) {
  const random = seeded(id), sizes = pieces(bits).map(size => size * scale), done: { bit: Bit; x: number; y: number; r: number; turn: number }[] = [];
  bits.forEach((bit, i) => { for (let tries = 0; tries < 90; tries++) { const angle = random() * 6.283, far = Math.sqrt(random()) * Math.max(6, reach - sizes[i] * .8), x = Math.cos(angle) * far * wide, y = Math.sin(angle) * far; const turn = Math.round(random() * 360);
    if (done.every(other => Math.hypot(other.x - x, other.y - y) > (other.r + sizes[i]) * (tries > 50 ? .74 : .9))) { done.push({ bit, x, y, r: sizes[i], turn }); return; } } });
  return done;
}
function bitsFor(id: string): Bit[] {
  const recipe = ourRecipe(id); if (!recipe) return [];
  if (/bread$/.test(id)) return ["slice", "slice", ...(/banana/.test(id) ? ["banana", "banana", "banana"] as Bit[] : ["corn", "corn", "corn"] as Bit[])];
  if (/balls$/.test(id)) return ["ball", "ball", "ball", "ball", "ball", "nut", "raisin", "nut"];
  const found = [...new Set(recipe.ingredients.map(item => BITS[item.k]).filter(Boolean))], formed = /burger|frikkadel|kota|fish-cakes|potato-cakes|flapjack|vetkoek/.test(id), round: Bit = /cakes|flapjack/.test(id) ? "cake" : /vetkoek/.test(id) ? "roll" : "patty", pot = recipe.dish === "pot" || recipe.dish === "bowl";
  const kinds = formed ? found.filter(bit => !(bit === "egg" && !/kota/.test(id)) && bit !== "meat" && bit !== "fish") : found.filter(bit => !(bit === "egg" && /curry|bobotie|bake$|tart|soup/.test(id)) && !(bit === "roll" && pot));
  const hero = [...(formed && !/chicken/.test(id) ? [round, ...(/burger|kota/.test(id) ? [] : [round, round])] : []), ...kinds.filter(bit => HERO.has(bit))].slice(0, 3), small = kinds.filter(bit => !HERO.has(bit)).slice(0, 5);
  const heroes = hero.length === 1 && !["roll", "wrap"].includes(hero[0]) ? [hero[0], hero[0]] : hero;
  heroes.sort((a, b) => Number(b === "roll" || b === "wrap") - Number(a === "roll" || a === "wrap"));
  return [...heroes, ...Array.from({ length: heroes.length ? 9 : 14 }, (_, i) => small[i % Math.max(1, small.length)]).filter(Boolean)];
}
function Picture({ id }: { id: string }) {
  const recipe = ourRecipe(id), [food, shade, ground] = TONES[recipe?.tone ?? "gold"] ?? TONES.gold, dish = recipe?.dish ?? "bowl", bits = bitsFor(id), random = seeded(`${id}#`), grain = Array.from({ length: 26 }, () => { const a = random() * 6.283, r = Math.sqrt(random()) * 84; return [Math.cos(a) * r, Math.sin(a) * r, random() * 180]; });
  const show = (list: ReturnType<typeof place>) => list.map((item, i) => <g key={i} transform={`translate(${item.x.toFixed(1)} ${item.y.toFixed(1)}) rotate(${item.bit === "egg" || item.bit === "slice" || item.bit === "wrap" ? item.turn % 40 - 20 : item.turn}) scale(1.32)`}><Piece bit={item.bit} /></g>);
  return <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className="block h-full w-full">
    <rect width="400" height="300" fill={ground} /><circle cx="318" cy="38" r="150" fill="#fff" opacity=".045" /><circle cx="70" cy="278" r="120" fill="#000" opacity=".09" />
    {dish === "glass" ? <g transform="translate(200 152)">
      <ellipse cy="112" rx="70" ry="10" fill="#000" opacity=".22" /><path d="M-62-96H62L48 104C47 110 40 112 36 112H-36C-40 112-47 110-48 104Z" fill="#fff" opacity=".16" />
      <path d="M-56-58H56L45 100C44 104 40 106 36 106H-36C-40 106-44 104-45 100Z" fill={food} /><path d="M-51 12C-30 2-12 22 8 12 26 4 40 16 51 10L45 100C44 104 40 106 36 106H-36C-40 106-44 104-45 100Z" fill={shade} /><ellipse cy="-58" rx="56" ry="13" fill={food} /><ellipse cy="-58" rx="56" ry="13" fill="#fff" opacity=".25" />
      <g transform="translate(0 -64) scale(.95 .72)">{show(place(id, bits.filter(bit => bit !== "egg").slice(0, 9), 48))}</g><path d="M-52-84-40 84" stroke="#fff" strokeWidth="5" opacity=".3" strokeLinecap="round" /></g>
      : <g transform="translate(200 150)">
        {dish === "board" ? <><rect x="-146" y="-92" width="292" height="196" rx="26" fill="#000" opacity=".2" /><rect x="-146" y="-98" width="292" height="196" rx="26" fill="#a9713c" /><g stroke="#8f5c2d" strokeWidth="2.400" fill="none" opacity=".7"><path d="M-130-52C-60-62 40-44 130-56M-130-6C-40 6 60-14 130-2M-130 46C-70 36 50 56 130 44" /></g><circle cx="122" cy="-74" r="8" fill={ground} /></>
          : <><ellipse cx="4" cy="10" rx="126" ry="122" fill="#000" opacity=".22" />
            {dish === "pot" ? <><rect x="-150" y="-17" width="300" height="34" rx="17" fill="#22272a" /><circle r="122" fill="#2d3438" /><circle r="108" fill="#1c2124" /></> : dish === "plate" ? <><circle r="124" fill="#f4efe6" /><circle r="124" fill="none" stroke="#dcd4c4" strokeWidth="3" /><circle r="98" fill="#fffdf8" /></> : <><circle r="120" fill="#ece4d5" /><circle r="108" fill="#cfc4b0" /><circle r="102" fill="#e2d8c6" /></>}
            <path d={dish === "plate" ? "M-78-18C-74-62-22-84 24-76 70-68 90-26 82 18 72 62 24 84-24 76-66 68-84 28-78-18Z" : "M-96-6C-98-60-46-98 4-97 58-96 99-52 97 2 95 58 50 98-4 97-56 95-94 52-96-6Z"} fill={food} />
            <path d="M-62 22C-30 48 26 52 62 14M-52-36C-18-62 32-56 56-30" stroke={shade} strokeWidth="9" fill="none" strokeLinecap="round" opacity=".6" /><g stroke={shade} strokeWidth="2.600" strokeLinecap="round" opacity=".75">{grain.map(([x, y, turn], i) => <path key={i} d="M-3 0H3" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(0)})`} />)}</g></>}
        {show(place(id, bits, dish === "board" ? 90 : dish === "plate" ? 82 : 88, dish === "board" ? 1.5 : 1))}</g>}
  </svg>;
}
const DishArt = memo(Picture);
export default DishArt;
