import type { PlanExercise } from "@/lib/training";
import { EXTRA, NEEDS, type Move } from "./extra-exercises";

/**
 * Workouts anyone can start with one tap. Everything needed to do them is in here, so they open without a signal and cost no searches.
 * `photo` is the exercise service's own name, only used to find the picture.
 */
export type Level = "easy" | "medium" | "hard";
export const LEVELS: [Level, string, string][] = [["easy", "Easy", "New to it, or taking it lighter"], ["medium", "Medium", "You know the moves"], ["hard", "Hard", "Bring everything"]];
export interface ReadyWorkout { id: string; area: string; level: Level; name: string; line: string; exercises: PlanExercise[] }

const M: Record<string, Move> = {
  ...EXTRA,
  // Chest
  wallPush: ["Wall push-up", "chest", "chest", "body weight", "Stand an arm's length from a wall, hands at chest height.|Bend your elbows until your nose is close to the wall.|Push away in one straight line, heels to head.", "push-up (wall)"],
  kneePush: ["Knee push-up", "chest", "chest", "body weight", "Kneel with your hands a little wider than your shoulders.|Lower your chest between your hands, hips in line.|Push the floor away until your arms are straight.", "kneeling push-up (male)"],
  push: ["Push-up", "chest", "chest", "body weight", "Hands under your shoulders, body straight from head to heels.|Lower until your chest nearly touches the floor.|Press up without letting your hips sag."],
  widePush: ["Wide push-up", "chest", "chest", "body weight", "Set your hands wider than your shoulders.|Lower slowly, elbows out at about 45 degrees.|Press up and squeeze your chest at the top.", "wide hand push up"],
  declinePush: ["Feet-up push-up", "chest", "upper chest", "body weight", "Put your feet on a chair or step, hands on the floor.|Lower your chest with your body in one line.|Press up strongly. Lower the step if your back dips.", "decline push-up"],
  archer: ["Archer push-up", "chest", "chest", "body weight", "Start with your hands very wide.|Lower towards one hand while the other arm stays straight.|Press back to the middle, then go to the other side. One side each is one rep.", "archer push up"],
  clap: ["Clap push-up", "chest", "chest", "body weight", "Lower into a normal push-up.|Push so hard your hands leave the floor, and clap.|Land with soft elbows and go straight into the next.", "clap push up"],
  machinePress: ["Machine chest press", "chest", "chest", "leverage machine", "Set the seat so the handles line up with the middle of your chest.|Press out without locking your elbows.|Come back slowly until you feel a stretch.", "lever chest press"],
  dbFly: ["Dumbbell fly", "chest", "chest", "dumbbell", "Lie on a bench with the dumbbells above your chest, palms facing.|Open your arms wide with a small bend in the elbows.|Bring them back together as if you're hugging a barrel."],
  dbPress: ["Dumbbell bench press", "chest", "chest", "dumbbell", "Lie back with a dumbbell in each hand at your chest.|Press up until the dumbbells nearly meet.|Lower for two seconds."],
  bench: ["Barbell bench press", "chest", "chest", "barbell", "Lie with your eyes under the bar, feet flat, shoulder blades squeezed together.|Lower the bar to the middle of your chest.|Press up and slightly back. Use a spotter or safety pins when it's heavy."],
  incline: ["Incline dumbbell press", "chest", "upper chest", "dumbbell", "Set the bench to about 30 degrees.|Press the dumbbells up over your upper chest.|Lower until your elbows are just below the bench.", "dumbbell incline bench press"],
  inclineBar: ["Incline barbell press", "chest", "upper chest", "barbell", "Set the bench to about 30 degrees.|Lower the bar to just under your collarbone.|Press up without lifting your hips.", "barbell incline bench press"],
  inclineFly: ["Incline dumbbell fly", "chest", "upper chest", "dumbbell", "Lie on a low incline, arms up, palms facing.|Open wide until you feel a stretch across your chest.|Close slowly and squeeze.", "dumbbell incline fly"],
  cableFly: ["Cable fly", "chest", "chest", "cable", "Stand between the cables with one foot forward.|Bring your hands together in front of your chest in a wide arc.|Let them open slowly.", "cable standing fly"],
  crossover: ["Cable crossover", "chest", "lower chest", "cable", "Set the cables high and lean slightly forward.|Pull down and across until your hands cross.|Hold for a second, then let go slowly.", "cable cross-over variation"],
  pullover: ["Dumbbell pullover", "chest", "chest", "dumbbell", "Lie on a bench holding one dumbbell above your chest with both hands.|Lower it behind your head with soft elbows.|Pull it back over your chest."],
  dip: ["Chest dip", "chest", "lower chest", "body weight", "Hold yourself up on parallel bars and lean forward.|Lower until your shoulders are level with your elbows.|Press back up without swinging."],
  // Back
  rowEasy: ["Bent-knee body row", "back", "upper back", "body weight", "Lie under a fixed bar at hip height, knees bent, feet flat.|Pull your chest to the bar.|Lower until your arms are straight.", "inverted row bent knees"],
  machineRow: ["Machine row", "back", "upper back", "leverage machine", "Sit with your chest against the pad.|Pull the handles back and squeeze your shoulder blades.|Let them return slowly.", "lever seated row"],
  pulldown: ["Lat pulldown", "back", "lats", "cable", "Hold the bar a little wider than your shoulders.|Pull it to the top of your chest, elbows down.|Let it rise until your arms are straight.", "cable pulldown"],
  hyper: ["Back extension", "back", "lower back", "body weight", "Rest your hips on the pad, feet held.|Bend forward with a flat back.|Come up until your body is straight, not further.", "hyperextension"],
  superman: ["Superman", "back", "lower back", "body weight", "Lie on your front with your arms stretched ahead.|Lift your arms, chest and legs a little off the floor.|Hold for two seconds, then lower.", null],
  dbRow: ["One-arm dumbbell row", "back", "upper back", "dumbbell", "Put one hand and knee on a bench, back flat.|Pull the dumbbell to your hip.|Lower slowly. Do all reps on one side, then swap.", "dumbbell one arm bent-over row"],
  cableRow: ["Seated cable row", "back", "upper back", "cable", "Sit tall with your knees soft.|Pull the handle to your belly button.|Reach forward without rounding your back.", "cable seated row"],
  straightArm: ["Straight-arm pulldown", "back", "lats", "cable", "Stand facing a high cable, arms nearly straight.|Push the bar down to your thighs in an arc.|Let it rise to eye level.", "cable straight arm pulldown"],
  shrug: ["Dumbbell shrug", "back", "traps", "dumbbell", "Stand tall with a dumbbell in each hand.|Lift your shoulders straight up towards your ears.|Hold for a second and lower. Don't roll them."],
  pullup: ["Pull-up", "back", "lats", "body weight", "Hang with your palms facing away.|Pull until your chin passes the bar.|Lower all the way under control. Use a band if you need to."],
  chinup: ["Chin-up", "back", "lats", "body weight", "Hang with your palms facing you.|Pull your chest towards the bar.|Lower until your arms are straight."],
  pendlay: ["Pendlay row", "back", "upper back", "barbell", "Bend until your back is nearly flat, bar on the floor.|Pull the bar fast to your lower chest.|Put it back on the floor every rep.", "barbell pendlay row"],
  tbar: ["T-bar row", "back", "upper back", "leverage machine", "Keep your chest up and your knees bent.|Pull the handles into your ribs.|Lower until your arms are straight.", "lever t bar row"],
  wideRow: ["Wide cable row", "back", "upper back", "cable", "Hold a wide bar and sit tall.|Pull it to your lower chest, elbows out.|Let your shoulders stretch forward, then go again.", "cable seated wide-grip row"],
  trapDead: ["Trap bar deadlift", "upper legs", "back and legs", "trap bar", "Stand in the middle of the bar, feet under your hips.|Grip, lift your chest, and push the floor away.|Stand tall, then lower with a flat back."],
  // Shoulders
  bandPress: ["Band shoulder press", "shoulders", "shoulders", "band", "Stand on the band with a handle at each shoulder.|Press straight up.|Lower slowly to your shoulders."],
  bandFront: ["Band front raise", "shoulders", "front shoulders", "band", "Stand on the band, hands at your thighs.|Lift your arms in front to shoulder height.|Lower slowly."],
  bandRear: ["Band pull to face", "shoulders", "rear shoulders", "band", "Fix the band at chest height and hold both ends.|Pull towards your face, elbows high.|Squeeze your shoulder blades, then let go slowly.", "band standing rear delt row"],
  lateral: ["Lateral raise", "shoulders", "side shoulders", "dumbbell", "Stand with a light dumbbell in each hand.|Lift out to the sides to shoulder height, elbows soft.|Lower for two seconds.", "dumbbell lateral raise"],
  front: ["Front raise", "shoulders", "front shoulders", "dumbbell", "Hold the dumbbells in front of your thighs.|Lift to eye level without leaning back.|Lower slowly.", "dumbbell front raise"],
  dbShoulder: ["Seated dumbbell press", "shoulders", "shoulders", "dumbbell", "Sit tall with the dumbbells at your ears.|Press up until your arms are nearly straight.|Lower to ear height.", "dumbbell seated shoulder press"],
  rearRow: ["Rope pull to face", "shoulders", "rear shoulders", "cable", "Set the rope at face height.|Pull it towards your eyes and spread the ends.|Pause, then return slowly.", "cable standing rear delt row (with rope)"],
  ohp: ["Seated barbell press", "shoulders", "shoulders", "barbell", "Sit with your back supported, bar at your collarbone.|Press up in a straight line.|Lower to your chin or just below.", "barbell seated overhead press"],
  kbPress: ["Double kettlebell press", "shoulders", "shoulders", "kettlebell", "Rest a kettlebell on each forearm at your shoulders.|Squeeze your glutes and press both up.|Bring them back to your shoulders with control.", "kettlebell two arm military press"],
  arnold: ["Arnold press", "shoulders", "shoulders", "dumbbell", "Start with your palms facing you at chin height.|Turn your palms out as you press up.|Turn back on the way down.", "dumbbell arnold press"],
  cableLat: ["Cable lateral raise", "shoulders", "side shoulders", "cable", "Stand side on to a low cable.|Lift your arm out to shoulder height.|Lower slowly. Finish one side, then swap.", "cable lateral raise"],
  reverseFly: ["Reverse fly machine", "shoulders", "rear shoulders", "leverage machine", "Sit facing the pad, arms out in front.|Open your arms wide.|Squeeze the back of your shoulders and return.", "lever seated reverse fly"],
  handstand: ["Handstand push-up", "shoulders", "shoulders", "body weight", "Kick up with your heels against a wall.|Lower until your head lightly touches a mat.|Press up. Do them with your feet on a chair if this is too much."],
  // Arms
  curl: ["Dumbbell curl", "upper arms", "biceps", "dumbbell", "Stand with your elbows at your sides.|Curl up while turning your palms to face you.|Lower all the way.", "dumbbell biceps curl"],
  hammer: ["Hammer curl", "upper arms", "biceps", "dumbbell", "Hold the dumbbells with your thumbs up.|Curl without moving your elbows.|Lower for two seconds.", "dumbbell hammer curl"],
  benchDip: ["Bench dip", "upper arms", "triceps", "body weight", "Hands on the edge of a bench behind you, knees bent.|Lower until your elbows are at 90 degrees.|Press up without shrugging.", "bench dip (knees bent)"],
  pushdown: ["Cable pushdown", "upper arms", "triceps", "cable", "Keep your elbows pinned to your sides.|Push the bar down until your arms are straight.|Let it rise to chest height."],
  rope: ["Rope pushdown", "upper arms", "triceps", "cable", "Hold the rope with your elbows at your sides.|Push down and pull the ends apart.|Rise slowly.", "cable pushdown (with rope attachment)"],
  ezCurl: ["EZ bar curl", "upper arms", "biceps", "ez barbell", "Hold the bar on the angled grips.|Curl to your chest with still elbows.|Lower all the way.", "ez barbell curl"],
  skull: ["Skull crusher", "upper arms", "triceps", "barbell", "Lie on a bench with the bar above your shoulders.|Bend only your elbows and lower it towards your forehead.|Straighten your arms.", "barbell lying triceps extension skull crusher"],
  concentration: ["Concentration curl", "upper arms", "biceps", "dumbbell", "Sit with your elbow against the inside of your thigh.|Curl the dumbbell to your shoulder.|Lower slowly. Swap arms after each set.", "dumbbell concentration curl"],
  diamond: ["Diamond push-up", "upper arms", "triceps", "body weight", "Make a diamond with your thumbs and first fingers under your chest.|Lower with your elbows close to your body.|Press up. Use your knees if you need to."],
  closeBench: ["Close-grip bench press", "upper arms", "triceps", "barbell", "Hold the bar at shoulder width.|Lower it to your lower chest with your elbows in.|Press up.", "barbell close-grip bench press"],
  barCurl: ["Barbell curl", "upper arms", "biceps", "barbell", "Stand tall, palms up, elbows still.|Curl to your chest without leaning back.|Lower all the way."],
  tricepDip: ["Triceps dip", "upper arms", "triceps", "body weight", "Hold yourself up on parallel bars, body upright.|Lower until your elbows are at 90 degrees.|Press up."],
  inclineCurl: ["Incline curl", "upper arms", "biceps", "dumbbell", "Sit back on a 45 degree bench, arms hanging.|Curl without bringing your elbows forward.|Lower for three seconds.", "dumbbell incline curl"],
  reverseCurl: ["EZ bar reverse curl", "upper arms", "forearms", "ez barbell", "Hold the bar with your palms facing down.|Curl to chest height, wrists straight.|Lower slowly.", "ez barbell reverse grip curl"],
  kickback: ["Triceps kickback", "upper arms", "triceps", "dumbbell", "Lean forward with your upper arm along your side.|Straighten your arm behind you.|Pause, then bend slowly.", "dumbbell kickback"],
  wrist: ["Wrist curl", "lower arms", "forearms", "barbell", "Rest your forearms on your thighs, palms up.|Let the bar roll to your fingers.|Curl it up with only your wrists.", "barbell wrist curl"],
  // Legs
  chairSquat: ["Chair squat", "upper legs", "thighs", "body weight", "Stand in front of a chair, feet shoulder width.|Sit back until you just touch it.|Stand up through your heels.", null],
  goblet: ["Goblet squat", "upper legs", "thighs", "dumbbell", "Hold one dumbbell upright against your chest.|Squat down between your knees, chest up.|Stand up through your whole foot.", "dumbbell goblet squat"],
  bridge: ["Glute bridge", "upper legs", "glutes", "body weight", "Lie on your back, knees bent, feet flat.|Lift your hips until your body is straight from knees to shoulders.|Squeeze for a second and lower.", "low glute bridge on floor"],
  split: ["Split squat", "upper legs", "thighs", "body weight", "Take a long step forward and stay there.|Lower your back knee towards the floor.|Push up through your front heel. Do both legs.", "split squats"],
  calf: ["Standing calf raise", "lower legs", "calves", "body weight", "Stand tall with a hand on a wall.|Rise onto your toes.|Lower slowly until your heels touch.", "bodyweight standing calf raise"],
  squat: ["Barbell squat", "upper legs", "thighs and glutes", "barbell", "Rest the bar across your upper back, feet shoulder width.|Sit down between your hips, chest up.|Drive up through your whole foot. Set the safety pins.", "barbell full squat"],
  dbRdl: ["Dumbbell Romanian deadlift", "upper legs", "hamstrings", "dumbbell", "Stand with the dumbbells at your thighs, knees soft.|Push your hips back and slide them down your legs.|Stand up when you feel your hamstrings stretch.", "dumbbell romanian deadlift"],
  legPress: ["Leg press", "upper legs", "thighs and glutes", "sled machine", "Feet shoulder width in the middle of the plate.|Lower until your knees are at 90 degrees, back flat on the pad.|Press without locking your knees.", "sled 45в° leg press"],
  lunge: ["Walking lunge", "upper legs", "thighs and glutes", "body weight", "Step forward and lower until both knees are at 90 degrees.|Push off and step straight into the next.|Count both legs."],
  legCurl: ["Lying leg curl", "upper legs", "hamstrings", "leverage machine", "Lie face down with the pad above your heels.|Curl your heels to your glutes.|Lower slowly.", "lever lying leg curl"],
  machineCalf: ["Machine calf raise", "lower legs", "calves", "leverage machine", "Stand with the balls of your feet on the edge.|Rise as high as you can and hold for a second.|Drop your heels below the edge.", "lever standing calf raise"],
  rdl: ["Romanian deadlift", "upper legs", "hamstrings", "barbell", "Hold the bar at your thighs with a flat back.|Push your hips back, bar close to your legs.|Stand tall and squeeze your glutes.", "barbell romanian deadlift"],
  hack: ["Hack squat", "upper legs", "thighs", "sled machine", "Shoulders under the pads, feet in the middle.|Lower as deep as you can with your heels down.|Press up without locking your knees.", "sled hack squat"],
  bulgarian: ["Bulgarian split squat", "upper legs", "thighs and glutes", "dumbbell", "Put your back foot on a bench, a dumbbell in each hand.|Lower until your front thigh is level.|Push up through your front heel. Do both legs.", "dumbbell single leg split squat"],
  legExt: ["Leg extension", "upper legs", "thighs", "leverage machine", "Sit with the pad just above your feet.|Straighten your legs and hold for a second.|Lower slowly.", "lever leg extension"],
  seatCurl: ["Seated leg curl", "upper legs", "hamstrings", "leverage machine", "Lock the pad above your knees.|Pull your heels under you.|Return slowly.", "lever seated leg curl"],
  seatCalf: ["Seated calf raise", "lower legs", "calves", "leverage machine", "Pads on your knees, toes on the edge.|Push up onto your toes.|Lower your heels as far as they go.", "lever seated calf raise"],
  jumpSquat: ["Jump squat", "upper legs", "thighs and glutes", "body weight", "Squat until your thighs are nearly level.|Jump as high as you can.|Land softly and go straight into the next."],
  frontSquat: ["Front squat", "upper legs", "thighs", "barbell", "Rest the bar on the front of your shoulders, elbows high.|Sit straight down, chest up.|Drive up without dropping your elbows.", "barbell front squat"],
  // Core
  dead: ["Dead bug", "waist", "deep core", "body weight", "Lie on your back, arms up, knees above your hips.|Lower one arm and the opposite leg, back pressed to the floor.|Return and swap sides."],
  crunch: ["Crunch", "waist", "abs", "body weight", "Lie with your knees bent, hands at your temples.|Lift your shoulders off the floor.|Lower slowly. Don't pull on your neck.", "crunch floor"],
  march: ["Bridge march", "waist", "core and glutes", "body weight", "Lift into a glute bridge.|Raise one knee without dropping your hips.|Put it down and swap.", "glute bridge march"],
  plank: ["Plank", "waist", "whole core", "body weight", "Rest on your forearms, elbows under your shoulders.|Make one straight line from head to heels.|Squeeze your glutes and keep breathing.", null],
  sidePlank: ["Side plank", "waist", "obliques", "body weight", "Rest on one forearm with your feet stacked.|Lift your hips into a straight line.|Reach your top arm to the ceiling. The timer tells you when to swap.", "bodyweight incline side plank"],
  twist: ["Russian twist", "waist", "obliques", "body weight", "Sit back with your heels just off the floor.|Turn your shoulders to touch the floor on each side.|Keep your chest up."],
  reverse: ["Reverse crunch", "waist", "lower abs", "body weight", "Lie back with your knees above your hips.|Curl your hips off the floor towards your chest.|Lower without swinging."],
  climber: ["Mountain climber", "waist", "core and lungs", "body weight", "Start at the top of a push-up.|Drive one knee to your chest, then the other.|Keep your hips low and find a rhythm."],
  hang: ["Hanging leg raise", "waist", "lower abs", "body weight", "Hang from a bar with straight arms.|Lift your legs to hip height without swinging.|Lower slowly. Bend your knees to make it easier."],
  wheel: ["Ab wheel rollout", "waist", "whole core", "wheel roller", "Kneel with the wheel under your shoulders.|Roll out as far as you can with a flat back.|Pull back with your abs.", "wheel rollerout"],
  plateTwist: ["Weighted Russian twist", "waist", "obliques", "weighted", "Sit back holding a plate at your chest.|Turn to tap it beside each hip.|Move your shoulders, not only your arms.", "weighted russian twist"],
  jackknife: ["Jackknife", "waist", "abs", "body weight", "Lie flat with your arms behind your head.|Lift your arms and legs to meet in the middle.|Lower without touching the floor.", "jackknife sit-up"],
  cableCrunch: ["Kneeling cable crunch", "waist", "abs", "cable", "Kneel under a high cable, rope beside your head.|Curl your elbows towards your knees.|Come up slowly.", "cable kneeling crunch"],
  vsit: ["V-sit hold", "waist", "abs", "body weight", "Balance on your seat with your legs and chest lifted.|Reach your arms beside your knees.|Hold it. Bend your knees if you shake too much.", "v-sit on floor"],
  // Stretches
  neck: ["Neck side stretch", "neck", "neck", "body weight", "Sit or stand tall with your shoulders down.|Let your ear drop towards your shoulder.|Breathe slowly. Don't pull on your head."],
  sideBend: ["Standing side stretch", "back", "sides and lats", "body weight", "Stand with your feet shoulder width apart.|Reach one arm up and lean over to the other side.|Keep your hips still and feel it down your side.", "standing lateral stretch"],
  chestOpen: ["Chest and shoulder stretch", "chest", "chest and front shoulders", "body weight", "Stand tall and hold your hands behind your back.|Draw your shoulder blades together.|Lift your hands a little until your chest opens.", "chest and front of shoulder stretch"],
  ham: ["Hamstring stretch", "upper legs", "back of the thigh", "body weight", "Put one foot a step ahead of you with that leg straight.|Bend at your hips with a flat back.|Stop when you feel the back of your thigh."],
  calfWall: ["Calf stretch at the wall", "lower legs", "calves", "body weight", "Put your hands on a wall and step one foot back.|Keep the back leg straight and its heel down.|Lean in until your calf pulls.", "calf stretch with hands against wall"],
  runner: ["Runner's stretch", "upper legs", "front of the hip", "body weight", "Take a long step forward and bend that knee.|Keep the back leg long and straight.|Sink your hips until the front of the back hip opens.", "runners stretch"],
  gluteSit: ["Seated glute stretch", "upper legs", "glutes", "body weight", "Sit down and cross one ankle over the other thigh.|Sit up tall.|Press the bent knee away gently."],
  lat: ["Kneeling lat stretch", "back", "lats", "body weight", "Kneel with your arms stretched above your head.|Lean slowly to one side.|Reach long through your fingertips."],
  lowBack: ["Seated lower back stretch", "back", "lower back", "body weight", "Sit on the edge of a chair, feet flat.|Fold forward from your hips.|Let your arms and head hang."],
  greatest: ["World's greatest stretch", "upper legs", "hips, back and shoulders", "body weight", "Step into a long lunge with your hands beside your front foot.|Turn your chest towards the front knee.|Reach that arm up and look at your hand.", "world greatest stretch"],
  quad: ["Side-lying thigh stretch", "upper legs", "front of the thigh", "body weight", "Lie on your side and hold your top foot.|Pull your heel towards your glutes.|Keep your knees together.", "lying (side) quads stretch"],
  butterfly: ["Butterfly stretch", "upper legs", "inner thighs", "body weight", "Sit with the soles of your feet together.|Hold your ankles and sit tall.|Let your knees sink towards the floor.", "butterfly yoga pose"],
  piriformis: ["Seated twist stretch", "upper legs", "glutes and lower back", "body weight", "Sit with one leg straight and cross the other foot over it.|Hug the raised knee.|Turn your chest towards it.", "seated piriformis stretch"],
  updog: ["Upward dog", "back", "stomach and chest", "body weight", "Lie on your front with your hands beside your ribs.|Straighten your arms and lift your chest.|Roll your shoulders back. Ease off if your lower back pinches.", "upward facing dog"],
  tri: ["Overhead triceps stretch", "upper arms", "triceps", "body weight", "Reach one hand down behind your neck.|Hold that elbow with your other hand.|Draw it gently behind your head."],
  // Cardio and whole body
  incWalk: ["Incline walk", "cardio", "heart and lungs", "treadmill", "Set the treadmill to a hill of 6 to 10 percent.|Walk fast enough to feel warm but still talk.|Don't hold on to the rails.", "walking on incline treadmill"],
  step: ["Side step touch", "cardio", "heart and lungs", "body weight", "Step to one side and bring your feet together.|Go back the other way.|Swing your arms and speed up as you warm up.", null],
  knee: ["Quick half squat", "cardio", "heart and legs", "body weight", "Stand with your feet shoulder width.|Bend a little and come straight back up.|Keep it light and quick.", "half knee bends (male)"],
  bike: ["Bike", "cardio", "heart and lungs", "stationary bike", "Set the seat so your knee stays slightly bent at the bottom.|Find a steady rhythm.|Add resistance when it feels easy.", "stationary bike walk"],
  bikeSprint: ["Bike sprint", "cardio", "heart and lungs", "stationary bike", "Add enough resistance to push against.|Go all out for the whole set.|Pedal lightly while you rest.", "stationary bike run v. 3"],
  skip: ["Jump rope", "cardio", "heart and calves", "rope", "Keep your elbows in and turn the rope with your wrists.|Take small jumps on the balls of your feet.|No rope? Do the same jumps without it."],
  star: ["Star jump", "cardio", "heart and lungs", "body weight", "Jump your feet out and your arms up.|Jump back together.|Land softly.", "star jump (male)"],
  highKnee: ["High knees", "cardio", "heart and lungs", "body weight", "Run on the spot.|Bring each knee to hip height.|Pump your arms.", "high knee against wall"],
  skater: ["Skater hop", "cardio", "heart and glutes", "body weight", "Hop sideways from one leg to the other.|Let the free leg swing behind you.|Land softly and hold for a moment.", "skater hops"],
  swing: ["Kettlebell swing", "upper legs", "glutes", "kettlebell", "Hinge at your hips and swing the kettlebell back between your legs.|Snap your hips forward so it floats to chest height.|Let it fall back and repeat. Your arms only hold on."],
  burpee: ["Burpee", "cardio", "whole body", "body weight", "Drop your hands down and jump your feet back.|Do a push-up.|Jump your feet in, then jump up with your arms high."],
  ropes: ["Battle ropes", "cardio", "shoulders and lungs", "battle ropes", "Hold an end in each hand, knees bent.|Make fast waves, one arm at a time.|Keep your chest up and don't stop.", "battling ropes"],
  slam: ["Ball slam", "cardio", "whole body", "medicine ball", "Lift the ball above your head on your toes.|Throw it at the floor as hard as you can.|Squat, pick it up and go again.", "medicine ball overhead slam"],
  tire: ["Tire flip", "upper legs", "whole body", "tire", "Squat with your chest against the tyre, hands under it.|Drive up with your legs.|Step in and push it over.", "tire flip"],
  thruster: ["Kettlebell thruster", "shoulders", "whole body", "kettlebell", "Hold a kettlebell at each shoulder and squat.|Stand up fast and press them above your head.|Bring them down as you squat again.", "kettlebell thruster"],
  bear: ["Bear crawl", "cardio", "whole body", "body weight", "Start on your hands and toes, knees just off the floor.|Crawl forward with the opposite hand and foot.|Keep your back flat enough to carry a cup of coffee."],
};
/** [move, sets, reps, rest]. A number ending in "s" is how long to hold it instead of how many to do, and "s each" is that long on each side. */
type Line = [string, number, number | `${number}s` | `${number}s each`, number];
type Plan = [name: string, line: string, moves: Line[]];
export const AREAS: { id: string; name: string; tone: string; plans: Record<Level, Plan> }[] = [
  { id: "full", name: "Full body", tone: "mint", plans: {
    easy: ["Whole-body hello", "One move for everything that works", [["goblet", 2, 10, 60], ["machinePress", 2, 12, 60], ["machineRow", 2, 12, 60], ["bridge", 2, 12, 45], ["dead", 2, 10, 45]]],
    medium: ["Everything once", "If you only train twice this week, do this", [["squat", 3, 8, 120], ["dbPress", 3, 10, 90], ["dbRow", 3, 10, 75], ["dbShoulder", 3, 10, 75], ["dbRdl", 3, 10, 90], ["plank", 3, "40s", 45]]],
    hard: ["Nothing left", "Eight big moves and no hiding", [["trapDead", 4, 5, 180], ["frontSquat", 4, 6, 150], ["bench", 4, 6, 150], ["pullup", 4, 8, 120], ["kbPress", 3, 8, 90], ["bulgarian", 3, 10, 90], ["slam", 3, 15, 60], ["burpee", 3, 12, 60]]] } },
  { id: "chest", name: "Chest", tone: "rose", plans: {
    easy: ["First press", "Learn to push without the fear", [["wallPush", 3, 10, 45], ["machinePress", 3, 12, 60], ["kneePush", 3, 8, 60], ["dbFly", 2, 12, 60]]],
    medium: ["Bench builder", "Heavy first, then chase the burn", [["bench", 4, 8, 120], ["incline", 3, 10, 90], ["cableFly", 3, 12, 60], ["push", 3, 12, 60], ["pullover", 3, 12, 60]]],
    hard: ["The big push", "Two heavy presses, then empty the tank", [["bench", 5, 5, 180], ["inclineBar", 4, 8, 120], ["dip", 3, 10, 90], ["inclineFly", 3, 12, 60], ["crossover", 3, 15, 45], ["archer", 3, 6, 60], ["clap", 3, 8, 60]]] } },
  { id: "back", name: "Back", tone: "blue", plans: {
    easy: ["Stand taller", "For everyone who sits all day", [["machineRow", 3, 12, 60], ["pulldown", 3, 12, 60], ["rowEasy", 2, 8, 60], ["hyper", 2, 12, 45]]],
    medium: ["Row and grow", "Pull from every angle", [["pulldown", 4, 10, 90], ["dbRow", 3, 10, 75], ["cableRow", 3, 12, 75], ["straightArm", 3, 12, 60], ["shrug", 3, 12, 60]]],
    hard: ["Grow wings", "Pull it off the floor, then pull yourself up", [["trapDead", 5, 5, 180], ["pullup", 4, 8, 120], ["pendlay", 4, 6, 120], ["tbar", 3, 10, 90], ["wideRow", 3, 12, 75], ["shrug", 3, 15, 60], ["hyper", 3, 15, 60]]] } },
  { id: "shoulders", name: "Shoulders", tone: "amber", plans: {
    easy: ["Loosen and lift", "Light bands, happy joints", [["bandPress", 3, 12, 45], ["lateral", 2, 10, 45], ["bandRear", 3, 12, 45]]],
    medium: ["Boulder basics", "Front, side and back, all in one go", [["dbShoulder", 4, 10, 90], ["lateral", 3, 12, 60], ["rearRow", 3, 12, 60], ["front", 3, 10, 60], ["shrug", 3, 12, 60]]],
    hard: ["Overhead club", "Put something heavy above your head", [["ohp", 5, 5, 150], ["kbPress", 4, 8, 90], ["arnold", 3, 10, 75], ["cableLat", 3, 15, 45], ["reverseFly", 3, 15, 45], ["handstand", 3, 5, 90]]] } },
  { id: "arms", name: "Arms", tone: "violet", plans: {
    easy: ["Sleeve starter", "Two for the front, two for the back", [["curl", 3, 10, 60], ["benchDip", 3, 8, 60], ["hammer", 2, 10, 60], ["pushdown", 3, 12, 60]]],
    medium: ["Ups and downs", "Curl, press, repeat", [["ezCurl", 3, 10, 75], ["skull", 3, 10, 75], ["hammer", 3, 10, 60], ["rope", 3, 12, 60], ["concentration", 2, 12, 45], ["diamond", 2, 10, 60]]],
    hard: ["Sleeve stretcher", "Eight rounds you'll feel when you brush your teeth", [["closeBench", 4, 6, 120], ["barCurl", 4, 8, 90], ["tricepDip", 3, 10, 75], ["inclineCurl", 3, 10, 60], ["skull", 3, 10, 60], ["reverseCurl", 3, 12, 60], ["kickback", 3, 15, 45], ["wrist", 3, 15, 45]]] } },
  { id: "legs", name: "Legs", tone: "blue", plans: {
    easy: ["Find your feet", "Stairs will feel shorter by Friday", [["chairSquat", 3, 10, 45], ["bridge", 3, 12, 45], ["split", 2, 8, 60], ["calf", 3, 15, 30]]],
    medium: ["Strong stairs", "A proper leg day you can still walk away from", [["squat", 4, 8, 120], ["dbRdl", 3, 10, 90], ["legPress", 3, 12, 90], ["lunge", 3, 12, 75], ["legCurl", 3, 12, 60], ["machineCalf", 4, 15, 45]]],
    hard: ["No excuses", "The one people skip. Not you", [["squat", 5, 5, 180], ["rdl", 4, 8, 120], ["hack", 4, 10, 120], ["bulgarian", 3, 10, 90], ["legExt", 3, 15, 60], ["seatCurl", 3, 12, 60], ["seatCalf", 4, 15, 45], ["jumpSquat", 3, 10, 60]]] } },
  { id: "hamstrings", name: "Hamstrings", tone: "violet", plans: {
    easy: ["Back of the leg", "The half of your legs you can't see in the mirror", [["bridge", 3, 12, 45], ["bandCurl", 3, 12, 45], ["walkout", 2, 6, 60], ["ham", 1, "20s each", 10]]],
    medium: ["Hinge and curl", "One big lift, then curl until they shake", [["rdl", 4, 8, 120], ["legCurl", 3, 12, 75], ["slRdl", 3, 10, 60], ["slideCurl", 3, 10, 60], ["longBridge", 3, "30s", 45]]],
    hard: ["Bulletproof", "Sprinters and footballers swear by the second one", [["rdl", 5, 5, 180], ["nordic", 4, 5, 120], ["seatCurl", 4, 10, 75], ["slRdl", 3, 10, 75], ["swing", 3, 15, 60], ["ballCurl", 3, 12, 60], ["slBridge", 3, 12, 45]]] } },
  { id: "core", name: "Core", tone: "amber", plans: {
    easy: ["Switch it on", "Wake up the muscles that hold you up", [["dead", 3, 10, 30], ["crunch", 3, 12, 30], ["march", 2, 12, 30], ["plank", 3, "20s", 30]]],
    medium: ["Middle ground", "Holds, twists and a fast finish", [["plank", 3, "40s", 30], ["twist", 3, 20, 30], ["reverse", 3, 12, 30], ["sidePlank", 2, "20s each", 30], ["climber", 3, "30s", 30]]],
    hard: ["Iron middle", "Hang, roll, fold and hold", [["hang", 4, 10, 60], ["wheel", 3, 10, 60], ["plateTwist", 3, 20, 45], ["jackknife", 3, 15, 45], ["cableCrunch", 3, 15, 45], ["vsit", 3, "25s", 30], ["plank", 3, "60s", 45]]] } },
  { id: "cardio", name: "Cardio", tone: "rose", plans: {
    easy: ["Warm and moving", "You should still be able to talk", [["incWalk", 1, "300s", 60], ["step", 3, "40s", 20], ["knee", 3, 12, 30], ["bike", 1, "300s", 0]]],
    medium: ["Skip and sweat", "Short bursts, short rests", [["skip", 4, "45s", 30], ["star", 3, "30s", 20], ["highKnee", 3, "30s", 20], ["skater", 3, "30s", 20], ["swing", 3, 15, 45], ["climber", 3, "30s", 30]]],
    hard: ["Lungs of steel", "Leave a puddle", [["burpee", 4, 12, 45], ["ropes", 4, "30s", 30], ["slam", 3, 12, 45], ["skip", 3, "60s", 30], ["tire", 3, 8, 60], ["thruster", 3, 12, 60], ["bear", 3, "30s", 30], ["bikeSprint", 5, "30s", 60]]] } },
  { id: "plyo", name: "Plyometrics", tone: "amber", plans: {
    easy: ["Learn to land", "Quiet feet first, height later", [["pogo", 3, "20s", 40], ["stick", 3, 5, 60], ["lineHop", 3, "20s", 40], ["powerSkip", 2, "30s", 45]]],
    medium: ["Spring loaded", "Few reps, full power, proper rests", [["boxJump", 4, 5, 90], ["broadJump", 3, 5, 90], ["bound", 3, 10, 75], ["splitJump", 3, 10, 75], ["jumpReach", 3, 6, 60]]],
    hard: ["Off the ground", "For legs that already jump every week", [["depthJump", 4, 5, 120], ["tuckJump", 4, 6, 90], ["broadJump", 4, 5, 90], ["singleHop", 3, 8, 75], ["clap", 3, 8, 75], ["slam", 3, 12, 60], ["jumpSquat", 3, 10, 75]]] } },
  { id: "stretch", name: "Stretch", tone: "violet", plans: {
    easy: ["Desk undo", "Five minutes to undo a day of sitting", [["neck", 1, "20s each", 10], ["sideBend", 1, "20s each", 10], ["chestOpen", 2, "20s", 10], ["ham", 1, "20s each", 10]]],
    medium: ["Rest day reset", "For the day after a heavy one", [["calfWall", 1, "30s each", 10], ["runner", 1, "30s each", 10], ["ham", 1, "30s each", 10], ["gluteSit", 1, "30s each", 10], ["lat", 1, "30s each", 10], ["lowBack", 2, "30s", 10]]],
    hard: ["Deep and slow", "Long holds, head to calves", [["greatest", 2, "30s each", 15], ["runner", 2, "45s each", 15], ["quad", 1, "45s each", 15], ["butterfly", 2, "45s", 15], ["piriformis", 1, "45s each", 15], ["updog", 2, "30s", 15], ["tri", 1, "30s each", 15], ["calfWall", 1, "45s each", 15]]] } },
  { id: "home", name: "No equipment", tone: "mint", plans: {
    easy: ["Living room start", "Quiet enough for the flat below", [["chairSquat", 3, 10, 45], ["wallPush", 3, 10, 45], ["bridge", 3, 12, 30], ["dead", 2, 10, 30], ["step", 3, "40s", 20]]],
    medium: ["Loadshedding circuit", "No power, no gym, no problem", [["push", 3, 12, 45], ["lunge", 3, 12, 45], ["widePush", 3, 10, 45], ["superman", 3, 12, 30], ["star", 3, "30s", 20], ["plank", 3, "40s", 30]]],
    hard: ["The floor is lava", "Your own weight is plenty", [["burpee", 4, 10, 45], ["declinePush", 4, 12, 60], ["jumpSquat", 4, 12, 45], ["archer", 3, 6, 60], ["split", 3, 12, 45], ["climber", 4, "40s", 20], ["jackknife", 3, 12, 30], ["vsit", 3, "25s", 30]]] } },
];

