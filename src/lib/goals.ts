/** One list of goals for sign-up and Settings. The id drives the calorie maths, the label is what people see. */
export const FITNESS_GOALS = [
  { id: "muscle", label: "Build Muscle", icon: "🏋️" },
  { id: "lose", label: "Lose Weight", icon: "🔥" },
  { id: "flex", label: "Improve Flexibility", icon: "🧘" },
  { id: "endurance", label: "Increase Endurance", icon: "🏃" },
  { id: "maintain", label: "Maintain Weight", icon: "⚖️" },
  { id: "general", label: "General Fitness", icon: "💪" },
] as const;
export const ACTIVITY_LEVELS = ["Sedentary", "Lightly Active", "Moderately Active", "Very Active", "Elite Athlete"];
// Names the Settings page used before both pages shared one list.
const EARLIER: Record<string, string> = { "Improve Endurance": "endurance", "Stay Active": "general", "Athletic Performance": "general", "General Health": "general" };
export const goalLabel = (id?: string) => FITNESS_GOALS.find(goal => goal.id === id)?.label ?? "";
export const goalId = (label?: string) => FITNESS_GOALS.find(goal => goal.label === label)?.id ?? (label ? EARLIER[label] : undefined);
/** The goal chosen at sign-up, or the one saved in Settings by an older version. */
export const savedGoal = (profile: { goal?: string; goalType?: string }) => goalLabel(profile.goalType) || goalLabel(goalId(profile.goal));
/** Same steps as the calorie maths uses for training days, so the two never disagree. */
export function activityFor(daysPerWeek?: number) {
  const days = Number(daysPerWeek) || 3;
  return days <= 2 ? "Lightly Active" : days <= 4 ? "Moderately Active" : days <= 6 ? "Very Active" : "Elite Athlete";
}
