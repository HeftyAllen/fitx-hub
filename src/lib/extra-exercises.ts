/**
 * Exercises the exercise service doesn't have, written and drawn by Kilojoy: mostly for hamstrings and jumping.
 * [name, body part, target, equipment, steps, the service's name for its picture]. Null means Kilojoy's own drawing is the picture.
 */
export type Move = [name: string, part: string, target: string, gear: string, steps: string, photo?: string | null];
export const EXTRA: Record<string, Move> = {
  // Hamstrings
  nordic: ["Nordic hamstring curl", "upper legs", "hamstrings", "body weight", "Kneel on something soft with your heels held under a couch or by a partner.|Keep one straight line from knees to head and lean forward as slowly as you can.|Catch yourself with your hands, then push back up. Fewer slow ones beat many fast ones.", null],
  slRdl: ["Single-leg Romanian deadlift", "upper legs", "hamstrings", "dumbbell", "Stand on one leg with a dumbbell in the other hand.|Tip forward from the hip while your free leg goes back, back flat and hips level.|Stand up by squeezing your glutes. Do all reps on one side, then swap.", null],
  walkout: ["Hamstring walkout", "upper legs", "hamstrings", "body weight", "Lift into a glute bridge.|Walk your heels away in small steps until your legs are nearly straight.|Walk them back in without dropping your hips.", null],
  slideCurl: ["Sliding leg curl", "upper legs", "hamstrings", "body weight", "Lie on your back with your heels on a towel or socks on a smooth floor.|Lift your hips and slide your heels out slowly.|Pull your heels back in with your hips still up.", null],
  slBridge: ["Single-leg glute bridge", "upper legs", "hamstrings and glutes", "body weight", "Lie on your back with one foot down and the other leg straight.|Push through your heel until your body is in one line.|Lower slowly. Do all reps on one side, then swap.", null],
  longBridge: ["Long-leg bridge hold", "upper legs", "hamstrings", "body weight", "Lie on your back with your heels far from you, knees only a little bent.|Lift your hips and dig your heels in.|Hold and keep breathing. Bring your heels closer if your back takes over.", null],
  bandCurl: ["Banded leg curl", "upper legs", "hamstrings", "band", "Fix the band low in front of you and loop it round one ankle.|Hold on to something and pull your heel towards your seat.|Let it go back slowly. Do all reps on one side, then swap.", null],
  ballCurl: ["Exercise ball leg curl", "upper legs", "hamstrings", "stability ball", "Lie on your back with your heels on the ball and lift your hips.|Roll the ball towards you by bending your knees.|Roll it away slowly without dropping your hips.", null],
  razor: ["Razor curl", "upper legs", "hamstrings", "body weight", "Kneel with your heels held and sit your hips back.|Reach forward until your body is long and low.|Pull yourself back with your heels, hips bending first.", null],
  bandRdl: ["Banded Romanian deadlift", "upper legs", "hamstrings", "band", "Stand on the band and hold the other end with both hands.|Push your hips back with a flat back until you feel the back of your thighs.|Stand tall and squeeze your glutes.", null],
  // Plyometrics
  pogo: ["Pogo hops", "lower legs", "calves", "body weight", "Stand tall with your legs nearly straight.|Bounce on the balls of your feet, using only your ankles.|Spend as little time on the floor as you can.", null],
  stick: ["Squat jump and stick", "upper legs", "thighs and glutes", "body weight", "Dip into a half squat and jump up.|Land softly with your knees over your toes.|Freeze for two seconds before the next one. Learn this before anything higher.", null],
  boxJump: ["Box jump", "upper legs", "thighs and glutes", "body weight", "Stand a small step away from a sturdy box.|Swing your arms and jump on with both feet, landing softly.|Stand up tall, then step down. Don't jump down.", null],
  broadJump: ["Broad jump", "upper legs", "glutes and hamstrings", "body weight", "Stand with your feet hip width and swing your arms back.|Jump as far forward as you can.|Land softly on both feet and hold it for a second.", null],
  tuckJump: ["Tuck jump", "upper legs", "thighs and core", "body weight", "Stand tall and dip quickly.|Jump and bring your knees up towards your chest.|Land softly and reset before the next one.", null],
  splitJump: ["Split squat jump", "upper legs", "thighs and glutes", "body weight", "Start low in a lunge.|Jump and swap your legs in the air.|Land softly in a lunge and go again. One side each is two reps.", null],
  bound: ["Lateral bound", "upper legs", "glutes and thighs", "body weight", "Stand on one leg with your knee bent.|Push off sideways as far as you can and land on the other leg.|Hold the landing for a second, then go back.", null],
  depthJump: ["Depth jump", "upper legs", "thighs and glutes", "body weight", "Stand on a low, sturdy box and step off. Don't jump off.|The moment both feet land, jump as high as you can.|Land softly and rest before the next. Only for people who jump often already.", null],
  singleHop: ["Single-leg hop", "lower legs", "calves and thighs", "body weight", "Stand on one leg with a soft knee.|Hop forward and land on the same leg.|Keep your knee over your toes. Do all reps on one side, then swap.", null],
  lineHop: ["Side-to-side line hops", "lower legs", "calves", "body weight", "Stand next to a line on the floor with your feet together.|Hop over it sideways and straight back.|Stay light and quick.", null],
  powerSkip: ["Power skip", "cardio", "legs and lungs", "body weight", "Skip forward and drive one knee up high.|Push off the floor hard with the other foot.|Swing your arms and swap legs each time.", null],
  jumpReach: ["Jump and reach", "upper legs", "thighs and calves", "body weight", "Stand next to a wall and dip quickly.|Jump and touch the wall as high as you can.|Land softly, reset and try to beat it.", null],
};
/** The ones that need something the equipment list can't say. */
export const NEEDS: Record<string, string> = { boxJump: "a sturdy box", depthJump: "a low, sturdy box", nordic: "something to hold your feet", razor: "something to hold your feet" };
const NAMES = new Set(Object.values(EXTRA).map(([name]) => name.toLowerCase()));
/** Kilojoy's own exercises have no photo, so the figure doing the movement is the picture, whatever is being held. */
export const isDrawn = (name: string) => NAMES.has(name.trim().toLowerCase());