const exercise = ([key, sets, count, restSeconds]: Line): PlanExercise => {
  const [name, bodyPart, target, equipment, steps, photo] = M[key], timed = typeof count === "string", sides = timed && count.endsWith("each");
  return { id: `ready-${key}`, name, bodyPart, target, equipment, sets, reps: timed ? parseInt(count, 10) : count, restSeconds, instructions: steps.split("|"), ...(timed ? { timed, sides } : {}), ...(photo === null ? {} : { photo: photo ?? name.toLowerCase() }) };
};
export const READY: ReadyWorkout[] = AREAS.flatMap(({ id: area, plans }) => LEVELS.map(([level]) => { const [name, line, moves] = plans[level]; return { id: `ready-${area}-${level}`, area, level, name, line, exercises: moves.map(exercise) }; }));
export const readyWorkout = (id?: string) => READY.find(workout => workout.id === id);

const GEAR: Record<string, string> = { "leverage machine": "machines", "sled machine": "machines", dumbbell: "dumbbells", barbell: "barbell", "ez barbell": "EZ bar", "trap bar": "trap bar", cable: "cables", kettlebell: "kettlebells", band: "band", "stability ball": "exercise ball", weighted: "plate", "wheel roller": "ab wheel", "medicine ball": "medicine ball", rope: "skipping rope", "battle ropes": "battle ropes", tire: "tyre", treadmill: "treadmill", "stationary bike": "bike" };
/** What to have ready before starting, in the order it is used. */
export const gearNeeded = (exercises: { id?: string; equipment?: string }[]) => [...new Set(exercises.flatMap(item => [GEAR[item.equipment ?? ""], NEEDS[(item.id ?? "").replace(/^(ready|fitx)-/, "")]].filter(Boolean)))];
