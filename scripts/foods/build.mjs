// Turns foods.txt into src/lib/local-foods.json. Run: node scripts/foods/build.mjs
// usda.json holds the USDA SR Legacy entries that foods.txt uses (public domain, read from tempo-food-db by TempoLife, CC BY 4.0), each as [kcal, protein, carbs, fat, fibre] per 100 g.
// To add a food that needs a new entry, pass the full list once: node scripts/foods/build.mjs --from <file.json>
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url), out = new URL("../../src/lib/local-foods.json", here), full = process.argv[process.argv.indexOf("--from") + 1];
const rows = process.argv.includes("--from")
  ? JSON.parse(readFileSync(full, "utf8")).filter(row => row.source === "usda_sr_legacy").map(row => [row.name, [row.kcal_per_100g, row.protein_g, row.carbs_g, row.fat_g, row.fiber_g].map(value => value ?? 0)])
  : JSON.parse(readFileSync(new URL("usda.json", here), "utf8"));
const used = new Map(), problems = [], show = process.argv.includes("--show");
function usda(text) {
  const [name, kcal] = text.split("#"), fits = rows.filter(([full]) => full.startsWith(name)), exact = fits.filter(([full]) => full === name);
  const row = (exact.length ? exact : fits.sort((a, b) => a[0].length - b[0].length)).find(([, values]) => !kcal || values[0] === Number(kcal));
  if (!row) { problems.push(`No USDA entry for: ${text}`); return [0, 0, 0, 0, 0]; }
  used.set(`${row[0]}#${row[1][0]}`, row); return row[1];
}
const lines = readFileSync(new URL("foods.txt", here), "utf8").split("\n").filter(line => line.trim() && !line.startsWith("#"));
let ml = false;
const list = lines.flatMap(line => {
  if (line.startsWith("[")) { ml = /, ml\]$/.test(line.trim()); return []; }
  const [name, also, from, sizes] = line.split("|").map(part => part.trim()), like = from.startsWith("~"); return [{ name: name.replace(/^\*/, ""), top: name.startsWith("*"), also, from: from.replace(/^~/, ""), sizes, like, ml }];
});
const byName = new Map(list.map(food => [food.name, food])), done = new Map();
function per100(food) {
  if (done.has(food.name)) return done.get(food.name);
  const recipe = food.from.match(/^(\d+ .+) = (\d+)$/); let values;
  if (!recipe) values = usda(food.from);
  else {
    values = [0, 0, 0, 0, 0];
    for (const part of recipe[1].split(" + ")) {
      const [, grams, what] = part.match(/^(\d+) (.+)$/) ?? []; if (!grams) { problems.push(`Can't read "${part}" in ${food.name}`); continue; }
      const own = what.startsWith("@") ? byName.get(what.slice(1)) : null; if (what.startsWith("@") && !own) problems.push(`Unknown ${what} in ${food.name}`);
      (own ? per100(own) : what.startsWith("@") ? [0, 0, 0, 0, 0] : usda(what)).forEach((value, i) => { values[i] += value * Number(grams) / 100; });
    }
    values = values.map(value => value * 100 / Number(recipe[2]));
  }
  values = values.map((value, i) => i ? Math.round(value * 10) / 10 : Math.round(value)); done.set(food.name, values); return values;
}
const foods = list.map(food => {
  const values = per100(food), sizes = food.sizes ? food.sizes.split(";").map(size => { const at = size.lastIndexOf("="); return [size.slice(0, at).trim(), Number(size.slice(at + 1))]; }) : [];
  if (sizes.some(([label, grams]) => !label || !(grams > 0))) problems.push(`Bad measure in ${food.name}`);
  const recipe = / = \d+$/.test(food.from), kind = recipe ? "recipe" : food.like ? "similar" : "";
  if (show) console.log(values.join("\t"), "\t", food.name, "\t", kind || food.from);
  return [food.name, food.also, values, sizes, food.ml ? "ml" : "g", kind, ...(food.top ? [1] : [])];
});
if (byName.size !== list.length) problems.push("Two foods have the same name");
if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exit(1); }
writeFileSync(out, `[\n${foods.map(food => JSON.stringify(food)).join(",\n")}\n]\n`);
writeFileSync(new URL("usda.json", here), `[\n${[...used.values()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(row => JSON.stringify(row)).join(",\n")}\n]\n`);
console.log(`${foods.length} foods, ${used.size} USDA entries`);
