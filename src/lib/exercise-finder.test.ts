import { describe, expect, it } from "vitest";
import { exerciseNames, hasWords, OURS, partNamed, partOf, searchFor, suggestExercises, workFirst } from "./exercise-finder";
import file from "./exercise-names.json";
import { timingFor } from "./holds";

const every = file.names.map(line => { const [name, part, gear, target] = line.split("|"); return { name, bodyPart: file.parts[+part], equipment: file.gear[+gear], target: file.targets[+target] }; });
const inPart = (id: string) => [...OURS, ...every].filter(partOf(id)!.fits).map(item => item.name);
describe("finding exercises", () => {
  it("finishes a name from a few letters, in any order, spelling slips and all", async () => {
    const names = await exerciseNames(), top = (text: string) => suggestExercises(text, names).map(row => row.name);
    expect(top("nordic")[0]).toBe("Nordic hamstring curl"); expect(top("inc dumb").length).toBe(5); expect(top("squat")).toContain("barbell full squat"); expect(top("bench")[0]).toBe("barbell bench press"); expect(top("inc dumb").every(name => /inc/.test(name) && /dumb/.test(name))).toBe(true);
    expect(top("sqaut").every(name => /squat/i.test(name))).toBe(true); expect(top("dumbell bnech").every(name => /dumbbell.*bench|bench.*dumbbell/.test(name))).toBe(true); expect(top("zzzz")).toEqual([]); expect(top("")).toEqual([]);
  });
  it("asks for one shared word and narrows the rest down here", async () => {
    const names = await exerciseNames();
    expect(searchFor("squ", names)).toEqual({ ask: "squat", words: ["squat"] }); expect(searchFor("dumbbell inc", names)).toEqual({ ask: "incline", words: ["dumbbell", "incline"] }); expect(searchFor("incline dumbbell", names)!.ask).toBe("incline"); expect(searchFor("qqqq", names)).toBeNull();
    expect(hasWords("Dumbbell Incline Fly", ["incline", "dumbbell"])).toBe(true); expect(hasWords("Dumbbell fly", ["incline"])).toBe(false);
  });
  it("knows muscles by what people call them", () => {
    expect(["hamstring", "Hamstrings", "hams", "abs", "quads", "glutes", "plyo", "plyometrics", "calf", "calves", "legs", "stretching", "hamstrngs"].map(word => partNamed(word)?.id)).toEqual(["hamstrings", "hamstrings", "hamstrings", "waist", "thighs", "glutes", "plyo", "plyo", undefined, "lower legs", "thighs", "stretch", "hamstrings"]);
    expect([partNamed("squat"), partNamed("jump"), partNamed("chest press"), partNamed("ba")]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("puts hamstring and jumping work where people look for it", () => {
    const ham = inPart("hamstrings"), plyo = inPart("plyo"), thighs = inPart("thighs");
    for (const name of ["barbell romanian deadlift", "lever lying leg curl", "barbell good morning", "glute-ham raise", "Nordic hamstring curl", "Sliding leg curl"]) expect(ham).toContain(name);
    for (const name of ["barbell full squat", "Nordic hamstring curl", "burpee"]) expect(name === "burpee" || name === "barbell full squat" ? ham : plyo).not.toContain(name);
    for (const name of ["Box jump", "Depth jump", "jump squat", "burpee", "skater hops", "clap push up", "medicine ball overhead slam"]) expect(plyo).toContain(name);
    expect(plyo.length).toBeGreaterThan(35); expect(ham.length).toBeGreaterThan(40); expect(thighs).toContain("barbell full squat");
    expect(workFirst([{ name: "hamstring stretch" }, { name: "leg curl" }]).map(item => item.name)).toEqual(["leg curl", "hamstring stretch"]);
  });
  it("gives every added exercise three steps and a sensible start", () => {
    for (const item of OURS) expect(item.instructions).toHaveLength(3);
    expect(OURS.filter(item => timingFor(item)).map(item => item.name)).toEqual(["Long-leg bridge hold"]);
  });
});
