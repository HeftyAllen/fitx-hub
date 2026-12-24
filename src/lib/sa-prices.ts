/**
 * Average shelf prices for all urban areas, November 2026, from Stats SA (P0141, "CPI Average Prices All urban 202611").
 * To refresh: download the newest file from statssa.gov.za > Time series data, and update PRICE_MONTH and the numbers.
 */
export const PRICE_MONTH = "November 2026";
export const PRICE_SOURCE = "Stats SA";
type Unit = "g" | "ml" | "each";
export interface Staple { name: string; words: string[]; category: string; packs: [amount: number, price: number][]; unit: Unit; loose?: boolean }
const staple = (name: string, words: string, category: string, unit: Unit, packs: [number, number][], loose = false): Staple => ({ name, words: words.split("|"), category, unit, packs, ...(loose ? { loose } : {}) });
/** Sold by weight, so any amount can be bought. */
const perKg = (name: string, words: string, category: string, price: number) => staple(name, words, category, "g", [[1000, price]], true);

export const STAPLES: Staple[] = [
  staple("White rice", "rice|white rice|parboiled rice|long grain rice|long grain white rice|jasmine rice|brown rice|cooked rice|cooked white rice", "pantry", "g", [[1000, 28.23], [2000, 39.96]]),
  staple("Basmati rice", "basmati|basmati rice", "pantry", "g", [[1000, 74.02], [2000, 140.75]]),
  staple("Cake flour", "flour|cake flour|all purpose flour|plain flour|self raising flour|white flour", "pantry", "g", [[1000, 21.72], [2500, 43.05]]),
  staple("Bread flour", "bread flour|brown bread flour|whole wheat flour", "pantry", "g", [[1000, 23.21], [2500, 47.1]]),
  staple("Maize meal", "maize meal|mielie meal|pap|super maize|cornmeal", "pantry", "g", [[2500, 39.09], [5000, 64.11]]),
  staple("Sorghum meal", "sorghum|sorghum meal|mabele", "pantry", "g", [[1000, 32.41], [2000, 58.74]]),
  staple("Samp", "samp", "pantry", "g", [[1000, 22.09], [2500, 48.64]]),
  staple("White bread", "bread|white bread|sandwich bread|bread slice|bread loaf", "bakery", "g", [[700, 19.7]]),
  staple("Brown bread", "brown bread|whole wheat bread|wholewheat bread|low gi bread|seeded bread", "bakery", "g", [[700, 17.6]]),
  staple("Bread rolls", "rolls|bread rolls|hamburger buns|hamburger rolls|hot dog rolls|buns", "bakery", "each", [[6, 21.57]]),
  staple("Rusks", "rusks", "snacks", "g", [[500, 58.66]]),
  staple("Savoury biscuits", "crackers|savoury biscuits|cream crackers|provita", "snacks", "g", [[200, 36.5], [400, 59.37]]),
  staple("Biscuits", "biscuits|cookies|sweet biscuits", "snacks", "g", [[200, 30.06]]),
  staple("Breakfast cereal", "cereal|breakfast cereal|corn flakes|cornflakes|wheat biscuits|muesli|granola|bran flakes", "pantry", "g", [[500, 58.44], [750, 76.43]]),
  staple("Oats", "oats|rolled oats|porridge|old fashioned oats|quick oats|oatmeal|instant oats", "pantry", "g", [[1000, 35.25]]),
  staple("Pasta", "pasta|spaghetti|macaroni|penne|noodles|fusilli|linguine|fettuccine|lasagne sheets", "pantry", "g", [[500, 19.9], [1000, 37.59]]),
  staple("Instant noodles", "instant noodles|two minute noodles|2 minute noodles", "pantry", "each", [[1, 9.12], [5, 36.15]]),
  perKg("Beef mince", "mince|beef mince|ground beef|lean ground beef|lean mince|extra lean mince", "meat", 127.03),
  perKg("Stewing beef", "beef|stewing beef|beef stew meat|beef chuck|chuck|beef brisket|brisket", "meat", 112.86),
  perKg("Rump steak", "steak|rump|rump steak|beef steak", "meat", 198.81), perKg("Sirloin", "sirloin|sirloin steak", "meat", 205.26),
  perKg("Beef fillet", "beef fillet|beef tenderloin|fillet steak", "meat", 294.29), perKg("T-bone steak", "t bone|t bone steak", "meat", 156.25),
  perKg("Pork chops", "pork|pork chops|pork chop|pork loin|pork shoulder", "meat", 97.75), perKg("Pork ribs", "ribs|pork ribs|spare ribs", "meat", 104.3), perKg("Pork fillet", "pork fillet|pork tenderloin", "meat", 117.04),
  perKg("Lamb chops", "lamb chops|lamb|mutton|lamb loin", "meat", 230.09), perKg("Lamb leg", "leg of lamb|lamb leg", "meat", 196.58), perKg("Stewing lamb", "stewing lamb|stewing mutton|lamb neck", "meat", 162.89),
  perKg("Whole chicken", "whole chicken|roast chicken|rotisserie chicken|cooked chicken", "meat", 63.48),
  perKg("Chicken pieces", "chicken|chicken pieces|chicken portions|chicken thighs|chicken drumsticks|chicken legs|chicken wings|chicken breast|chicken breasts|chicken fillet|chicken fillets|boneless skinless chicken breast|skinless boneless chicken breasts|skinless boneless chicken breast halves|boneless chicken breast", "meat", 87.43),
  staple("Frozen chicken pieces", "frozen chicken|frozen chicken portions|frozen chicken pieces|iqf chicken|braai pack", "frozen", "g", [[2000, 101.12], [5000, 258.93]]),
  staple("Biltong", "biltong|droewors", "snacks", "g", [[50, 37.28]]),
  staple("Ham", "ham|sliced ham", "meat", "g", [[500, 64.67], [1000, 109.21]]), staple("Bacon", "bacon", "meat", "g", [[200, 45.35]]),
  staple("Polony", "polony", "meat", "g", [[750, 42.95], [1000, 56.85]]), staple("Viennas", "viennas|vienna sausages|hot dogs", "meat", "g", [[500, 53.95], [1000, 99.76]]), staple("Russians", "russians", "meat", "g", [[500, 75.66]]),
  perKg("Sausages", "sausage|sausages|pork sausages|beef sausages", "meat", 108.89), perKg("Boerewors", "boerewors|wors", "meat", 119.2),
  staple("Burger patties", "burger patties|beef patties|patties", "frozen", "g", [[500, 91.59]]), staple("Chicken nuggets", "nuggets|chicken nuggets|chicken strips", "frozen", "g", [[400, 65.62]]),
  staple("Hake", "hake|white fish|cod|fish|fish fillets|white fish fillets|tilapia", "frozen", "g", [[400, 110.49], [800, 138.41]]),
  staple("Tinned tuna", "tuna|tinned tuna|canned tuna|tuna in water", "pantry", "g", [[170, 25.93]]), staple("Tinned pilchards", "pilchards|sardines|tinned fish", "pantry", "g", [[400, 31.14]]),
  staple("Fish fingers", "fish fingers", "frozen", "g", [[400, 79.86]]), staple("Prawns", "prawns|shrimp|shrimps", "frozen", "g", [[700, 227.23]]),
  staple("Full cream milk", "milk|full cream milk|whole milk|fresh milk", "dairy", "ml", [[1000, 20.37], [2000, 35.01]]),
  staple("Low fat milk", "low fat milk|fat free milk|skim milk|2 milk", "dairy", "ml", [[1000, 20.61], [2000, 36.02]]), staple("Long life milk", "long life milk|longlife milk|uht milk|long life full cream milk|long life low fat milk", "dairy", "ml", [[1000, 20.95]]),
  staple("Milk powder", "milk powder|powdered milk", "dairy", "g", [[400, 71.76], [900, 189.49]]), staple("Coffee creamer", "creamer|coffee creamer|whitener", "drinks", "g", [[500, 51.71], [750, 67.05]]),
  staple("Cheddar", "cheese|cheddar|cheddar cheese|shredded cheese|grated cheese|shredded cheddar cheese", "dairy", "g", [[850, 169.69]]), staple("Gouda", "gouda|gouda cheese|mozzarella|mozzarella cheese", "dairy", "g", [[200, 46.41], [400, 84.34], [900, 171.04]]),
  staple("Cheese spread", "cheese spread|cream cheese|cottage cheese|smooth cottage cheese", "dairy", "g", [[250, 58.46]]), staple("Feta", "feta|feta cheese|goat cheese", "dairy", "g", [[200, 48.5], [400, 74.05]]), staple("Parmesan", "parmesan|parmesan cheese|parmigiano reggiano", "dairy", "g", [[40, 29.65], [150, 96.99]]),
  staple("Plain yoghurt", "yoghurt|yogurt|plain yoghurt|plain yogurt|greek yoghurt|greek yogurt|nonfat greek yogurt|double cream yoghurt", "dairy", "g", [[500, 29.45], [1000, 46.92]]), staple("Flavoured yoghurt", "flavoured yoghurt|fruit yoghurt|strawberry yoghurt|vanilla yogurt", "dairy", "g", [[500, 30.67], [1000, 46.51]]),
  staple("Maas", "maas|amasi|sour milk|buttermilk", "dairy", "g", [[1000, 24.67], [2000, 35.82]]), staple("Mageu", "mageu|amahewu", "drinks", "ml", [[500, 16.19], [1000, 23.84]]), staple("Custard", "custard", "dairy", "ml", [[1000, 36.88]]),
  staple("Eggs", "egg|eggs|large eggs|extra large eggs|egg whites|egg white|egg yolk|egg yolks", "dairy", "each", [[6, 22.65], [18, 60.41]]),
  staple("Cooking oil", "oil|cooking oil|sunflower oil|vegetable oil|canola oil", "pantry", "ml", [[750, 38.11], [2000, 86.05]]), staple("Olive oil", "olive oil|extra virgin olive oil|virgin olive oil", "pantry", "ml", [[500, 173.74], [1000, 222.82]]),
  staple("Butter", "butter|unsalted butter|salted butter", "dairy", "g", [[250, 80.05], [500, 95.18]]), staple("Margarine", "margarine", "dairy", "g", [[500, 39.17], [1000, 57.62]]),
  staple("Avocado", "avocado|avocados|avo|avos", "produce", "each", [[1, 13.72]], true), perKg("Bananas", "banana|bananas", "produce", 21.33), perKg("Oranges", "orange|oranges|naartjies", "produce", 21.46), perKg("Apples", "apple|apples|granny smith apples", "produce", 26.75), perKg("Pears", "pear|pears", "produce", 22.01),
  staple("Peanuts", "peanuts|nuts", "snacks", "g", [[150, 27.02], [450, 57.71]]), staple("Atchar", "atchar", "pantry", "g", [[400, 48.82]]),
  staple("Cabbage", "cabbage|red cabbage|green cabbage", "produce", "each", [[1, 21.2]]), staple("Lettuce", "lettuce|romaine lettuce|iceberg lettuce|salad leaves|mixed greens", "produce", "each", [[1, 17.55]]), staple("Spinach", "spinach|morogo|baby spinach|spinach leaves|kale|fresh spinach", "produce", "each", [[1, 12.98]]),
  perKg("Peppers", "peppers|green pepper|red pepper|yellow pepper|bell pepper|bell peppers|red bell pepper|green bell pepper|capsicum", "produce", 59.25), staple("Cucumber", "cucumber|cucumbers", "produce", "each", [[1, 16.39]]),
  perKg("Tomatoes", "tomato|tomatoes|cherry tomatoes|roma tomatoes|plum tomatoes|fresh tomatoes", "produce", 29.39), perKg("Butternut and pumpkin", "pumpkin|butternut|butternut squash|squash", "produce", 20.32), staple("Carrots", "carrot|carrots|baby carrots", "produce", "g", [[500, 10.91], [1000, 14.85]]),
  staple("Garlic", "garlic|garlic cloves|garlic clove|cloves garlic", "produce", "g", [[120, 33.99]]), perKg("Onions", "onion|onions|red onion|white onion|yellow onion|brown onion", "produce", 32.46), staple("Mushrooms", "mushrooms|button mushrooms|mushroom", "produce", "g", [[250, 34.78]]), staple("Beetroot", "beetroot|beets", "produce", "g", [[1000, 15.89]]),
  staple("Potatoes", "potato|potatoes|baby potatoes", "produce", "g", [[2000, 41.29]]), perKg("Sweet potatoes", "sweet potato|sweet potatoes", "produce", 27.67),
  staple("Dried beans", "dried beans|sugar beans|dry beans|lentils|red lentils", "pantry", "g", [[500, 31.22], [1000, 58.94]]), staple("Frozen vegetables", "frozen vegetables|mixed vegetables|frozen peas|frozen corn|peas|broccoli florets", "frozen", "g", [[750, 56.83], [1000, 54.77]]),
  staple("Tinned beans", "baked beans|black beans|kidney beans|canned beans|chickpeas|tinned beans|white beans|cannellini beans|garbanzo beans|butter beans", "pantry", "g", [[410, 15.24]]),
  staple("Chips", "chips|crisps|potato chips|potato crisps", "snacks", "g", [[120, 23.38]]), staple("Maize chips", "corn chips|tortilla chips|maize chips|nachos", "snacks", "g", [[150, 18.85]]),
  staple("White sugar", "sugar|white sugar|granulated sugar|caster sugar", "pantry", "g", [[1000, 36.03], [2500, 70.63]]), staple("Brown sugar", "brown sugar", "pantry", "g", [[1000, 33.41], [2000, 55.76]]),
  staple("Honey", "honey", "pantry", "g", [[375, 70.48], [500, 93]]), staple("Jam", "jam|apricot jam|strawberry jam", "pantry", "g", [[450, 39.26], [900, 48.74]]), staple("Peanut butter", "peanut butter|smooth peanut butter|crunchy peanut butter", "pantry", "g", [[400, 50.37], [800, 89.92]]),
  staple("Chocolate slab", "chocolate|dark chocolate|chocolate slab|milk chocolate", "snacks", "g", [[80, 24.55], [150, 49.38]]), staple("Chocolate bar", "chocolate bar", "snacks", "g", [[48, 16.09]]), staple("Ice cream", "ice cream", "frozen", "ml", [[1800, 76.96], [2000, 92.32]]), staple("Sweets", "sweets|gummy sweets|jelly sweets", "snacks", "g", [[125, 31.46]]),
  staple("Salt", "salt|table salt|sea salt|kosher salt", "pantry", "g", [[500, 18.06], [1000, 20.93]]), staple("Vinegar", "vinegar|white vinegar|apple cider vinegar|red wine vinegar", "pantry", "ml", [[375, 20.71], [750, 22.01]]), staple("Chutney", "chutney", "pantry", "g", [[470, 43.95]]),
  staple("Tomato sauce", "tomato sauce|ketchup", "pantry", "ml", [[700, 39.8]]), staple("Mayonnaise", "mayonnaise|mayo", "pantry", "g", [[750, 47.57]]), staple("Salad dressing", "salad dressing|vinaigrette", "pantry", "ml", [[340, 44.02]]),
  staple("Herbs and spices", "herbs|spice|spices|oregano|basil|thyme|paprika|cumin|ground cumin|cinnamon|ground cinnamon|turmeric|coriander|black pepper|chilli powder|chili powder|rosemary|parsley|smoked paprika|dried oregano|dried basil|cayenne pepper|nutmeg|garlic powder|onion powder|italian seasoning", "pantry", "g", [[55, 23.6]]), staple("Curry powder", "curry powder|garam masala|masala", "pantry", "g", [[100, 28.78]]),
  staple("Baking powder", "baking powder|baking soda|bicarbonate of soda", "pantry", "g", [[50, 12.3], [200, 35.92]]), staple("Instant yeast", "yeast|instant yeast", "pantry", "g", [[10, 6.63]]), staple("Soup powder", "soup|soup powder", "pantry", "g", [[50, 7.23], [200, 21.04]]),
  staple("Stock cubes", "stock|chicken stock|beef stock|vegetable stock|stock cubes|broth|chicken broth|vegetable broth|low sodium chicken broth", "pantry", "ml", [[5000, 29.66]]),
  staple("Fruit juice", "juice|fruit juice|orange juice|apple juice", "drinks", "ml", [[1000, 37.6], [1500, 50]]), staple("Juice concentrate", "cordial|juice concentrate|squash concentrate", "drinks", "ml", [[2000, 54.74]]),
  staple("Instant coffee", "coffee|instant coffee", "drinks", "g", [[250, 76.11], [750, 175.03]]), staple("Tea", "tea|black tea|ceylon tea|tea bags", "drinks", "g", [[250, 66.43]]), staple("Rooibos tea", "rooibos|rooibos tea", "drinks", "g", [[200, 57.27]]),
  staple("Bottled water", "bottled water|mineral water|sparkling water|still water", "drinks", "ml", [[500, 11.57], [1500, 17.57]]), staple("Cooldrink", "cooldrink|cool drink|cola|soda|fizzy drink|soft drink", "drinks", "ml", [[440, 14.99], [2000, 25.22]]),
  staple("Laundry soap", "laundry soap", "household", "g", [[500, 25.89]]), staple("Washing powder", "washing powder|laundry powder", "household", "g", [[1000, 41.96], [2000, 78.91]]), staple("Dishwashing liquid", "dishwashing liquid|dish soap|dish washing liquid", "household", "ml", [[750, 35.03]]), staple("Bleach", "bleach|toilet cleaner", "household", "ml", [[750, 34.07]]), staple("Fabric softener", "fabric softener", "household", "ml", [[500, 38.37], [2000, 70.71]]),
  staple("Refuse bags", "refuse bags|black bags|bin bags", "household", "each", [[20, 52.93]]), staple("Shampoo", "shampoo", "household", "ml", [[400, 84.1]]), staple("Body wash", "body wash|shower gel", "household", "ml", [[500, 70.91]]), staple("Bar soap", "soap|bar soap|bath soap", "household", "g", [[175, 19.08]]),
  staple("Toilet paper", "toilet paper|toilet rolls|loo paper", "household", "each", [[9, 82.67], [18, 152.1]]), staple("Toothpaste", "toothpaste", "household", "ml", [[100, 30.35]]), staple("Deodorant", "deodorant", "household", "ml", [[50, 32.21], [150, 50.93]]), staple("Roll-on", "roll on", "household", "ml", [[50, 32.21]]), staple("Body lotion", "lotion|body lotion|body cream", "household", "ml", [[400, 53.23]]),
];

