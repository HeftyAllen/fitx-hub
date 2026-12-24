interface Member { createdAt?: any; lastLoginAt?: any; onboardingCompleted?: boolean; [field: string]: any }
const WEEK = 7 * 864e5;
const within = (time: any, now: number) => { const at = (time?.toDate?.() ?? (time ? new Date(time) : null))?.getTime(); return at >= now - WEEK; };
export const joinedThisWeek = (member: Member) => within(member.createdAt, Date.now());
/** Last seen is saved each time someone opens the app. */
export const activeThisWeek = (member: Member) => within(member.lastLoginAt, Date.now());
export const setupUnfinished = (member: Member) => member.onboardingCompleted === false;
