import { BuiltBy } from "@/components/BrandName";
import { useState, useRef, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useBrand } from "@/contexts/SiteSettingsContext";
import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import AccountSecurity from "@/components/settings/AccountSecurity";
import NoticeChoices from "@/components/settings/NoticeChoices";
import PushNotifications from "@/components/settings/PushNotifications";
import { syncPushPreferences } from "@/lib/pushNotifications";
import { motion } from "framer-motion";
import { doc, setDoc, getDoc, writeBatch } from "@/lib/data/firestore";
import { cleanMemberName } from "@/lib/member-identity";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { ACTIVITY_LEVELS, activityFor, FITNESS_GOALS, goalId, savedGoal } from "@/lib/goals";
import { kgToLbs, profileCm, profileKg, readBodyWeight, readHeight, showHeight, type UnitSystem } from "@/lib/units";
import { db, storage } from "@/lib/firebase";
import { toast } from "sonner";
import {
  Camera, User, Ruler, Bell, Palette, LogOut,
  Save, Loader2, ChevronDown, Moon, Sun, Shield,
  SlidersHorizontal, Copy, ChevronRight,
} from "lucide-react";


const GENDERS = ["Male", "Female", "Non-binary", "Prefer not to say"];

interface ProfileData {
  name: string;
  greetingName: string;
  photoURL: string;
  gender: string;
  dob: string;
  height: string;
  weight: string;
  goal: string;
  activityLevel: string;
  daysPerWeek: number;
  units: "metric" | "imperial";
  heightUnit?: "cm" | "ft";
  weightUnit?: "kg" | "lbs";
  goalType?: string;
  notifications: {
    workoutReminders: boolean;
    challengeAlerts: boolean;
    progressUpdates: boolean;
    weeklyReport: boolean;
  };
  theme: "dark" | "light";
}

const defaultProfile: ProfileData = {
  name: "",
  greetingName: "",
  photoURL: "",
  gender: "",
  dob: "",
  height: "",
  weight: "",
  goal: "",
  activityLevel: "",
  daysPerWeek: 3,
  units: "metric",
  notifications: {
    workoutReminders: true,
    challengeAlerts: true,
    progressUpdates: true,
    weeklyReport: false,
  },
  theme: "dark",
};

/** Saved height and weight, written in the units the member reads. */
function bodyIn(units: UnitSystem, saved: Parameters<typeof profileCm>[0]) {
  const cm = profileCm(saved), kg = profileKg(saved);
  return { height: cm === null ? "" : showHeight(cm, units), weight: kg === null ? "" : String(Math.round((units === "imperial" ? kgToLbs(kg) : kg) * 10) / 10) };
}

function SectionHeader({ label, desc }: { label: string; desc: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-sm font-bold uppercase tracking-widest text-primary/80 mb-0.5">{label}</h2>
      <p className="text-xs text-muted-foreground">{desc}</p>
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</label>
      {children}
    </div>
  );
}

function TextInput({ value, onChange, placeholder, type = "text", id, maxLength }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string; id?: string; maxLength?: number;
}) {
  return (
    <input
      id={id}
      maxLength={maxLength}
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full px-4 py-3 rounded-xl bg-secondary border border-border text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm transition-all"
    />
  );
}

function SelectInput({ value, onChange, options }: {
  value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full px-4 py-3 rounded-xl bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm appearance-none cursor-pointer transition-all pr-10"
      >
        <option value="">Select...</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
    </div>
  );
}