const plain = (text: string) => ` ${text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
/** Words that turn a food into something else: coconut milk is not milk, and rice cakes are not rice. */
const CHANGES = /\b(almond|coconut|soy|soya|oat milk|cakes?|noodles|cream of|condensed|evaporated|protein|vegan|plant based|gluten free|sun dried|paste|puree|powder|flour|starch|extract|essence|syrup|seeds?|sauce|juice|dressing|pie|crumbs|breadcrumbs|stock|broth|bouillon|soup|spray|wine|dog|cat|baby|pet|wax|candle|drink|malt|spice|pickled)\b/;
/** Close to something on the list, but priced differently enough that an estimate would mislead. */
const NOT_LISTED = /\b(chopped|canned|tinned|crushed|diced|peeled) tomatoes\b|\bfresh (coriander|basil|parsley|thyme|rosemary|mint|dill)\b|\boven chips\b|\bsweet chilli sauce\b|\bbeetroot slices\b|\bcottage pie\b/;
const ALIASES = STAPLES.flatMap(item => item.words.map(word => ({ item, text: plain(word) })));

/** The everyday product a name means, or null when nothing on the official list fits. */
export function findStaple(name: string): Staple | null {
  // What it comes in or with is not what it is: "pilchards in tomato sauce" are pilchards.
  const text = plain(name.replace(/\([^)]*\)/g, " ").split(/,|\s(?:in|with|for)\s/i)[0]);
  if (NOT_LISTED.test(text)) return null;
  // The last food named is what is being bought: "peanut butter biscuits" are biscuits.
  const found = ALIASES.map(alias => ({ ...alias, at: text.lastIndexOf(alias.text) })).filter(alias => alias.at >= 0)
    .sort((a, b) => (b.at + b.text.length) - (a.at + a.text.length) || b.text.length - a.text.length)[0];
  if (!found) return null;
  return CHANGES.test(text.replace(found.text, " ")) ? null : found.item;
}

const NUMBER: Record<string, number> = { "½": .5, "¼": .25, "¾": .75, "⅓": 1 / 3, "⅔": 2 / 3, dozen: 12 };
const UNITS: [RegExp, Unit, number][] = [[/^(kg|kgs|kilo|kilos|kilograms?)$/, "g", 1000], [/^(g|gr|grams?|gm)$/, "g", 1], [/^(l|lt|litres?|liters?)$/, "ml", 1000], [/^(ml|mls|millilitres?|milliliters?)$/, "ml", 1], [/^(cl)$/, "ml", 10]];
/** Reads "2 x 400 g", "1.5kg", "500ml", "6" or "1 dozen". Spoon and cup amounts come back as null: they need one pack. */
export function readSize(text?: string | null): { amount: number; unit: Unit } | null {
  if (!text) return null;
  const clean = text.toLowerCase().replace(/(\d),(\d)/g, "$1.$2").trim(), times = clean.match(/^(\d+)\s*[x×]\s*(.+)$/);
  if (times) { const each = readSize(times[2]); return each ? { ...each, amount: each.amount * Number(times[1]) } : null; }
  const match = clean.match(/^(\d+(?:\.\d+)?|[½¼¾⅓⅔]|\d+\s*dozen|dozen)\s*([a-z]*)/);
  if (!match) return null;
  const word = match[2], amount = NUMBER[match[1]] ?? (/dozen/.test(match[1]) ? parseFloat(match[1]) * 12 : parseFloat(match[1])), unit = UNITS.find(([test]) => test.test(word));
  if (unit) return { amount: amount * unit[2], unit: unit[1] };
  if (word === "dozen") return { amount: amount * 12, unit: "each" };
  return !word || /^(large|medium|small|pack|packs|each|items?|eggs?|rolls?|bunch|bunches|heads?|loaf|loaves|whole|pieces?|slices?|units?)$/.test(word) ? { amount, unit: "each" } : null;
}
export interface Estimate { price: number; about: string }
const label = (amount: number, unit: Unit) => unit === "each" ? amount === 1 ? "one" : `${amount}` : amount >= 1000 ? `${+(amount / 1000).toFixed(2)} ${unit === "g" ? "kg" : "L"}` : `${amount} ${unit}`;

/**
 * What an item is likely to cost, or null when there is no official figure close enough to stand behind.
 * An amount from a recipe buys whole packs, so 120 g of oats still costs a bag of oats. With `isPack` the size is
 * the pack itself, and it is scaled from the closest official size.
 */
export function estimate(name: string, size?: string | null, isPack = false): Estimate | null {
  const item = findStaple(name);
  if (!item) return null;
  const [smallest] = item.packs, read = readSize(size);
  // Labels mix grams and millilitres for the same food. Near enough to water, they are the same amount.
  const need = read && read.unit !== item.unit && read.unit !== "each" && item.unit !== "each" ? { ...read, unit: item.unit } : read;
  if (!need || need.unit !== item.unit || need.amount <= 0) {
    // "2 bananas" for something sold per kilogram: about 150 g each is close enough for fruit and vegetables.
    if (need?.unit === "each" && item.unit === "g" && item.loose && item.category === "produce") return { price: Math.max(smallest[1] / 1000 * 150 * need.amount, 3), about: `${item.name}, loose` };
    // "2 loaves" or "3 tins".
    if (need?.unit === "each" && item.unit !== "each" && !item.loose && need.amount <= 20 && /loa|tin|can|pack|bott|bag|box/.test(size ?? "")) return { price: smallest[1] * need.amount, about: `${item.name}, ${label(smallest[0], item.unit)}` };
    return { price: smallest[1] * (item.loose && item.unit === "g" ? .5 : 1), about: `${item.name}, ${label(item.loose && item.unit === "g" ? 500 : smallest[0], item.unit)}` };
  }
  if (item.loose) return { price: Math.max(need.amount, item.unit === "g" ? 100 : 1) * smallest[1] / smallest[0], about: `${item.name}, ${label(need.amount, item.unit)}` };
  const nearest = [...item.packs].sort((a, b) => Math.abs(a[0] - need.amount) - Math.abs(b[0] - need.amount))[0], ratio = need.amount / nearest[0];
  if (isPack && item.unit !== "each") return ratio >= .3 && ratio <= 1.7 ? { price: nearest[1] * ratio, about: `${item.name}, ${label(need.amount, item.unit)}` } : null;
  const covering = item.packs.map(([amount, price]) => ({ amount, count: Math.ceil(need.amount / amount), price: Math.ceil(need.amount / amount) * price })).sort((a, b) => a.price - b.price)[0];
  return { price: covering.price, about: `${item.name}, ${covering.count > 1 ? `${covering.count} × ` : ""}${label(covering.amount, item.unit)}` };
}
export const rand = (value: number) => `R${value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\s\u00a0\u202f]/g, " ").replace(",", ".")}`;
/** Estimates are rounded, so they never look more certain than they are. */
export const about = (value: number) => `about R${Math.round(value).toLocaleString("en-ZA").replace(/[\u00a0\u202f,]/g, " ")}`;
