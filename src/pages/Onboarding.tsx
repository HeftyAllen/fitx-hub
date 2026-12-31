import { waitingInvitation } from "@/lib/coach-codes";
import { useState, useMemo, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { useBrand } from "@/contexts/SiteSettingsContext";
import logo from "@/assets/mascot-small.webp";
import { ChevronRight, ChevronLeft, Check, Flame, Beef, Wheat, Droplets } from "lucide-react";
import { computeTargets, PACE_OPTIONS } from "@/lib/nutrition";
import { basicProfileErrors, firstIncompleteStep, onboardingDraftKey, onboardingSaveError, parseMeasurement, readOnboardingDraft, type OnboardingProfile } from "@/lib/onboarding";
import { saveOnboardingProfile } from "@/lib/onboarding-save";
import { FITNESS_GOALS, goalLabel } from "@/lib/goals";
import { logActivity } from "@/lib/activity";
import { LEGAL_VERSION } from "@/lib/legal";
import { Mascot } from "@/components/BrandName";

const NUTRITION_PREFS: { id: OnboardingProfile["nutritionPreference"]; label: string; sub: string }[] = [
  { id: "balanced",     label: "Balanced",      sub: "30P / 40C / 30F" },
  { id: "high-protein", label: "High Protein",  sub: "40P / 35C / 25F" },
  { id: "low-carb",     label: "Low Carb",      sub: "35P / 20C / 45F" },
  { id: "high-carb",    label: "High Carb",     sub: "25P / 55C / 20F" },
  { id: "higher-fat",   label: "Higher Fat",    sub: "25P / 30C / 45F" },
];

const DIETS = ["None", "Vegetarian", "Vegan", "Keto", "Paleo", "Gluten-Free", "Dairy-Free", "High Protein"];
const EQUIPMENT = ["Full Gym", "Home Gym", "Dumbbells Only", "Resistance Bands", "Bodyweight Only", "Outdoor"];

export default function Onboarding() {
  const { user, userProfile, refreshProfile, logout } = useAuth();
  const [draft] = useState(() => readOnboardingDraft(user!.uid, userProfile?.name || user?.displayName || ""));
  const [step, setStep] = useState(draft.step);
  const [agreed, setAgreed] = useState(draft.agreed);
  const [profile, setProfile] = useState(draft.profile);
  const [saving, setSaving] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [saveError, setSaveError] = useState("");
  const finishing = useRef(false);
  const brand = useBrand(logo);
  const navigate = useNavigate();
  const totalSteps = 8;

  useEffect(() => {
    if (!user) return;
    try { sessionStorage.setItem(onboardingDraftKey(user.uid), JSON.stringify({ version: 1, step, agreed, profile })); } catch { /* Storage may be blocked; keep the current form usable. */ }
  }, [user, step, agreed, profile]);

  const update = <K extends keyof OnboardingProfile>(field: K, value: OnboardingProfile[K]) => { setSaveError(""); setProfile((p) => ({ ...p, [field]: value })); };
  // What was typed in the other unit, so switching there and back gives exactly the same number.
  const typed = useRef<Partial<Record<"height" | "weight", { from: string; shown: string }>>>({});
  const switchUnit = (field: "height" | "weight") => {
    const before = profile[field], memory = typed.current[field];
    if (memory && memory.shown === before) {
      typed.current[field] = { from: before, shown: memory.from };
      setProfile(p => field === "height" ? { ...p, height: memory.from, heightUnit: p.heightUnit === "cm" ? "ft" : "cm" } : { ...p, weight: memory.from, weightUnit: p.weightUnit === "kg" ? "lbs" : "kg" });
      return;
    }
    const convert = (p: OnboardingProfile): OnboardingProfile => {
      const value = parseMeasurement(p[field]);
      const invalidCurrentUnit = !!basicProfileErrors(p)[field];
      if (field === "height") {
        const heightUnit = p.heightUnit === "cm" ? "ft" : "cm";
        return { ...p, heightUnit, height: value === null || invalidCurrentUnit ? p.height : String(Math.round(value * (heightUnit === "ft" ? 1 / 30.48 : 30.48) * 100) / 100) };
      }
      const weightUnit = p.weightUnit === "kg" ? "lbs" : "kg";
      return { ...p, weightUnit, weight: value === null || invalidCurrentUnit ? p.weight : String(Math.round(value * (weightUnit === "lbs" ? 1 / 0.453592 : 0.453592) * 100) / 100) };
    };
    const next = convert(profile);
    typed.current[field] = { from: before, shown: next[field] };
    setProfile(next);
  };
  const toggleArray = (field: "dietaryPrefs" | "equipmentAccess", val: string) => {
    const arr = profile[field];
    if (arr.includes(val)) return update(field, arr.filter((v: string) => v !== val));
    // "None" means no preference, so it can't sit beside one.
    update(field, val === "None" ? ["None"] : [...arr.filter((v: string) => v !== "None"), val]);
  };

  // Always show all pace options (lose, maintain, gain) — users can decide their direction freely.
  const visiblePaceOptions = PACE_OPTIONS;

  const maxDob = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 16);
    return d.toISOString().split("T")[0];
  }, []);
  const basicErrors = useMemo(() => basicProfileErrors(profile), [profile]);

  const canNext = () => {
    if (step === 0) return agreed;
    if (step === 1) return Object.keys(basicErrors).length === 0;
    if (step === 2) return !!profile.goalType;
    if (step === 4) return !!profile.experienceLevel;
    return true;
  };

  const targets = useMemo(() => computeTargets({ ...profile, height: parseMeasurement(profile.height) ?? undefined, weight: parseMeasurement(profile.weight) ?? undefined }), [profile]);

  const handleFinish = async () => {
    if (finishing.current || switchingAccount) return;
    if (!user) { setSaveError("Sign in again with the same account to continue setup."); return; }
    const incomplete = firstIncompleteStep(profile);
    if (incomplete !== null) { setStep(incomplete); setSaveError("Complete your profile, goal and experience before finishing setup."); return; }
    if (!navigator.onLine) { setSaveError("You're offline. Reconnect and try again. Your answers are still here."); return; }
    finishing.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await saveOnboardingProfile(user, profile);
      await refreshProfile();
      try { sessionStorage.removeItem(onboardingDraftKey(user.uid)); } catch { /* Optional local draft. */ }
      void logActivity("account.consent", { version: LEGAL_VERSION });
      navigate(waitingInvitation() ?? "/dashboard", { replace: true });
    } catch (error) {
      setSaveError(onboardingSaveError(error));
    } finally {
      finishing.current = false;
      setSaving(false);
    }
  };

  const slideVariants = {
    enter: { x: 50, opacity: 0 },
    center: { x: 0, opacity: 1 },
    exit: { x: -50, opacity: 0 },
  };

  const switchAccount = async () => {
    if (saving || switchingAccount) return;
    setSwitchingAccount(true);
    setSaveError("");
    try { await logout(); }
    catch { setSaveError("We couldn't sign you out. Check your connection and try again."); }
    finally { setSwitchingAccount(false); }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center overflow-x-clip p-4">
      <div className="w-full max-w-lg">
        <div className="mb-6 h-1.5 bg-secondary rounded-full overflow-hidden">
          <motion.div
            className="h-full gradient-bg rounded-full"
            animate={{ width: `${((step + 1) / totalSteps) * 100}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>

        <div className="glass-card min-w-0 p-5 sm:p-8">
          <AnimatePresence mode="wait">
            <motion.div key={step} variants={slideVariants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.25 }}>
              {step === 0 && (
                <div className="flex flex-col items-center gap-6 text-center py-8">
                  <motion.div animate={{ scale: [0.9, 1.05, 1] }} transition={{ duration: 0.8 }}><Mascot className="h-44 w-auto" /></motion.div>
                  <h1 className="text-3xl font-heading font-bold gradient-text">Your transformation starts here</h1>
                  <p className="text-muted-foreground">Let's set up your profile to personalise your experience</p>
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-secondary/40 p-4 text-left text-sm leading-relaxed">
                    <input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" />
                    <span>I agree to the <Link to="/terms" target="_blank" className="font-medium text-primary underline">terms of use</Link>, and to {brand.name} keeping my body, food and fitness details as the <Link to="/privacy" target="_blank" className="font-medium text-primary underline">privacy policy</Link> explains.</span>
                  </label>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <h2 className="text-xl font-heading font-bold">Basic Profile</h2>
                  <input aria-label="Full Name" autoComplete="name" maxLength={100} placeholder="Full Name" value={profile.name} onChange={(e) => update("name", e.target.value)} className="w-full min-w-0 px-4 py-3 rounded-xl bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary" />
                  <div>
                    <label className="text-xs text-muted-foreground ml-1">Date of birth (16+)</label>
                    <input aria-label="Date of birth" type="date" max={maxDob} value={profile.dob} onChange={(e) => update("dob", e.target.value)} className="w-full min-w-0 mt-1 px-4 py-3 rounded-xl bg-secondary border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary" />
                    {profile.dob && basicErrors.dob && (
                      <p className="text-xs text-destructive mt-1 ml-1">{basicErrors.dob}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {["Male", "Female", "Other"].map((g) => (
                      <button key={g} aria-pressed={profile.gender === g} onClick={() => update("gender", g)} className={`flex-1 py-3 rounded-xl text-sm font-medium transition-all ${profile.gender === g ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{g}</button>
                    ))}
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
                    <div className="relative min-w-0">
                      <input aria-label="Height" inputMode="decimal" placeholder="Height" type="text" value={profile.height} onChange={(e) => update("height", e.target.value)} className="w-full min-w-0 px-4 py-3 rounded-xl bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary pr-12" />
                      <button aria-label={`Height unit: ${profile.heightUnit}. Switch to ${profile.heightUnit === "cm" ? "feet" : "centimetres"}`} onClick={() => switchUnit("height")} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-primary font-medium">{profile.heightUnit}</button>
                    </div>
                    <div className="relative min-w-0">
                      <input aria-label="Weight" inputMode="decimal" placeholder="Weight" type="text" value={profile.weight} onChange={(e) => update("weight", e.target.value)} className="w-full min-w-0 px-4 py-3 rounded-xl bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary pr-12" />
                      <button aria-label={`Weight unit: ${profile.weightUnit}. Switch to ${profile.weightUnit === "kg" ? "pounds" : "kilograms"}`} onClick={() => switchUnit("weight")} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-primary font-medium">{profile.weightUnit}</button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Height in {profile.heightUnit}; weight in {profile.weightUnit}. Use a dot or comma for decimals.</p>
                  {profile.height && basicErrors.height && <p role="alert" className="text-xs text-destructive">{basicErrors.height}</p>}
                  {profile.weight && basicErrors.weight && <p role="alert" className="text-xs text-destructive">{basicErrors.weight}</p>}
                  {Object.keys(basicErrors).length > 0 && <p role="status" className="text-xs text-muted-foreground">Add a valid name, date of birth, gender, height and weight to continue.</p>}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <h2 className="text-xl font-heading font-bold">Fitness Goal</h2>
                  <div className="grid grid-cols-2 gap-3">
                    {FITNESS_GOALS.map((g) => (
                      <button key={g.id} onClick={() => update("goalType", g.id)} className={`p-4 rounded-2xl text-left transition-all hover:scale-[1.02] ${profile.goalType === g.id ? "gradient-border bg-primary/10" : "bg-secondary hover:bg-secondary/80"}`}>
                        <span className="text-2xl">{g.icon}</span>
                        <p className="text-sm font-medium mt-2">{g.label}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-xl font-heading font-bold">Weight Goal Pace</h2>
                    <p className="text-xs text-muted-foreground mt-1">Sets your daily calorie target. Slower paces are easier to sustain.</p>
                  </div>
                  <div className="space-y-2">
                    {visiblePaceOptions.map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => update("weeklyPace", opt.value)}
                        className={`w-full px-4 py-3 rounded-xl text-sm font-medium text-left transition-all flex items-center justify-between ${profile.weeklyPace === opt.value ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
                      >
                        <span>{opt.label}</span>
                        {opt.value !== 0 && (
                          <span className="text-xs opacity-80">{opt.value < 0 ? "−" : "+"}{Math.round(Math.abs(opt.value) * 7700 / 7)} kcal/day</span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="pt-2">
                    <h3 className="text-sm font-heading font-bold mb-2">Nutrition Preference</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {NUTRITION_PREFS.map(np => (
                        <button
                          key={np.id}
                          onClick={() => update("nutritionPreference", np.id)}
                          className={`px-3 py-2 rounded-xl text-left transition-all ${profile.nutritionPreference === np.id ? "gradient-border bg-primary/10" : "bg-secondary hover:bg-secondary/80"}`}
                        >
                          <p className="text-sm font-medium">{np.label}</p>
                          <p className="text-[11px] text-muted-foreground">{np.sub}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-6">
                  <h2 className="text-xl font-heading font-bold">Experience Level</h2>
                  <div className="flex gap-2">
                    {["Beginner", "Intermediate", "Advanced"].map((lvl) => (
                      <button key={lvl} onClick={() => update("experienceLevel", lvl)} className={`flex-1 py-3 rounded-xl text-sm font-medium transition-all ${profile.experienceLevel === lvl ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{lvl}</button>
                    ))}
                  </div>
                  <div>
                    <label className="text-sm text-muted-foreground mb-2 block">Days per week: {profile.daysPerWeek}</label>
                    <input type="range" min={1} max={7} value={profile.daysPerWeek} onChange={(e) => update("daysPerWeek", +e.target.value)} className="w-full accent-primary" />
                  </div>
                  <div>
                    <label className="text-sm text-muted-foreground mb-2 block">Workout duration</label>
                    <div className="flex gap-2">
                      {[15, 30, 45, 60].map((d) => (
                        <button key={d} onClick={() => update("workoutDuration", d)} className={`flex-1 py-2 rounded-xl text-sm ${profile.workoutDuration === d ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>{d === 60 ? "60+" : d} min</button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-4">
                  <h2 className="text-xl font-heading font-bold">Dietary Preferences</h2>
                  <div className="flex flex-wrap gap-2">
                    {DIETS.map((d) => (
                      <button key={d} aria-pressed={profile.dietaryPrefs.includes(d)} onClick={() => toggleArray("dietaryPrefs", d)} className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${profile.dietaryPrefs.includes(d) ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{d}</button>
                    ))}
                  </div>
                </div>
              )}

              {step === 6 && (
                <div className="space-y-4">
                  <h2 className="text-xl font-heading font-bold">Equipment Access</h2>
                  <div className="flex flex-wrap gap-2">
                    {EQUIPMENT.map((e) => (
                      <button key={e} onClick={() => toggleArray("equipmentAccess", e)} className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${profile.equipmentAccess.includes(e) ? "gradient-bg text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{e}</button>
                    ))}
                  </div>
                </div>
              )}

              {step === 7 && (
                <div className="space-y-5">
                  <div className="flex flex-col items-center gap-3 text-center">
                    <motion.div className="w-16 h-16 rounded-full gradient-bg flex items-center justify-center" animate={{ scale: [0.8, 1.1, 1] }} transition={{ duration: 0.5 }}>
                      <Check size={32} className="text-primary-foreground" />
                    </motion.div>
                    <h2 className="text-2xl font-heading font-bold gradient-text">Your personalised plan</h2>
                    <p className="text-muted-foreground text-sm">Calibrated to your goal: <span className="text-foreground font-semibold">{(goalLabel(profile.goalType) || "General Fitness").toLowerCase()}</span></p>
                  </div>

                  <div className="rounded-2xl bg-secondary/40 border border-border p-5 flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-primary/15 flex items-center justify-center">
                      <Flame className="text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground uppercase tracking-wide font-semibold">Daily calories</p>
                      <p className="text-3xl font-black tabular-nums">{targets.calorieTarget}</p>
                      <p className="text-[11px] text-muted-foreground">BMR {targets.bmr} · TDEE {targets.tdee}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: "Protein", value: targets.protein, color: "hsl(var(--tone-cyan))", icon: Beef },
                      { label: "Carbs",   value: targets.carbs,   color: "hsl(var(--tone-amber))", icon: Wheat },
                      { label: "Fat",     value: targets.fat,     color: "hsl(var(--tone-violet))", icon: Droplets },
                    ].map(m => (
                      <div key={m.label} className="rounded-2xl bg-secondary/40 border border-border p-3 text-center">
                        <m.icon size={16} style={{ color: m.color }} className="mx-auto mb-1" />
                        <p className="text-lg font-black tabular-nums" style={{ color: m.color }}>{m.value}g</p>
                        <p className="text-[11px] text-muted-foreground">{m.label}</p>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] text-muted-foreground text-center">You can change these any time on the Nutrition page.</p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {saveError && <p role="alert" className="mt-5 text-sm text-destructive break-words">{saveError}</p>}

          <div className="flex justify-between mt-8">
            {step > 0 ? (
              <button disabled={saving || switchingAccount} onClick={() => setStep(step - 1)} className="flex items-center gap-1 px-4 py-2 rounded-xl text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50">
                <ChevronLeft size={16} /> Back
              </button>
            ) : <div />}
            {step < totalSteps - 1 ? (
              <button onClick={() => setStep(step + 1)} disabled={switchingAccount || !canNext()} className="flex items-center gap-1 px-6 py-2 rounded-xl gradient-bg text-primary-foreground text-sm font-medium hover:scale-[0.98] active:scale-[0.96] transition-transform disabled:opacity-50">
                {step === 0 ? "Get Started" : "Next"} <ChevronRight size={16} />
              </button>
            ) : (
              <button disabled={saving || switchingAccount} aria-busy={saving} onClick={handleFinish} className="px-6 py-2 rounded-xl gradient-bg text-primary-foreground text-sm font-medium hover:scale-[0.98] active:scale-[0.96] transition-transform glow-pulse disabled:opacity-50">
                {saving ? "Saving your profile..." : "Enter Dashboard"}
              </button>
            )}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
            <p className="min-w-0 break-all">Signed in as {user?.email || "your account"}</p>
            <button disabled={saving || switchingAccount} onClick={switchAccount} className="shrink-0 font-medium text-primary hover:underline disabled:opacity-50">{switchingAccount ? "Signing out..." : "Switch account"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
