import { describe, expect, it } from "vitest";
import { gearFor, loadWords, nextWeight, oneHanded, plateList, poseFor, sidePlates } from "./equipment";

describe("equipment", () => {
  it("recognises what is being held", () => {
    const kinds = (list: [string, string][]) => list.map(([equipment, name]) => gearFor({ equipment, name }));
    expect(kinds([["barbell", "bench press"], ["olympic barbell", "triceps extension"], ["ez barbell", "curl"], ["barbell", "EZ bar curl"], ["trap bar", "deadlift"], ["barbell", "Trap bar deadlift"], ["smith machine", "squat"], ["dumbbell", "fly"], ["kettlebell", "swing"]])).toEqual(["barbell", "barbell", "ez", "ez", "trap", "trap", "smith", "dumbbell", "kettlebell"]);
    expect(kinds([["cable", "crossover"], ["leverage machine", "row"], ["sled machine", "push"], ["medicine ball", "slam"], ["band", "row"], ["weighted", "pull-up"], ["body weight", "dip"]])).toEqual(["stack", "machine", "sled", "ball", "band", "plate", "body"]);
    expect(kinds([["rope", "battling ropes"], ["rope", "jump rope"], ["tire", "tire flip"], ["wheel roller", "wheel rollerout"], ["roller", "roller back stretch"], ["stability ball", "crunch"], ["stationary bike", "ride"], ["leverage machine", "walking on incline treadmill"], ["stepmill machine", "walking on stepmill"], ["elliptical machine", "walk"], ["hammer", "sledge hammer"], ["", "anything"]])).toEqual(["ropes", "skip", "tyre", "wheel", "foam", "gymball", "bike", "treadmill", "stairs", "elliptical", "hammer", "body"]);
    expect(["Push-up", "Pull-up", "Walking lunge", "Plank", "Glute bridge", "Bench dip", "Hanging leg raise", "Star jump", "Something new"].map(poseFor)).toEqual(["pushup", "pull", "lunge", "plank", "bridge", "dip", "hang", "jump", "squat"]);
    expect([oneHanded("dumbbell one arm row"), oneHanded("dumbbell bench press")]).toEqual([true, false]);
  });
  it("loads each bar the way a lifter would", () => {
    expect(sidePlates("barbell", 102.5)).toEqual({ plates: [25, 15, 1.25], short: 0 }); expect(sidePlates("barbell", 61)).toEqual({ plates: [20], short: 1 }); expect(sidePlates("barbell", 15)).toBeNull();
    expect(sidePlates("ez", 30)!.plates).toEqual([10]); expect(sidePlates("trap", 65)!.plates).toEqual([20]); expect(sidePlates("smith", 40)!.plates).toEqual([20]);
    expect(sidePlates("barbell", 135, "imperial")!.plates).toEqual([45]); expect(plateList(47.5).plates).toEqual([25, 20, 2.5]);
  });
  it("steps through weights you would really find", () => {
    expect([nextWeight("barbell", 0, 1), nextWeight("barbell", 20, 1), nextWeight("barbell", 61, 1), nextWeight("barbell", 20, -1)]).toEqual([20, 22.5, 62.5, 0]);
    expect([nextWeight("kettlebell", 0, 1), nextWeight("kettlebell", 20, 1), nextWeight("kettlebell", 24, -1), nextWeight("kettlebell", 4, -1)]).toEqual([4, 24, 20, 0]);
    expect([nextWeight("dumbbell", 9, 1), nextWeight("dumbbell", 10, 1), nextWeight("dumbbell", 10, -1), nextWeight("dumbbell", 12.5, -1), nextWeight("stack", 35, 1), nextWeight("stack", 0, -1)]).toEqual([10, 12.5, 9, 10, 40, 0]);
    expect([nextWeight("barbell", 0, 1, "imperial"), nextWeight("stack", 40, 1, "imperial")]).toEqual([45, 50]);
  });
  it("says it plainly", () => {
    const say = (...args: Parameters<typeof loadWords>) => { const { strong, rest } = loadWords(...args); return [strong, rest].filter(Boolean).join(" "); };
    expect([say("barbell", 60, "metric"), say("barbell", 20, "metric"), say("ez", 5, "metric"), say("dumbbell", 12.5, "metric"), say("dumbbell", 20, "metric", "one arm row"), say("stack", 35, "metric")])
      .toEqual(["20 on each side", "Just the empty bar", "The empty EZ bar is already about 10 kg.", "12.5 kg in each hand", "20 kg in one hand", "35 kg on the pin"]);
  });
});