function SaveButton({ onClick, saving, saved }: { onClick: () => void; saving: boolean; saved: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={saving}
      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-bg text-primary-foreground text-sm font-semibold hover:opacity-90 active:scale-[0.97] transition-all disabled:opacity-60 shadow-lg shadow-primary/20"
    >
      {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
      {saving ? "Saving..." : saved ? "Saved!" : "Save Changes"}
    </button>
  );
}

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const { user, userProfile, logout, refreshProfile } = useAuth();
  const uid = user?.uid;
  const brand = useBrand();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<ProfileData>(defaultProfile);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [metricsSaving, setMetricsSaving] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);
  const [appearanceSaving, setAppearanceSaving] = useState(false);
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setLoading(true);
    getDoc(doc(db, "users", uid, "profile", "data")).then(snap => {
      if (cancelled) return;
      if (snap.exists()) {
        const data = snap.data();
        const units: UnitSystem = data.units === "imperial" ? "imperial" : "metric";
        setProfile({
          ...defaultProfile,
          ...data,
          units, ...bodyIn(units, data),
          goal: savedGoal(data), activityLevel: data.activityLevel || activityFor(data.daysPerWeek),
          notifications: { ...defaultProfile.notifications, ...(data.notifications || {}) },
        });
        if (data.theme === "light" || data.theme === "dark") setTheme(data.theme);
      } else setProfile(defaultProfile);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      toast.error("Your settings could not load. Reconnect and try again.");
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [uid, setTheme]);

  const set = (key: keyof ProfileData) => (value: any) =>
    setProfile(prev => ({ ...prev, [key]: value }));

  const [metricsErrors, setMetricsErrors] = useState<{ height?: string; weight?: string }>({});
  /** Reads what is typed. Empty boxes are left as they were saved. */
  const readBody = (units: UnitSystem) => {
    const height = profile.height.trim() ? readHeight(profile.height, units) : null, weight = profile.weight.trim() ? readBodyWeight(profile.weight, units) : null;
    setMetricsErrors({ height: height && "error" in height ? height.error : undefined, weight: weight && "error" in weight ? weight.error : undefined });
    if ((height && "error" in height) || (weight && "error" in weight)) return null;
    return { ...(height && "cm" in height ? { height: String(height.cm), heightUnit: "cm" as const } : {}), ...(weight && "kg" in weight ? { weight: String(weight.kg), weightUnit: "kg" as const } : {}) };
  };
  const changeUnits = (units: UnitSystem) => setProfile(prev => {
    if (prev.units === units) return prev;
    const height = readHeight(prev.height, prev.units), weight = readBodyWeight(prev.weight, prev.units);
    return { ...prev, units, ...bodyIn(units, { height: "cm" in height ? height.cm : "", weight: "kg" in weight ? weight.kg : "" }) };
  });

  const saveSection = async (section: string, setSaving: (v: boolean) => void, data: Partial<ProfileData>) => {
    if (!user) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "users", user.uid, "profile", "data"), data, { merge: true });
      const mirror: Partial<ProfileData> = {};
      if ("name" in data) mirror.name = data.name;
      if ("photoURL" in data) mirror.photoURL = data.photoURL;
      if (Object.keys(mirror).length) batch.set(doc(db, "users", user.uid), mirror, { merge: true });
      await batch.commit();
      await refreshProfile();
      if (section === "notif" && data.notifications) {
        await syncPushPreferences(data.notifications as unknown as Record<string, boolean>).catch(() => undefined);
      }
      setSavedSection(section);
      toast.success("Changes saved");
      setTimeout(() => setSavedSection(null), 2500);
    } catch {
      toast.error("Failed to save — please try again");
    } finally {
      setSaving(false);
    }
  };


  const handlePhotoClick = () => fileInputRef.current?.click();

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    if (!chosen || !user) return;
    setPhotoUploading(true);
    try {
      const file = await shrinkPhoto(chosen, 512);
      if (file.size > 5 * 1024 * 1024) { toast.error("Photo must be under 5MB"); return; }
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const storageRef = ref(storage, `users/${user.uid}/avatar.${ext}`);
      await uploadBytes(storageRef, file, { contentType: file.type || "image/jpeg" });
      const baseUrl = await getDownloadURL(storageRef);
      const url = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}v=${Date.now()}`;
      const newProfile = { ...profile, photoURL: url };
      setProfile(newProfile);
      await setDoc(doc(db, "users", user.uid, "profile", "data"), { photoURL: url }, { merge: true });
      await setDoc(doc(db, "users", user.uid), { photoURL: url }, { merge: true });

      await refreshProfile();
      toast.success("Profile photo updated");
    } catch (err: any) {
      console.error("[avatar upload]", err);
      toast.error(err?.code === "storage/unauthorized"
        ? "Your photo could not be uploaded. Please contact support."
        : "Photo upload failed — check the storage bucket name in firebase.ts.");
    } finally {
      setPhotoUploading(false);
      e.target.value = "";
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const [params] = useSearchParams();
  const [tab, setTab] = useState<"profile" | "metrics" | "prefs" | "notif" | "appearance" | "account">(["prefs", "notif"].includes(params.get("section") ?? "") ? params.get("section") as "prefs" | "notif" : "profile");


  const initials = profile.name ? profile.name.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2)
    : user?.email?.[0]?.toUpperCase() || "U";

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 size={28} className="animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  const SECTIONS = [
    { key: "profile", label: "Profile", icon: User },
    { key: "metrics", label: "Body metrics", icon: Ruler },
    { key: "prefs", label: "Preferences", icon: SlidersHorizontal },
    { key: "notif", label: "Notifications", icon: Bell },
    { key: "appearance", label: "Appearance", icon: Palette },
    { key: "account", label: "Account", icon: Shield },
  ] as const;

  const memberCode = (userProfile as any)?.memberCode as string | undefined;

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 pb-24">
        <div className="mb-6"><MemberPageHeader eyebrow="Made for you" title="Your journey, your way." description="Keep your profile up to date and make your training, nutrition and app preferences fit your life.">
          <div className="member-card p-4 flex items-center gap-3"><span className="member-avatar !w-12 !h-12">{userProfile?.photoURL ? <img src={userProfile.photoURL} alt="" /> : (userProfile?.name || "A")[0].toUpperCase()}</span><div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate">{userProfile?.name || user?.displayName || "Your profile"}</p><p className="text-xs text-muted-foreground truncate mt-1">{user?.email}</p></div><span className="hidden sm:inline-flex text-[11px] text-primary rounded-full bg-primary/10 px-3 py-1.5">Personal workspace</span></div>
        </MemberPageHeader></div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] md:grid-cols-[220px_minmax(0,1fr)] gap-5 md:gap-8 items-start">
          {/* SECTION RAIL */}
          <nav aria-label="Profile sections" className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible md:sticky md:top-24 -mx-1 px-1 pb-1">
            {SECTIONS.map(s => {
              const active = tab === s.key;
              return (
                <button
                  key={s.key}
                  aria-pressed={active}
                  onClick={() => setTab(s.key)}
                  className={`relative shrink-0 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                    active ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                  }`}
                >
                  <s.icon size={15} />
                  <span className="whitespace-nowrap">{s.label}</span>
                  {active && (
                    <ChevronRight size={14} className="ml-auto hidden md:block opacity-60" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* PANEL */}
          <motion.div className="min-w-0" key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            {tab === "profile" && (
              <section>
                <SectionHeader label="Profile" desc={`Your public identity across ${brand.name}`} />
                <div className="glass-card p-6 space-y-6">
                  <div className="flex items-center gap-5">
                    <div className="relative flex-shrink-0">
                      <div
                        onClick={handlePhotoClick}
                        className="w-20 h-20 rounded-2xl overflow-hidden cursor-pointer group relative bg-secondary border-2 border-border hover:border-primary/50 transition-all"
                      >
                        {profile.photoURL ? (
                          <img src={profile.photoURL} alt="Profile" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full gradient-bg flex items-center justify-center text-2xl font-black text-primary-foreground">
                            {initials}
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          {photoUploading
                            ? <Loader2 size={18} className="text-white animate-spin" />
                            : <Camera size={18} className="text-white" />}
                        </div>
                      </div>
                      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
                    </div>
                    <div>
                      <button
                        onClick={handlePhotoClick}
                        disabled={photoUploading}
                        className="min-h-10 text-sm font-semibold text-primary hover:text-primary/80 transition-colors disabled:opacity-50"
                      >
                        {photoUploading ? "Uploading..." : "Change photo"}
                      </button>
                      <p className="text-xs text-muted-foreground mt-1">JPG, PNG or WebP · max 5MB</p>
                      <p className="text-xs text-muted-foreground">{user?.email}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Display Name" htmlFor="profile-name">
                      <TextInput id="profile-name" maxLength={80} value={profile.name} onChange={set("name")} placeholder="Your name" />
                    </Field>
                    <Field label="Gender">
                      <SelectInput value={profile.gender} onChange={set("gender")} options={GENDERS} />
                    </Field>
                  </div>

                  <Field label="Greeting name (optional)" htmlFor="profile-greeting-name">
                    <TextInput id="profile-greeting-name" maxLength={40} value={profile.greetingName} onChange={set("greetingName")} placeholder="What should we call you?" />
                    <p className="text-xs text-muted-foreground">Your Today welcome uses this name, or your display name when left blank.</p>
                  </Field>

                  <div className="flex justify-end">
                    <SaveButton
                      onClick={() => saveSection("profile", setProfileSaving, {
                        name: cleanMemberName(profile.name), greetingName: cleanMemberName(profile.greetingName), gender: profile.gender, photoURL: profile.photoURL,
                      })}
                      saving={profileSaving}
                      saved={savedSection === "profile"}
                    />
                  </div>
                </div>
              </section>
            )}

            {tab === "metrics" && (
              <section>
                <SectionHeader label="Body Metrics" desc="Used to personalise your workouts and track progress" />
                <div className="glass-card p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Date of Birth">
                      <TextInput type="date" value={profile.dob} onChange={set("dob")} />
                    </Field>
                    <Field label={`Height (${profile.units === "metric" ? "cm" : "ft/in"})`}>
                      <TextInput value={profile.height} onChange={set("height")} placeholder={profile.units === "metric" ? "e.g. 178" : "e.g. 5'10\""} />
                      {metricsErrors.height && <p role="alert" className="text-xs text-destructive">{metricsErrors.height}</p>}
                    </Field>
                    <Field label={`Weight (${profile.units === "metric" ? "kg" : "lbs"})`}>
                      <TextInput value={profile.weight} onChange={set("weight")} placeholder={profile.units === "metric" ? "e.g. 80" : "e.g. 176"} />
                      {metricsErrors.weight && <p role="alert" className="text-xs text-destructive">{metricsErrors.weight}</p>}
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <SaveButton
                      onClick={() => { const body = readBody(profile.units); if (body) void saveSection("metrics", setMetricsSaving, { dob: profile.dob, ...body }); }}
                      saving={metricsSaving}
                      saved={savedSection === "metrics"}
                    />
                  </div>
                </div>
              </section>
            )}

            {tab === "prefs" && (
              <section>
                <SectionHeader label="Fitness Preferences" desc="Shape your plans and progress tracking" />
                <div className="glass-card p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Primary Goal">
                      <SelectInput value={profile.goal} onChange={set("goal")} options={FITNESS_GOALS.map(goal => goal.label)} />
                    </Field>
                    <Field label="Activity Level">
                      <SelectInput value={profile.activityLevel} onChange={set("activityLevel")} options={ACTIVITY_LEVELS} />
                    </Field>
                  </div>

                  <Field label="Weekly training target" htmlFor="profile-training-target">
                    <select id="profile-training-target" className="admin-select" value={profile.daysPerWeek} onChange={event => set("daysPerWeek")(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6, 7].map(days => <option key={days} value={days}>{days} session{days > 1 ? "s" : ""} per week</option>)}</select>
                    <p className="text-xs text-muted-foreground">Updates your weekly focus on Today. Choose a pace that works for you.</p>
                  </Field>

                  <Field label="Units">
                    <div className="flex gap-3">
                      {(["metric", "imperial"] as const).map(u => (
                        <button
                          key={u}
                          onClick={() => changeUnits(u)}
                          className={`flex-1 py-3 rounded-xl text-sm font-semibold capitalize border transition-all ${
                            profile.units === u
                              ? "gradient-bg text-primary-foreground border-transparent shadow-lg shadow-primary/20"
                              : "bg-secondary border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {u === "metric" ? "Metric (kg, cm)" : "Imperial (lbs, ft)"}
                        </button>
                      ))}
                    </div>
                  </Field>

                  <div className="flex justify-end">
                    <SaveButton
                      onClick={() => saveSection("prefs", setPrefSaving, {
                        goal: profile.goal, ...(goalId(profile.goal) ? { goalType: goalId(profile.goal) } : {}), activityLevel: profile.activityLevel, units: profile.units, daysPerWeek: profile.daysPerWeek,
                      })}
                      saving={prefSaving}
                      saved={savedSection === "prefs"}
                    />
                  </div>
                </div>
              </section>
            )}

            {tab === "notif" && (
              <section>
                <SectionHeader label="Notifications" desc="Choose what shows under the bell, and what reaches this phone" />
                <div className="glass-card mb-4 px-5 py-1"><NoticeChoices /></div>
                <div className="glass-card px-5 py-1">
                  <PushNotifications preferences={profile.notifications as unknown as Record<string, boolean>} />
                </div>
                <p className="mt-3 text-xs text-muted-foreground">News from {brand.name}, messages from support and your coach, and anything about your plan always show under the bell. Turn on phone notifications to get news when the app is closed too.</p>
              </section>
            )}

            {tab === "appearance" && (
              <section>
                <SectionHeader label="Appearance" desc="Switch between light and dark across the whole app" />
                <div className="glass-card p-5">
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      { val: "dark", icon: Moon, label: "Dark", hint: "Low-light focus" },
                      { val: "light", icon: Sun, label: "Light", hint: "Bright and clean" },
                    ] as const).map(({ val, icon: Icon, label, hint }) => (
                      <button
                        key={val}
                        onClick={() => { set("theme")(val); setTheme(val); }}
                        className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${
                          theme === val
                            ? "border-primary bg-primary/10 shadow-lg shadow-primary/10"
                            : "bg-secondary border-border hover:border-primary/40"
                        }`}
                      >
                        <span className={`p-2 rounded-lg ${theme === val ? "gradient-bg text-primary-foreground" : "bg-background text-muted-foreground"}`}>
                          <Icon size={16} />
                        </span>
                        <span>
                          <span className="block text-sm font-semibold">{label}</span>
                          <span className="block text-xs text-muted-foreground">{hint}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end mt-4">
                    <SaveButton
                      onClick={() => saveSection("appearance", setAppearanceSaving, { theme })}
                      saving={appearanceSaving}
                      saved={savedSection === "appearance"}
                    />
                  </div>
                </div>
              </section>
            )}

            {tab === "account" && (
              <section>
                <SectionHeader label="Account" desc="Manage your account and security" />
                <div className="glass-card divide-y divide-border overflow-hidden">
                  <div className="flex min-w-0 items-start gap-3 px-4 py-4 sm:px-5">
                    <div className="shrink-0 rounded-xl bg-secondary p-2.5">
                      <Shield size={17} className="text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">Signed in as</p>
                      <p className="mt-0.5 break-all text-xs text-muted-foreground">{user?.email}</p>
                    </div>
                  </div>

                  {memberCode && (
                    <div className="flex min-w-0 items-start gap-3 px-4 py-4 sm:px-5">
                      <div className="shrink-0 rounded-xl bg-secondary p-2.5">
                        <User size={17} className="text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">Member ID</p>
                        <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">{memberCode}</p>
                      </div>
                      <button
                        onClick={() => { navigator.clipboard?.writeText(memberCode); toast.success("Member ID copied"); }}
                        className="shrink-0 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        aria-label="Copy member ID"
                      >
                        <Copy size={15} />
                      </button>
                    </div>
                  )}

                  <AccountSecurity />

                  <Link to="/support" className="flex w-full min-w-0 items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-primary/5 group sm:px-5">
                    <div className="shrink-0 rounded-xl bg-primary/10 p-2.5 transition-colors group-hover:bg-primary/15">
                      <Shield size={17} className="text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Help &amp; Support</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Open a ticket — we reply in-app</p>
                    </div>
                  </Link>

                  <button onClick={handleLogout} className="flex w-full min-w-0 items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-destructive/10 group sm:px-5">
                    <div className="shrink-0 rounded-xl bg-destructive/10 p-2.5 transition-colors group-hover:bg-destructive/15">
                      <LogOut size={17} className="text-destructive" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-destructive">Sign Out</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">You'll need to sign in again to access your data</p>
                    </div>
                  </button>
                </div>
                <BuiltBy className="mt-6 text-center" />
              </section>
            )}
          </motion.div>
        </div>
      </div>
    </AppLayout>
  );
}

