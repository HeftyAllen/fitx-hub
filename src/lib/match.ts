/** Finds things as they are typed. Everything here runs on the device, so it is instant and works without a signal. */
export const wordsOf = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

/** How many letters are wrong, counting two swapped letters as one slip. Gives up past `most`. */
function slips(a: string, b: string, most: number) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = last; last = row;
  }
  return last[b.length];
}
/** "sqaut" is close to "squat", and "chikcen br" to "chicken breast". Short words have to be right. */
export function near(typed: string, word: string) {
  const most = typed.length > 7 ? 2 : typed.length > 3 ? 1 : 0;
  if (!most || (typed[0] !== word[0] && typed[0] !== word[1])) return false;
  return [0, 1, -1].some(more => slips(typed, word.slice(0, typed.length + more), most) <= most);
}
const starts = (typed: string, word: string) => word.startsWith(typed) || (typed.length > 3 && typed.endsWith("s") && word.startsWith(typed.slice(0, -1)));

export interface Indexed<T> { item: T; words: string[]; text: string; /** Lower comes first when two fit equally well. */ after: number }
export const index = <T,>(items: T[], text: (item: T) => string, after: (item: T) => number = () => 0): Indexed<T>[] => items.map(item => { const words = wordsOf(text(item)); return { item, words, text: words.join(" "), after: after(item) }; });

/** Every word typed must start a word in the name, in any order. If nothing does, spelling slips are forgiven. `lead` is how much it matters that the name starts with what was typed. */
export function findMatches<T>(typed: string, list: Indexed<T>[], limit = 7, lead = 2): T[] {
  const wanted = wordsOf(typed), whole = wanted.join(" ");
  if (!wanted.length) return [];
  const pick = (fits: (part: string, word: string) => boolean) => list.filter(row => wanted.every(part => row.words.some(word => fits(part, word))))
    .map(row => ({ row, rank: (row.text === whole ? -8 : row.text.startsWith(whole) ? -lead : 0) + (row.words[0] && fits(wanted[0], row.words[0]) ? 0 : lead) + row.after + row.text.length / 100 }))
    .sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ row }) => row.item);
  const right = pick(starts);
  return right.length ? right : pick((part, word) => starts(part, word) || near(part, word));
}

/** The words a list uses and how often, to finish or correct what is being typed. */
export function wordBook(list: Indexed<unknown>[]) {
  const book = new Map<string, number>();
  for (const { words } of list) for (const word of new Set(words)) book.set(word, (book.get(word) ?? 0) + 1);
  return book;
}
/** Turns "dumbell curls inc" into words the list knows: "dumbbell curl incline". Null when a word is nothing like any of them. */
export function finish(typed: string, book: Map<string, number>): string[] | null {
  const best = (fits: (word: string) => boolean) => { let found = "", most = 0; for (const [word, count] of book) if (count > most && fits(word)) { found = word; most = count; } return found; };
  const done = wordsOf(typed).map(part => book.has(part) ? part : part.endsWith("s") && book.has(part.slice(0, -1)) ? part.slice(0, -1) : best(word => word.startsWith(part)) || best(word => Math.abs(word.length - part.length) < 2 && near(part, word)) || best(word => near(part, word)));
  return done.length && done.every(Boolean) ? done : null;
}
