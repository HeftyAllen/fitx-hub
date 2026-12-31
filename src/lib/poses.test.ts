import { describe, expect, it } from "vitest";
import { OURS } from "./exercise-finder";
import file from "./exercise-names.json";
import { MOVES_USED, poseFor } from "./poses";

const every = file.names.map(line => { const [name, part, gear, target] = line.split("|"); return { name, bodyPart: file.parts[+part], equipment: file.gear[+gear], target: file.targets[+target] }; });
describe("the small figure", () => {
  it("does the movement in the name", () => {
    const pairs: [string, string][] = [["Push-up", "pushup"], ["Pull-up", "pull"], ["Walking lunge", "lunge"], ["Plank", "plank"], ["Glute bridge", "bridge"], ["Bench dip", "benchdip"], ["Hanging leg raise", "hang"], ["Star jump", "jump"], ["bottoms-up", "hiplift"], ["burpee", "burpee"], ["mountain climber", "climber"], ["wide-grip chest dip on high parallel bars", "dip"], ["inverse leg curl (bench support)", "nordic"], ["Box jump", "boxjump"], ["Broad jump", "broadjump"], ["Tuck jump", "tuckjump"], ["Split squat jump", "splitjump"], ["Pogo hops", "pogo"], ["Lateral bound", "skater"], ["Nordic hamstring curl", "nordic"], ["Single-leg Romanian deadlift", "onehinge"], ["Sliding leg curl", "hamslide"], ["Hamstring walkout", "hamslide"], ["Single-leg glute bridge", "onebridge"], ["hamstring stretch", "reach"], ["russian twist", "twist"]];
    for (const [name, pose] of pairs) expect(`${name}: ${poseFor(name)}`).toBe(`${name}: ${pose}`);
    expect(poseFor({ name: "assisted chest dip (kneeling)", equipment: "leverage machine" })).toBe("dip"); expect(poseFor({ name: "lever seated leg curl", equipment: "leverage machine" })).toBe("mseatcurl");
  });
  it("goes by the muscle when the name says nothing", () => {
    expect([poseFor({ name: "something new", target: "abs" }), poseFor({ name: "something new", bodyPart: "chest" }), poseFor("something new")]).toEqual(["crunch", "pushup", "highknee"]);
  });
  it("never shows legs working for a core, arm or chest exercise", () => {
    const LEGS = new Set(["squat", "lunge", "calf", "pistol", "stepup", "wallsit", "splitjump", "squatjump", "mlegpress", "mlegext", "mcalf"]), wrong = every.filter(item => /waist|chest|upper arms|lower arms|neck/.test(item.bodyPart) && /body weight|leverage/.test(item.equipment) && !/squat|lunge|step/.test(item.name) && LEGS.has(poseFor(item)));
    expect(wrong.map(item => `${item.name}: ${poseFor(item)}`)).toEqual([]);
    const still = every.filter(item => /upper legs|lower legs/.test(item.bodyPart) && /body weight|leverage|sled/.test(item.equipment) && !/push-up/.test(item.name) && ["crunch", "pushup", "pull", "row", "curl", "mpress"].includes(poseFor(item)));
    expect(still.map(item => `${item.name}: ${poseFor(item)}`)).toEqual([]);
  });
  it("has a movement for every exercise Kilojoy adds, and every drawing is one it can do", () => {
    for (const item of [...every, ...OURS]) expect(MOVES_USED).toContain(poseFor(item));
  });
});
