import { countOf } from "./units";

/** How many workout plans of their own someone keeps on Free. Plans from a coach never count. */
export const FREE_PLANS = 4;
export const ownPlans = (plans: { source?: string }[]) => plans.filter(plan => !plan.source).length;
export const PLANS_FULL = { title: `You have ${countOf(FREE_PLANS, "plan")}`, text: `That's as many as Free saves. You can change or delete one to make room, and plans from a coach don't count. Everything you have stays.` };

/** How far back Free looks. Older things stay saved and come back with a paid plan. */
export const HISTORY_DAYS = 90;
export const historyFrom = (now = Date.now()) => now - HISTORY_DAYS * 864e5;
export const OLDER = { title: "This is further back than 3 months", text: "Free shows your last 3 months. Everything older is still saved, and you can download all of it on your Progress page." };
