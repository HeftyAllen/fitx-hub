// Turns recipes.txt and ingredients.txt into src/lib/our-recipes.json. Run: node scripts/foods/build-recipes.mjs [--show]
// Diets and allergens come from what each ingredient is, so nobody has to remember to tag a recipe.
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url), read = name => readFileSync(new URL(name, here), "utf8"), from = process.argv.indexOf("--from"), show = process.argv.includes("--show");
const usda = from > 0 ? JSON.parse(readFileSync(process.argv[from + 1], "utf8")).filter(row => row.source === "usda_sr_legacy").map(row => [row.name, [row.kcal_per_100g, row.protein_g, row.carbs_g, row.fat_g, row.fiber_g].map(value => value ?? 0)]) : JSON.parse(read("usda-ingredients.json"));
const local = new Map(JSON.parse(read("../../src/lib/local-foods.json")).map(row => [row[0], row[2]])), used = new Map(), problems = [];
const values = text => {
  if (text === "-") return [0, 0, 0, 0, 0];
  if (text.startsWith("@")) { const own = local.get(text.slice(1)); if (!own) problems.push(`Unknown ${text}`); return own ?? [0, 0, 0, 0, 0]; }
  const [name, kcal] = text.replace(/^~/, "").split("#"), fits = usda.filter(([full]) => full.startsWith(name)), exact = fits.filter(([full]) => full === name);
  const row = (exact.length ? exact : fits.sort((a, b) => a[0].length - b[0].length)).find(([, all]) => !kcal || all[0] === Number(kcal)); if (!row) { problems.push(`No USDA entry for ${text}`); return [0, 0, 0, 0, 0]; }
  used.set(`${row[0]}#${row[1][0]}`, row); return row[1];
};
const lines = text => text.split("\n").map(line => line.trim()).filter(line => line && !/^#( |$)/.test(line) && !/^# /.test(line));
const things = new Map(lines(read("ingredients.txt")).filter(line => !line.startsWith("[")).map(line => {
  const [key, name, aisle, what, source, measure, shop] = line.split("|").map(part => part.trim()), [unit, size, ...many] = measure.split(" ");
  return [key, { key, name, aisle, what: what.split(/\s+/).filter(Boolean), per100: values(source), unit, size: Number(size) || 1, many: many.join(" "), shop: shop || name.split(",")[0] }];
}));
const ALLERGENS = { g: "gluten", d: "milk", e: "egg", p: "peanuts", n: "tree nuts", y: "soya", t: "sesame", w: "mustard", f: "fish", s: "shellfish" };
const FRACTION = { .25: "¼", .5: "½", .75: "¾" }, spoon = n => { const whole = Math.floor(n), part = Math.round((n - whole) * 4) / 4; return `${whole || ""}${FRACTION[part] ?? ""}` || "1"; };
const written = (thing, amount) => {
  if (thing.unit === "g") return `${amount} g ${thing.name}`;
  if (thing.unit === "each") return amount === .5 ? `half ${/^[aeiou]/.test(thing.name) ? "an" : "a"} ${thing.name}` : amount === .25 ? `a quarter of ${/^[aeiou]/.test(thing.name) ? "an" : "a"} ${thing.name}` : `${amount} ${amount === 1 ? thing.name : thing.many}`;
  if (amount <= 1) return `a pinch of ${thing.name}`;
  if (amount % 15 === 0 && amount <= 60) return `${amount / 15} ${amount === 15 ? "tablespoon" : "tablespoons"} ${thing.name}`;
  if (amount < 15) return `${spoon(amount / 5)} ${amount > 5 ? "teaspoons" : "teaspoon"} ${thing.name}`;
  return `${amount} ml ${thing.name}`;
};
const round = n => Math.round(n * 10) / 10, TYPES = new Set(["breakfast", "main course", "salad", "side dish", "soup", "snack", "dessert"]), blocks = lines(read("recipes.txt")), recipes = [];
for (let i = 0; i < blocks.length; i += 3) {
  const [title, also, type, cuisine, minutes, serves, art] = blocks[i].replace(/^## /, "").split("|").map(part => part.trim()), servings = Number(serves), bad = text => problems.push(`${title}: ${text}`);
  if (!blocks[i].startsWith("## ") || !art) { bad("heading not understood"); break; }
  if (!TYPES.has(type)) bad(`kind "${type}"`);
  const total = [0, 0, 0, 0, 0], what = new Set(); let weight = 0;
  const ingredients = blocks[i + 1].split(";").map(part => {
    const match = part.trim().match(/^(\w+) ([\d.]+)(?:, (.+))?$/), thing = match && things.get(match[1]); if (!thing) { bad(`ingredient "${part.trim()}"`); return null; }
    const amount = Number(match[2]), grams = amount * thing.size; weight += grams; thing.per100.forEach((value, at) => { total[at] += value * grams / 100; }); thing.what.forEach(item => what.add(item));
    return { k: thing.key, t: written(thing, amount) + (match[3] ? `, ${match[3]}` : ""), n: thing.shop, a: amount, u: thing.unit === "each" ? "" : thing.unit, c: thing.aisle, g: Math.round(grams) };
  }).filter(Boolean);
  const steps = blocks[i + 2].split(" / ").map(step => step.trim()), [kcal, protein, carbs, fat, fibre] = total.map(value => value / servings), none = letters => ![...letters].some(letter => what.has(letter));
  const diets = [none("mfs") && "vegetarian", none("mfsdeo") && "vegan", none("m") && "pescetarian", none("g") && "gluten free", none("d") && "dairy free", carbs - fibre <= 12 && fat * 9 >= kcal * .5 && "ketogenic", none("grbduypz") && "paleo", none("grbduyp") && "whole30", none("grbuyp") && "primal"].filter(Boolean);
  for (const word of ["vegan", "vegetarian", "paleo", "keto"]) if (new RegExp(`\\b${word}`).test(also) && !diets.some(diet => diet.startsWith(word))) bad(`is called ${word} but is not`);
  if (/low carb/.test(also) && carbs - fibre > 20) bad(`is called low carb with ${round(carbs - fibre)} g`);
  if (/^high protein|^High-protein|protein/i.test(`${title} ${also}`) && protein < 15) bad(`is called high protein with ${round(protein)} g`);
  if (kcal < 40 || kcal > 850) bad(`${Math.round(kcal)} kcal a serving`);
  if (type === "main course" && (kcal < 260 || weight / servings < 165)) bad(`small for a main: ${Math.round(kcal)} kcal, ${Math.round(weight / servings)} g`);
  if (steps.length < 2 || steps.some(step => !/[.)]$/.test(step))) bad("a step has no full stop");
  const told = steps.join(" ").toLowerCase(), skip = /^(salt|pepper|oil|oliveoil|butter)$/;
  for (const item of ingredients) { const words = `${things.get(item.k).name} ${item.n}`.toLowerCase().split(/[^a-z]+/).filter(word => word.length > 2).map(word => word.replace(/(ies|es|s|y)$/, "")); const general = things.get(item.k).aisle === "produce" ? /vegetable|smoothie|blender/ : /everything/, other = { hake: /fish/, rump: /beef|steak/, brownbread: /toast/, potato: /mash|chips/, crumbs: /crumbs/ }[item.k];
    if (!skip.test(item.k) && !words.some(word => told.includes(word)) && !general.test(told) && !/everything/.test(told) && !other?.test(told)) bad(`the method never uses ${item.n}`); }
  const [dish, tone] = art.split(" "), id = `fitx-${title.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  recipes.push({ id, title, also, type, cuisine, minutes: Number(minutes), servings, dish, tone, per: [Math.round(kcal), round(protein), round(carbs), round(fat), round(fibre)], diets, contains: Object.entries(ALLERGENS).filter(([letter]) => what.has(letter)).map(([, name]) => name), ingredients, steps });
  if (show) console.log(`${String(Math.round(kcal)).padStart(4)} kcal ${String(Math.round(protein)).padStart(3)}P ${String(Math.round(carbs)).padStart(3)}C ${String(Math.round(fat)).padStart(3)}F ${String(Math.round(weight / servings)).padStart(4)}g  ${title}  [${diets.join(", ")}] {${recipes.at(-1).contains.join(", ")}}`);
}
if (new Set(recipes.map(recipe => recipe.id)).size !== recipes.length) problems.push("Two recipes have the same name");
if (problems.length) { console.error([...new Set(problems)].join("\n")); if (!show) process.exit(1); }
writeFileSync(new URL("../../src/lib/our-recipes.json", here), `[\n${recipes.map(recipe => JSON.stringify(recipe)).join(",\n")}\n]\n`);
if (from > 0) writeFileSync(new URL("usda-ingredients.json", here), `[\n${[...used.values()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(row => JSON.stringify(row)).join(",\n")}\n]\n`);
// The same ingredients, for coaches writing recipes of their own: name, what 100 g holds, how it is measured, and what is in it.
const upper = text => text[0].toUpperCase() + text.slice(1), animal = what => what.includes("m") ? "meat" : what.includes("o") ? "honey" : "";
writeFileSync(new URL("../../src/lib/raw-foods.json", here), `[\n${[...things.values()].map(thing => JSON.stringify([upper(thing.name), thing.per100.map((value, i) => i ? round(value) : Math.round(value)), thing.unit, thing.size, thing.many, thing.aisle, Object.entries(ALLERGENS).filter(([letter]) => thing.what.includes(letter)).map(([, name]) => name), animal(thing.what)])).join(",\n")}\n]\n`);
console.log(`${recipes.length} recipes`);
