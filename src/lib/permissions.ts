export type AdminRole = "admin" | "moderator" | "staff" | "coach" | "readonly";
export type AdminSection =
  | "overview"
  | "users"
  | "content"
  | "coaching"
  | "community"
  | "activity"
  | "announcements"
  | "support"
  | "reports"
  | "money"
  | "brand"
  | "features"
  | "settings";
export type Capability =
  | "manage-system"
  | "manage-roles"
  | "moderate-members"
  | "publish-content"
  | "publish-announcements"
  | "reply-support"
  | "coach-members";

/** Every page a role can open, in menu order. The first one is that role's own home. */
export const ROLE_SECTIONS: Record<AdminRole, AdminSection[]> = {
  admin: ["overview", "users", "coaching", "community", "support", "announcements", "content", "money", "reports", "features", "brand", "activity", "settings"],
  moderator: ["overview", "community", "users", "support", "activity"],
  // Support staff and analysts start straight in their inbox or their charts, so those have no second page.
  staff: ["overview", "announcements"],
  coach: ["overview", "coaching", "content", "community"],
  readonly: ["overview", "activity"],
};
/** The administrator's menu is long enough to need headings. */
export const ADMIN_GROUPS: { label: string; sections: AdminSection[] }[] = [
  { label: "", sections: ["overview"] },
  { label: "People", sections: ["users", "coaching", "community", "support", "announcements"] },
  { label: "Business", sections: ["money", "features", "reports"] },
  { label: "The app", sections: ["brand", "content", "activity", "settings"] },
];
const ROLE_CAPABILITIES: Record<AdminRole, Capability[]> = {
  admin: [
    "manage-system",
    "manage-roles",
    "moderate-members",
    "publish-content",
    "publish-announcements",
    "reply-support",
    "coach-members",
  ],
  moderator: ["moderate-members", "reply-support"],
  staff: ["reply-support"],
  coach: ["publish-content", "coach-members"],
  readonly: [],
};
export const ROLE_META: Record<AdminRole, { label: string; workspace: string; blurb: string }> = {
  admin: { label: "Administrator", workspace: "Control room", blurb: "Runs everything: members, team, money, plans, brand and content." },
  moderator: { label: "Moderator", workspace: "Community desk", blurb: "Reviews reported posts and messages, answers tickets and can suspend members." },
  staff: { label: "Support staff", workspace: "Support desk", blurb: "Answers support tickets and reads team announcements." },
  coach: { label: "Coach", workspace: "Coaching studio", blurb: "Looks after their own members: programmes, check-ins, classes and groups." },
  readonly: { label: "Analyst", workspace: "Insights desk", blurb: "Sees sign-ups, activity and reports. Can't change anything." },
};
export const SECTION_PATH: Record<AdminSection, string> = {
  overview: "/admin",
  users: "/admin/users",
  content: "/admin/content",
  coaching: "/admin/coaching",
  community: "/admin/community",
  activity: "/admin/activity",
  announcements: "/admin/announcements",
  support: "/admin/support",
  reports: "/admin/reports",
  money: "/admin/money",
  brand: "/admin/brand",
  features: "/admin/features",
  settings: "/admin/settings",
};
export function isAdminRole(value: unknown): value is AdminRole {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ROLE_SECTIONS, value)
  );
}
export function canAccess(role: AdminRole | null, section: AdminSection) {
  return !!role && ROLE_SECTIONS[role].includes(section);
}
export function canPerform(role: AdminRole | null, capability: Capability) {
  return !!role && ROLE_CAPABILITIES[role].includes(capability);
}
export function canWrite(role: AdminRole | null) {
  return !!role && ROLE_CAPABILITIES[role].length > 0;
}
export function canManageSystem(role: AdminRole | null) {
  return canPerform(role, "manage-system");
}
export function landingPath(role: AdminRole | null) {
  return role ? SECTION_PATH[ROLE_SECTIONS[role][0]] : "/dashboard";
}
